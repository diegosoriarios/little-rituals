-- Admin RPCs. Every function checks public.is_admin() and writes mutations to
-- public.admin_audit_log. Assignment intentionally overrides consent limits per
-- product decision, but only active library prompts can be selected.

create function public.admin_list_couples()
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

  select coalesce(jsonb_agg(row_to_json(x) order by x.created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      c.id,
      c.status,
      c.cadence,
      c.time_zone,
      c.push_time,
      c.plan,
      c.points_balance,
      c.streak_count,
      c.created_at,
      c.ended_at,
      coalesce(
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
          where cm.couple_id = c.id
        ),
        '[]'::jsonb
      ) as members
    from public.couples c
    order by c.created_at desc
    limit 200
  ) x;

  return v_result;
end;
$$;

create function public.admin_get_couple(p_couple_id uuid)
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

create function public.admin_assign_task(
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
    admin_override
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
    true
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

create function public.admin_adjust_points(
  p_couple_id uuid,
  p_delta integer,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_couple public.couples%rowtype;
  v_balance integer;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_audit_id uuid;
  v_new_balance integer;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  if p_delta is null or p_delta = 0 then
    raise exception 'invalid_delta';
  end if;

  if v_note is not null and char_length(v_note) > 300 then
    raise exception 'invalid_note';
  end if;

  select *
  into v_couple
  from public.couples
  where id = p_couple_id
  for update;

  if not found then
    raise exception 'couple_not_found';
  end if;

  if v_couple.points_balance + p_delta < 0 then
    raise exception 'insufficient_points';
  end if;

  update public.couples
  set points_balance = points_balance + p_delta
  where id = p_couple_id
  returning points_balance into v_new_balance;

  insert into public.admin_audit_log (
    admin_id,
    action,
    couple_id,
    payload
  )
  values (
    v_uid,
    'adjust_points',
    p_couple_id,
    jsonb_build_object(
      'delta', p_delta,
      'note', v_note,
      'previousBalance', v_couple.points_balance,
      'newBalance', v_new_balance
    )
  )
  returning id into v_audit_id;

  insert into public.points_ledger (
    couple_id,
    delta,
    reason,
    reference_id,
    actor_id
  )
  values (
    p_couple_id,
    p_delta,
    'adminAdjustment'::public.ledger_reason,
    'admin:' || v_audit_id::text,
    v_uid
  );

  select points_balance into v_balance from public.couples where id = p_couple_id;

  return jsonb_build_object(
    'ok', true,
    'pointsBalance', v_balance,
    'auditId', v_audit_id
  );
end;
$$;

create function public.admin_set_streak(
  p_couple_id uuid,
  p_streak integer,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_couple public.couples%rowtype;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_audit_id uuid;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  if p_streak is null or p_streak < 0 or p_streak > 100000 then
    raise exception 'invalid_streak';
  end if;

  if v_note is not null and char_length(v_note) > 300 then
    raise exception 'invalid_note';
  end if;

  select *
  into v_couple
  from public.couples
  where id = p_couple_id
  for update;

  if not found then
    raise exception 'couple_not_found';
  end if;

  update public.couples
  set streak_count = p_streak
  where id = p_couple_id;

  insert into public.admin_audit_log (
    admin_id,
    action,
    couple_id,
    payload
  )
  values (
    v_uid,
    'set_streak',
    p_couple_id,
    jsonb_build_object(
      'previousStreak', v_couple.streak_count,
      'newStreak', p_streak,
      'note', v_note
    )
  )
  returning id into v_audit_id;

  return jsonb_build_object(
    'ok', true,
    'streakCount', p_streak,
    'auditId', v_audit_id
  );
end;
$$;

create function public.admin_list_errors(
  p_limit integer default 100,
  p_before timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 100), 1), 200);
  v_result jsonb;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select coalesce(jsonb_agg(row_to_json(x) order by x.created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      e.id,
      e.user_id,
      e.couple_id,
      e.route,
      e.platform,
      e.app_version,
      e.message,
      e.stack,
      e.context,
      e.created_at,
      p.display_name,
      u.email
    from public.client_error_logs e
    left join public.profiles p on p.id = e.user_id
    left join auth.users u on u.id = e.user_id
    where p_before is null or e.created_at < p_before
    order by e.created_at desc
    limit v_limit
  ) x;

  return v_result;
end;
$$;

create function public.admin_clear_errors(p_before timestamptz default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_deleted integer;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  delete from public.client_error_logs
  where p_before is null or created_at < p_before;

  get diagnostics v_deleted = row_count;

  insert into public.admin_audit_log (admin_id, action, payload)
  values (
    v_uid,
    'clear_errors',
    jsonb_build_object('deleted', v_deleted, 'before', p_before)
  );

  return v_deleted;
end;
$$;

revoke all on function public.admin_list_couples() from public, anon;
grant execute on function public.admin_list_couples() to authenticated;

revoke all on function public.admin_get_couple(uuid) from public, anon;
grant execute on function public.admin_get_couple(uuid) to authenticated;

revoke all on function public.admin_assign_task(uuid, uuid, uuid) from public, anon;
grant execute on function public.admin_assign_task(uuid, uuid, uuid) to authenticated;

revoke all on function public.admin_adjust_points(uuid, integer, text) from public, anon;
grant execute on function public.admin_adjust_points(uuid, integer, text) to authenticated;

revoke all on function public.admin_set_streak(uuid, integer, text) from public, anon;
grant execute on function public.admin_set_streak(uuid, integer, text) to authenticated;

revoke all on function public.admin_list_errors(integer, timestamptz) from public, anon;
grant execute on function public.admin_list_errors(integer, timestamptz) to authenticated;

revoke all on function public.admin_clear_errors(timestamptz) from public, anon;
grant execute on function public.admin_clear_errors(timestamptz) to authenticated;
