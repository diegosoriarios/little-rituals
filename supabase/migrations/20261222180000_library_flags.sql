-- Library content flags, feature flags, public/semi-private settings, and
-- flag-aware generation / admin RPCs.

create table public.feature_flags (
  key text primary key,
  enabled boolean not null default false,
  description text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.feature_flags enable row level security;
revoke all on table public.feature_flags from public, anon, authenticated;

insert into public.feature_flags (key, description) values
  ('content_explicit', 'Master switch for any explicit content'),
  ('content_nudity', 'Private consensual nudity prompts (verySexy)'),
  ('content_flashing', 'Private flashing-for-partner prompts with no bystanders (verySexy)'),
  ('content_recording_photos', 'Private consensual recording/photo prompts (verySexy)')
on conflict (key) do nothing;

alter table public.library_tasks
  add column if not exists archetype text,
  add column if not exists setting text not null default 'private',
  add column if not exists explicit boolean not null default false,
  add column if not exists flags text[] not null default '{}';

alter table public.library_tasks
  add constraint library_tasks_setting_check check (setting in ('private', 'semi-private', 'public-safe')),
  add constraint library_tasks_flags_check check (flags <@ array['nudity', 'flashing', 'recording_photos']::text[]),
  add constraint library_tasks_explicit_check check (
    not explicit or (intensity = 'verySexy'::public.intensity_tier and setting = 'private')
  ),
  add constraint library_tasks_flags_explicit_check check (cardinality(flags) = 0 or explicit),
  add constraint library_tasks_setting_intensity_check check (
    setting = 'private' or intensity <> 'verySexy'::public.intensity_tier
  );

alter table public.tasks
  add column if not exists archetype text,
  add column if not exists setting text not null default 'private',
  add column if not exists explicit boolean not null default false,
  add column if not exists flags text[] not null default '{}';

alter table public.tasks
  add constraint tasks_setting_check check (setting in ('private', 'semi-private', 'public-safe')),
  add constraint tasks_flags_check check (flags <@ array['nudity', 'flashing', 'recording_photos']::text[]),
  add constraint tasks_explicit_check check (
    not explicit or (intensity = 'verySexy'::public.intensity_tier and setting = 'private')
  ),
  add constraint tasks_flags_explicit_check check (cardinality(flags) = 0 or explicit);

create function public.is_feature_enabled(p_key text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select enabled from public.feature_flags where key = p_key),
    false
  );
$$;

