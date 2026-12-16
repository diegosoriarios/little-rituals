create index if not exists ratings_member_created
  on public.ratings (member_id, created_at);

create function public.rate_task(p_task_id uuid, p_value text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_task public.tasks%rowtype;
  v_rating public.ratings%rowtype;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  if p_value is null or p_value not in ('loved', 'ok', 'notForMe') then
    raise exception 'invalid_rating';
  end if;

  select *
  into v_task
  from public.tasks
  where id = p_task_id;

  if not found then
    raise exception 'task_not_found';
  end if;

  if v_task.assignee_id <> v_uid then
    raise exception 'not_task_assignee';
  end if;

  if v_task.status not in ('confirmed', 'vetoed', 'expired') then
    raise exception 'task_not_resolved';
  end if;

  insert into public.ratings (task_id, member_id, value)
  values (p_task_id, v_uid, p_value::public.rating_value)
  on conflict (task_id, member_id) do update
  set value = excluded.value
  returning * into v_rating;

  return jsonb_build_object(
    'ok', true,
    'taskId', v_task.id,
    'value', v_rating.value
  );
end;
$$;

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
      library_task_id
    )
    values (
      p_couple_id,
      v_period.period_key,
      v_member.user_id,
      v_library.text,
      v_library.intensity,
      v_library.primary_act_tag,
      v_library.act_tags,
      v_library.id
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

revoke all on function public.rate_task(uuid, text) from public, anon;
grant execute on function public.rate_task(uuid, text) to authenticated;
revoke all on function public.ensure_current_period(uuid) from public, anon;
grant execute on function public.ensure_current_period(uuid) to authenticated;
