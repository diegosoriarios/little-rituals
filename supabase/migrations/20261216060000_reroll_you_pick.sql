create function public.pick_replacement_task(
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

create function public.reroll_task(p_task_id uuid)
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
    library_task_id
  )
  values (
    v_task.couple_id,
    v_task.period_key,
    v_task.assignee_id,
    v_replacement.text,
    v_replacement.intensity,
    v_replacement.primary_act_tag,
    v_replacement.act_tags,
    v_replacement.id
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

create function public.you_pick_task(p_task_id uuid, p_intensity public.intensity_tier)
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
    library_task_id
  )
  values (
    v_task.couple_id,
    v_task.period_key,
    v_task.assignee_id,
    v_replacement.text,
    v_replacement.intensity,
    v_replacement.primary_act_tag,
    v_replacement.act_tags,
    v_replacement.id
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

revoke all on function public.pick_replacement_task(uuid, uuid, text, integer, public.intensity_tier, uuid) from public, anon, authenticated;
revoke all on function public.reroll_task(uuid) from public, anon;
grant execute on function public.reroll_task(uuid) to authenticated;
revoke all on function public.you_pick_task(uuid, public.intensity_tier) from public, anon;
grant execute on function public.you_pick_task(uuid, public.intensity_tier) to authenticated;