create function public.is_library_task_available(p_explicit boolean, p_flags text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (not coalesce(p_explicit, false) or public.is_feature_enabled('content_explicit'))
    and not exists (
      select 1
      from unnest(coalesce(p_flags, '{}'::text[])) as f(flag)
      where not public.is_feature_enabled('content_' || f.flag)
    );
$$;

create function public.admin_list_feature_flags()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select coalesce(jsonb_agg(row_to_json(x) order by x.key), '[]'::jsonb)
  into v_result
  from (
    select key, enabled, description, updated_at
    from public.feature_flags
  ) x;

  return v_result;
end;
$$;

create function public.admin_set_feature_flag(p_key text, p_enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_invalidated integer := 0;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  if p_enabled is null then
    raise exception 'invalid_flag_value';
  end if;

  if not exists (select 1 from public.feature_flags where key = p_key) then
    raise exception 'feature_flag_not_found';
  end if;

  update public.feature_flags
  set enabled = p_enabled,
      updated_at = now()
  where key = p_key;

  if not p_enabled then
    update public.tasks t
    set status = 'invalidated',
        invalidation_reason = 'featureFlag',
        resolved_at = now(),
        resolved_by = null
    where t.status = 'pending'
      and (
        (p_key = 'content_explicit' and t.explicit)
        or (
          p_key like 'content_%'
          and cardinality(t.flags) > 0
          and exists (
            select 1
            from unnest(t.flags) as f(flag)
            where 'content_' || f.flag = p_key
          )
        )
      );

    get diagnostics v_invalidated = row_count;
  end if;

  insert into public.admin_audit_log (admin_id, action, payload)
  values (
    v_uid,
    'set_feature_flag',
    jsonb_build_object('key', p_key, 'enabled', p_enabled, 'invalidated', v_invalidated)
  );

  return jsonb_build_object(
    'ok', true,
    'key', p_key,
    'enabled', p_enabled,
    'invalidated', v_invalidated
  );
end;
$$;

revoke all on function public.is_feature_enabled(text) from public, anon;
grant execute on function public.is_feature_enabled(text) to authenticated;

revoke all on function public.is_library_task_available(boolean, text[]) from public, anon;
grant execute on function public.is_library_task_available(boolean, text[]) to authenticated;

revoke all on function public.admin_list_feature_flags() from public, anon;
grant execute on function public.admin_list_feature_flags() to authenticated;

revoke all on function public.admin_set_feature_flag(text, boolean) from public, anon;
grant execute on function public.admin_set_feature_flag(text, boolean) to authenticated;

create or replace function public.ensure_current_period(p_couple_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_couple public.couples%rowtype;
  v_current record;
  v_period public.streak_periods%rowtype;
  v_due record;
  v_member record;
  v_library public.library_tasks%rowtype;
  v_cap integer;
  v_blocked_tags text[];
  v_blocked_notes text[];
  v_used_texts text[] := '{}';
  v_used_tags text[] := '{}';
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  if not exists (
    select 1
    from public.couple_members
    where couple_id = p_couple_id
      and user_id = v_uid
      and is_active
  ) then
    raise exception 'not_couple_member';
  end if;

  select *
  into v_couple
  from public.couples
  where id = p_couple_id
  for update;

  if not found then
    raise exception 'couple_not_found';
  end if;

  if v_couple.status <> 'active' then
    raise exception 'couple_not_active';
  end if;

  for v_due in
    select period_key
    from public.streak_periods
    where couple_id = p_couple_id
      and outcome is null
      and ends_at <= now()
    order by ends_at
  loop
    perform public.settle_streak_period(p_couple_id, v_due.period_key);
  end loop;

  select *
  into v_current
  from public.resolve_period(v_couple.cadence, v_couple.time_zone);

  insert into public.streak_periods (couple_id, period_key, starts_at, ends_at)
  values (p_couple_id, v_current.period_key, v_current.starts_at, v_current.ends_at)
  on conflict (couple_id, period_key) do nothing;

  select *
  into v_period
  from public.streak_periods
  where couple_id = p_couple_id
    and period_key = v_current.period_key
  for update;

  if v_period.outcome is not null then
    return jsonb_build_object(
      'periodKey', v_period.period_key,
      'startsAt', v_period.starts_at,
      'endsAt', v_period.ends_at,
      'outcome', v_period.outcome
    );
  end if;

  select
    coalesce(array_agg(text), '{}'::text[]),
    coalesce(array_agg(primary_act_tag), '{}'::text[])
  into v_used_texts, v_used_tags
  from public.tasks
  where couple_id = p_couple_id
    and period_key = v_period.period_key;

  v_cap := public.effective_intensity_cap(p_couple_id);

  select coalesce(array_agg(distinct tag) filter (where tag is not null), '{}'::text[])
  into v_blocked_tags
  from public.no_list_entries
  where user_id in (
    select user_id
    from public.couple_members
    where couple_id = p_couple_id
      and is_active
  );

  v_blocked_tags := array(
    select distinct unnest(v_blocked_tags || array['public', 'photos']::text[])
  );

  select coalesce(array_agg(distinct note) filter (where note is not null and note <> ''), '{}'::text[])
  into v_blocked_notes
  from public.no_list_entries
  where user_id in (
    select user_id
    from public.couple_members
    where couple_id = p_couple_id
      and is_active
  );

  for v_member in
    select user_id
    from public.couple_members
    where couple_id = p_couple_id
      and is_active
    order by joined_at, user_id
  loop
    if exists (
      select 1
      from public.tasks
      where couple_id = p_couple_id
        and period_key = v_period.period_key
        and assignee_id = v_member.user_id
    ) then
      continue;
    end if;

    select l.*
    into v_library
    from public.library_tasks l
    where l.active
      and public.is_library_task_available(l.explicit, l.flags)
      and public.intensity_level(l.intensity) <= v_cap
      and not (l.act_tags && v_blocked_tags)
      and not (l.primary_act_tag = any(v_blocked_tags))
      and not exists (
        select 1
        from unnest(v_blocked_notes) as blocked(note)
        where lower(l.text) like '%' || lower(blocked.note) || '%'
      )
      and not exists (
        select 1
        from public.veto_cooldowns vc
        where vc.couple_id = p_couple_id
          and vc.tag = l.primary_act_tag
          and vc.remaining_generations > 0
      )
    order by
      exists (
        select 1
        from public.tasks t
        where t.couple_id = p_couple_id
          and t.assignee_id = v_member.user_id
          and t.library_task_id = l.id
          and t.created_at > now() - interval '30 days'
      ),
      (l.text = any(v_used_texts)),
      (l.primary_act_tag = any(v_used_tags)),
      coalesce(
        (
          select sum(
            case r.value
              when 'loved' then -1
              when 'notForMe' then 2
              else 0
            end
          )
          from public.ratings r
          join public.tasks rt on rt.id = r.task_id
          where r.member_id = v_member.user_id
            and rt.primary_act_tag = l.primary_act_tag
        ),
        0
      ),
      random()
    limit 1;

    if not found then
      raise exception 'no_library_tasks';
    end if;

    insert into public.tasks (
      couple_id,
      period_key,
      assignee_id,
      text,
      intensity,
      primary_act_tag,
      act_tags,
      library_task_id,
      archetype,
      setting,
      explicit,
      flags
    )
    values (
      p_couple_id,
      v_period.period_key,
      v_member.user_id,
      v_library.text,
      v_library.intensity,
      v_library.primary_act_tag,
      v_library.act_tags,
      v_library.id,
      v_library.archetype,
      v_library.setting,
      v_library.explicit,
      v_library.flags
    );

    v_used_texts := array_append(v_used_texts, v_library.text);
    v_used_tags := array_append(v_used_tags, v_library.primary_act_tag);

    update public.veto_cooldowns
    set remaining_generations = remaining_generations - 1,
        updated_at = now()
    where couple_id = p_couple_id
      and remaining_generations > 0;
  end loop;

  return jsonb_build_object(
    'periodKey', v_period.period_key,
    'startsAt', v_period.starts_at,
    'endsAt', v_period.ends_at,
    'outcome', v_period.outcome
  );
end;
$$;

create or replace function public.pick_replacement_task(
  p_couple_id uuid,
  p_assignee_id uuid,
  p_period_key text,
  p_cap integer,
  p_exact_intensity public.intensity_tier,
  p_exclude_task_id uuid
)
returns setof public.library_tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_blocked_tags text[];
  v_blocked_notes text[];
  v_used_texts text[];
  v_used_tags text[];
  v_exclude_library_id uuid;
  v_exclude_text text;
begin
  select
    coalesce(array_agg(text), '{}'::text[]),
    coalesce(array_agg(primary_act_tag), '{}'::text[])
  into v_used_texts, v_used_tags
  from public.tasks
  where couple_id = p_couple_id
    and period_key = p_period_key;

  select coalesce(array_agg(distinct tag) filter (where tag is not null), '{}'::text[])
  into v_blocked_tags
  from public.no_list_entries
  where user_id in (
    select user_id
    from public.couple_members
    where couple_id = p_couple_id
      and is_active
  );

  v_blocked_tags := array(
    select distinct unnest(v_blocked_tags || array['public', 'photos']::text[])
  );

  select coalesce(array_agg(distinct note) filter (where note is not null and note <> ''), '{}'::text[])
  into v_blocked_notes
  from public.no_list_entries
  where user_id in (
    select user_id
    from public.couple_members
    where couple_id = p_couple_id
      and is_active
  );

  if p_exclude_task_id is not null then
    select library_task_id, text
    into v_exclude_library_id, v_exclude_text
    from public.tasks
    where id = p_exclude_task_id
      and couple_id = p_couple_id;
  end if;

  return query
  select l.*
  from public.library_tasks l
  where l.active
    and public.is_library_task_available(l.explicit, l.flags)
    and public.intensity_level(l.intensity) <= p_cap
    and (p_exact_intensity is null or l.intensity = p_exact_intensity)
    and (v_exclude_library_id is null or l.id <> v_exclude_library_id)
    and (v_exclude_text is null or l.text <> v_exclude_text)
    and not (l.act_tags && v_blocked_tags)
    and not (l.primary_act_tag = any(v_blocked_tags))
    and not exists (
      select 1
      from unnest(v_blocked_notes) as blocked(note)
      where lower(l.text) like '%' || lower(blocked.note) || '%'
    )
    and not exists (
      select 1
      from public.veto_cooldowns vc
      where vc.couple_id = p_couple_id
        and vc.tag = l.primary_act_tag
        and vc.remaining_generations > 0
    )
  order by
    exists (
      select 1
      from public.tasks t
      where t.couple_id = p_couple_id
        and t.assignee_id = p_assignee_id
        and t.library_task_id = l.id
        and t.created_at > now() - interval '30 days'
    ),
    (l.text = any(v_used_texts)),
    (l.primary_act_tag = any(v_used_tags)),
    coalesce(
      (
        select sum(
          case r.value
            when 'loved' then -1
            when 'notForMe' then 2
            else 0
          end
        )
        from public.ratings r
        join public.tasks rt on rt.id = r.task_id
        where r.member_id = p_assignee_id
          and rt.primary_act_tag = l.primary_act_tag
      ),
      0
    ),
    random()
  limit 1;
end;
$$;

create or replace function public.reroll_task(p_task_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid;
  v_couple public.couples%rowtype;
  v_task public.tasks%rowtype;
  v_current record;
  v_period public.streak_periods%rowtype;
  v_replacement public.library_tasks%rowtype;
  v_new_task public.tasks%rowtype;
  v_reference text;
  v_balance integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select couple_id
  into v_couple_id
  from public.tasks
  where id = p_task_id;

  if not found then
    raise exception 'task_not_found';
  end if;

  select *
  into v_couple
  from public.couples
  where id = v_couple_id
  for update;

  select *
  into v_task
  from public.tasks
  where id = p_task_id
  for update;

  if not exists (
    select 1
    from public.couple_members
    where couple_id = v_task.couple_id
      and user_id = v_uid
      and is_active
  ) then
    raise exception 'not_couple_member';
  end if;

  if v_couple.status <> 'active' then
    raise exception 'couple_not_active';
  end if;

  if v_task.assignee_id <> v_uid then
    raise exception 'reroll_not_assignee';
  end if;

  if v_task.status <> 'pending' then
    raise exception 'task_not_pending';
  end if;

  if v_couple.plan <> 'paid' then
    raise exception 'paid_required';
  end if;

  select *
  into v_current
  from public.resolve_period(v_couple.cadence, v_couple.time_zone);

  if v_task.period_key <> v_current.period_key or now() >= v_current.ends_at then
    raise exception 'period_closed';
  end if;

  insert into public.streak_periods (couple_id, period_key, starts_at, ends_at)
  values (v_task.couple_id, v_current.period_key, v_current.starts_at, v_current.ends_at)
  on conflict (couple_id, period_key) do nothing;

  select *
  into v_period
  from public.streak_periods
  where couple_id = v_task.couple_id
    and period_key = v_task.period_key
  for update;

  if v_period.outcome in ('skipped', 'missed') then
    raise exception 'period_closed';
  end if;

  v_reference := 'slot:' || v_task.period_key || ':' || v_task.assignee_id::text;

  if exists (
    select 1
    from public.points_ledger
    where couple_id = v_task.couple_id
      and reason = 'reroll'
      and reference_id = v_reference
  ) then
    raise exception 'reroll_already_used';
  end if;

  if v_couple.points_balance < 30 then
    raise exception 'insufficient_points';
  end if;

  select *
  into v_replacement
  from public.pick_replacement_task(
    v_task.couple_id,
    v_task.assignee_id,
    v_task.period_key,
    public.effective_intensity_cap(v_task.couple_id),
    null,
    v_task.id
  );

  if not found then
    raise exception 'no_library_tasks';
  end if;

  update public.tasks
  set status = 'rerolled',
      resolved_at = now(),
      resolved_by = v_uid
  where id = v_task.id;

  insert into public.tasks (
    couple_id,
    period_key,
    assignee_id,
    text,
    intensity,
    primary_act_tag,
    act_tags,
    library_task_id,
    archetype,
    setting,
    explicit,
    flags
  )
  values (
    v_task.couple_id,
    v_task.period_key,
    v_task.assignee_id,
    v_replacement.text,
    v_replacement.intensity,
    v_replacement.primary_act_tag,
    v_replacement.act_tags,
    v_replacement.id,
    v_replacement.archetype,
    v_replacement.setting,
    v_replacement.explicit,
    v_replacement.flags
  )
  returning * into v_new_task;

  update public.veto_cooldowns
  set remaining_generations = remaining_generations - 1,
      updated_at = now()
  where couple_id = v_task.couple_id
    and remaining_generations > 0;

  insert into public.points_ledger (couple_id, delta, reason, reference_id, actor_id)
  values (v_task.couple_id, -30, 'reroll', v_reference, v_uid);

  update public.couples
  set points_balance = points_balance - 30
  where id = v_task.couple_id
  returning points_balance into v_balance;

  return jsonb_build_object(
    'ok', true,
    'task', to_jsonb(v_new_task),
    'replacedTaskId', v_task.id,
    'pointsBalance', v_balance
  );
end;
$$;

create or replace function public.you_pick_task(p_task_id uuid, p_intensity public.intensity_tier)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid;
  v_couple public.couples%rowtype;
  v_task public.tasks%rowtype;
  v_current record;
  v_period public.streak_periods%rowtype;
  v_replacement public.library_tasks%rowtype;
  v_new_task public.tasks%rowtype;
  v_balance integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select couple_id
  into v_couple_id
  from public.tasks
  where id = p_task_id;

  if not found then
    raise exception 'task_not_found';
  end if;

  select *
  into v_couple
  from public.couples
  where id = v_couple_id
  for update;

  select *
  into v_task
  from public.tasks
  where id = p_task_id
  for update;

  if not exists (
    select 1
    from public.couple_members
    where couple_id = v_task.couple_id
      and user_id = v_uid
      and is_active
  ) then
    raise exception 'not_couple_member';
  end if;

  if v_couple.status <> 'active' then
    raise exception 'couple_not_active';
  end if;

  if v_task.assignee_id = v_uid then
    raise exception 'you_pick_partner_only';
  end if;

  if not exists (
    select 1
    from public.couple_members
    where couple_id = v_task.couple_id
      and user_id = v_task.assignee_id
      and is_active
  ) then
    raise exception 'not_couple_member';
  end if;

  if v_task.status <> 'pending' then
    raise exception 'task_not_pending';
  end if;

  if v_couple.plan <> 'paid' then
    raise exception 'paid_required';
  end if;

  if p_intensity is null then
    raise exception 'invalid_intensity';
  end if;

  if public.intensity_level(p_intensity) > public.effective_intensity_cap(v_task.couple_id) then
    raise exception 'intensity_not_allowed';
  end if;

  select *
  into v_current
  from public.resolve_period(v_couple.cadence, v_couple.time_zone);

  if v_task.period_key <> v_current.period_key or now() >= v_current.ends_at then
    raise exception 'period_closed';
  end if;

  insert into public.streak_periods (couple_id, period_key, starts_at, ends_at)
  values (v_task.couple_id, v_current.period_key, v_current.starts_at, v_current.ends_at)
  on conflict (couple_id, period_key) do nothing;

  select *
  into v_period
  from public.streak_periods
  where couple_id = v_task.couple_id
    and period_key = v_task.period_key
  for update;

  if v_period.outcome in ('skipped', 'missed') then
    raise exception 'period_closed';
  end if;

  if v_couple.points_balance < 40 then
    raise exception 'insufficient_points';
  end if;

  select *
  into v_replacement
  from public.pick_replacement_task(
    v_task.couple_id,
    v_task.assignee_id,
    v_task.period_key,
    public.effective_intensity_cap(v_task.couple_id),
    p_intensity,
    v_task.id
  );

  if not found then
    raise exception 'no_library_tasks';
  end if;

  update public.tasks
  set status = 'rerolled',
      resolved_at = now(),
      resolved_by = v_uid
  where id = v_task.id;

  insert into public.tasks (
    couple_id,
    period_key,
    assignee_id,
    text,
    intensity,
    primary_act_tag,
    act_tags,
    library_task_id,
    archetype,
    setting,
    explicit,
    flags
  )
  values (
    v_task.couple_id,
    v_task.period_key,
    v_task.assignee_id,
    v_replacement.text,
    v_replacement.intensity,
    v_replacement.primary_act_tag,
    v_replacement.act_tags,
    v_replacement.id,
    v_replacement.archetype,
    v_replacement.setting,
    v_replacement.explicit,
    v_replacement.flags
  )
  returning * into v_new_task;

  update public.veto_cooldowns
  set remaining_generations = remaining_generations - 1,
      updated_at = now()
  where couple_id = v_task.couple_id
    and remaining_generations > 0;

  insert into public.points_ledger (couple_id, delta, reason, reference_id, actor_id)
  values (v_task.couple_id, -40, 'youPick', 'task:' || v_task.id::text, v_uid);

  update public.couples
  set points_balance = points_balance - 40
  where id = v_task.couple_id
  returning points_balance into v_balance;

  return jsonb_build_object(
    'ok', true,
    'task', to_jsonb(v_new_task),
    'replacedTaskId', v_task.id,
    'pointsBalance', v_balance
  );
end;
$$;

create or replace function public.admin_get_couple(p_couple_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_couple public.couples%rowtype;
  v_period record;
  v_outcome public.period_outcome;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select *
  into v_couple
  from public.couples
  where id = p_couple_id;

  if not found then
    raise exception 'couple_not_found';
  end if;

  select *
  into v_period
  from public.resolve_period(v_couple.cadence, v_couple.time_zone);

  select outcome
  into v_outcome
  from public.streak_periods
  where couple_id = v_couple.id
    and period_key = v_period.period_key;

  return jsonb_build_object(
    'id', v_couple.id,
    'status', v_couple.status,
    'cadence', v_couple.cadence,
    'timeZone', v_couple.time_zone,
    'pushTime', v_couple.push_time,
    'plan', v_couple.plan,
    'pointsBalance', v_couple.points_balance,
    'streakCount', v_couple.streak_count,
    'createdAt', v_couple.created_at,
    'endedAt', v_couple.ended_at,
    'pausedBy', v_couple.paused_by,
    'pausedAt', v_couple.paused_at,
    'members', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'userId', cm.user_id,
            'displayName', p.display_name,
            'isActive', cm.is_active,
            'joinedAt', cm.joined_at,
            'email', u.email
          )
          order by cm.joined_at
        )
        from public.couple_members cm
        join public.profiles p on p.id = cm.user_id
        left join auth.users u on u.id = cm.user_id
        where cm.couple_id = v_couple.id
      ),
      '[]'::jsonb
    ),
    'period', jsonb_build_object(
      'periodKey', v_period.period_key,
      'startsAt', v_period.starts_at,
      'endsAt', v_period.ends_at,
      'outcome', v_outcome
    ),
    'tasks', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', t.id,
            'assigneeId', t.assignee_id,
            'text', t.text,
            'intensity', t.intensity,
            'primaryActTag', t.primary_act_tag,
            'actTags', t.act_tags,
            'status', t.status,
            'invalidationReason', t.invalidation_reason,
            'adminOverride', t.admin_override,
            'archetype', t.archetype,
            'setting', t.setting,
            'explicit', t.explicit,
            'flags', t.flags,
            'createdAt', t.created_at,
            'resolvedAt', t.resolved_at
          )
          order by t.created_at
        )
        from public.tasks t
        where t.couple_id = v_couple.id
          and t.period_key = v_period.period_key
      ),
      '[]'::jsonb
    ),
    'ledger', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', l.id,
            'delta', l.delta,
            'reason', l.reason,
            'referenceId', l.reference_id,
            'actorId', l.actor_id,
            'createdAt', l.created_at
          )
          order by l.created_at desc
        )
        from (
          select *
          from public.points_ledger
          where couple_id = v_couple.id
          order by created_at desc
          limit 20
        ) l
      ),
      '[]'::jsonb
    ),
    'auditLog', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', a.id,
            'adminId', a.admin_id,
            'action', a.action,
            'targetUserId', a.target_user_id,
            'payload', a.payload,
            'createdAt', a.created_at
          )
          order by a.created_at desc
        )
        from (
          select *
          from public.admin_audit_log
          where couple_id = v_couple.id
          order by created_at desc
          limit 20
        ) a
      ),
      '[]'::jsonb
    )
  );
end;
$$;

create or replace function public.admin_assign_task(
  p_couple_id uuid,
  p_assignee_id uuid,
  p_library_task_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_couple public.couples%rowtype;
  v_library public.library_tasks%rowtype;
  v_current record;
  v_period public.streak_periods%rowtype;
  v_task public.tasks%rowtype;
  v_old record;
  v_replaced uuid[] := '{}';
  v_audit_id uuid;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select *
  into v_couple
  from public.couples
  where id = p_couple_id
  for update;

  if not found then
    raise exception 'couple_not_found';
  end if;

  if v_couple.status <> 'active' then
    raise exception 'couple_not_active';
  end if;

  if not exists (
    select 1
    from public.couple_members
    where couple_id = p_couple_id
      and user_id = p_assignee_id
      and is_active
  ) then
    raise exception 'not_couple_member';
  end if;

  select *
  into v_library
  from public.library_tasks
  where id = p_library_task_id
    and active;

  if not found then
    raise exception 'library_task_not_found';
  end if;

  if not public.is_library_task_available(v_library.explicit, v_library.flags) then
    raise exception 'feature_flag_disabled';
  end if;

  select *
  into v_current
  from public.resolve_period(v_couple.cadence, v_couple.time_zone);

  insert into public.streak_periods (couple_id, period_key, starts_at, ends_at)
  values (p_couple_id, v_current.period_key, v_current.starts_at, v_current.ends_at)
  on conflict (couple_id, period_key) do nothing;

  select *
  into v_period
  from public.streak_periods
  where couple_id = p_couple_id
    and period_key = v_current.period_key
  for update;

  if v_period.outcome in ('skipped', 'missed') then
    raise exception 'period_closed';
  end if;

  for v_old in
    select id
    from public.tasks
    where couple_id = p_couple_id
      and period_key = v_current.period_key
      and assignee_id = p_assignee_id
      and status = 'pending'
    for update
  loop
    update public.tasks
    set status = 'rerolled',
        resolved_at = now(),
        resolved_by = v_uid
    where id = v_old.id;

    v_replaced := array_append(v_replaced, v_old.id);
  end loop;

  insert into public.tasks (
    couple_id,
    period_key,
    assignee_id,
    text,
    intensity,
    primary_act_tag,
    act_tags,
    library_task_id,
    admin_override,
    archetype,
    setting,
    explicit,
    flags
  )
  values (
    p_couple_id,
    v_current.period_key,
    p_assignee_id,
    v_library.text,
    v_library.intensity,
    v_library.primary_act_tag,
    v_library.act_tags,
    v_library.id,
    true,
    v_library.archetype,
    v_library.setting,
    v_library.explicit,
    v_library.flags
  )
  returning * into v_task;

  insert into public.admin_audit_log (
    admin_id,
    action,
    couple_id,
    target_user_id,
    payload
  )
  values (
    v_uid,
    'assign_task',
    p_couple_id,
    p_assignee_id,
    jsonb_build_object(
      'libraryTaskId', v_library.id,
      'text', v_library.text,
      'intensity', v_library.intensity,
      'primaryActTag', v_library.primary_act_tag,
      'setting', v_library.setting,
      'explicit', v_library.explicit,
      'flags', to_jsonb(v_library.flags),
      'replacedTaskIds', to_jsonb(v_replaced)
    )
  )
  returning id into v_audit_id;

  return jsonb_build_object(
    'ok', true,
    'task', to_jsonb(v_task),
    'replacedTaskIds', to_jsonb(v_replaced),
    'auditId', v_audit_id
  );
end;
$$;

revoke all on function public.ensure_current_period(uuid) from public, anon;
grant execute on function public.ensure_current_period(uuid) to authenticated;

revoke all on function public.pick_replacement_task(uuid, uuid, text, integer, public.intensity_tier, uuid) from public, anon, authenticated;

revoke all on function public.reroll_task(uuid) from public, anon;
grant execute on function public.reroll_task(uuid) to authenticated;

revoke all on function public.you_pick_task(uuid, public.intensity_tier) from public, anon;
grant execute on function public.you_pick_task(uuid, public.intensity_tier) to authenticated;

revoke all on function public.admin_get_couple(uuid) from public, anon;
grant execute on function public.admin_get_couple(uuid) to authenticated;

revoke all on function public.admin_assign_task(uuid, uuid, uuid) from public, anon;
grant execute on function public.admin_assign_task(uuid, uuid, uuid) to authenticated;
