alter table public.couples
  add column if not exists paused_by uuid references public.profiles (id) on delete set null,
  add column if not exists paused_at timestamptz;

create index if not exists points_ledger_couple_freeze
  on public.points_ledger (couple_id, created_at)
  where reason = 'freeze';

create or replace function public.settle_streak_period(p_couple_id uuid, p_period_key text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_period public.streak_periods%rowtype;
  v_couple public.couples%rowtype;
  v_outcome public.period_outcome;
  v_streak integer;
  v_freezes_used integer;
begin
  select *
  into v_couple
  from public.couples
  where id = p_couple_id
  for update;

  if not found then
    return;
  end if;

  select *
  into v_period
  from public.streak_periods
  where couple_id = p_couple_id
    and period_key = p_period_key
  for update;

  if not found or v_period.outcome is not null then
    return;
  end if;

  update public.tasks
  set status = 'expired',
      resolved_at = now(),
      resolved_by = null
  where couple_id = p_couple_id
    and period_key = p_period_key
    and status = 'pending';

  if exists (
    select 1
    from public.tasks
    where couple_id = p_couple_id
      and period_key = p_period_key
      and status = 'confirmed'
  ) then
    v_outcome := 'completed';
    update public.couples
    set streak_count = streak_count + 1
    where id = p_couple_id
    returning streak_count into v_streak;
    perform public.award_streak_milestones(p_couple_id, v_streak);
  elsif exists (
    select 1
    from public.tasks
    where couple_id = p_couple_id
      and period_key = p_period_key
      and status = 'expired'
  ) then
    if v_couple.status <> 'active' then
      v_outcome := 'skipped';
    elsif v_couple.plan = 'paid' and v_couple.points_balance >= 80 then
      select count(*)
      into v_freezes_used
      from public.points_ledger
      where couple_id = p_couple_id
        and reason = 'freeze'
        and created_at >= date_trunc('month', now() at time zone v_couple.time_zone) at time zone v_couple.time_zone
        and created_at < (date_trunc('month', now() at time zone v_couple.time_zone) + interval '1 month') at time zone v_couple.time_zone;

      if v_freezes_used < 2 then
        insert into public.points_ledger (couple_id, delta, reason, reference_id, actor_id)
        values (p_couple_id, -80, 'freeze', p_period_key, null)
        on conflict (couple_id, reason, reference_id) do nothing;

        if found then
          update public.couples
          set points_balance = points_balance - 80
          where id = p_couple_id;
        end if;

        v_outcome := 'skipped';
      else
        v_outcome := 'missed';
        update public.couples
        set streak_count = 0
        where id = p_couple_id;
      end if;
    else
      v_outcome := 'missed';
      update public.couples
      set streak_count = 0
      where id = p_couple_id;
    end if;
  else
    v_outcome := 'skipped';
  end if;

  update public.streak_periods
  set outcome = v_outcome
  where couple_id = p_couple_id
    and period_key = p_period_key;
end;
$$;

create function public.pause_couple(p_couple_id uuid)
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
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select *
  into v_couple
  from public.couples
  where id = p_couple_id
  for update;

  if not found then
    raise exception 'couple_not_found';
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

  if v_couple.status = 'paused' then
    return jsonb_build_object(
      'status', 'paused',
      'pausedBy', v_couple.paused_by,
      'pausedAt', v_couple.paused_at
    );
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

  if v_period.outcome is null then
    update public.streak_periods
    set outcome = 'skipped'
    where couple_id = p_couple_id
      and period_key = v_current.period_key;
  end if;

  update public.tasks
  set status = 'invalidated',
      invalidation_reason = 'paused',
      resolved_at = now(),
      resolved_by = null
  where couple_id = p_couple_id
    and status = 'pending';

  update public.couples
  set status = 'paused',
      paused_by = v_uid,
      paused_at = now()
  where id = p_couple_id
  returning * into v_couple;

  return jsonb_build_object(
    'status', 'paused',
    'pausedBy', v_couple.paused_by,
    'pausedAt', v_couple.paused_at,
    'periodKey', v_current.period_key
  );
end;
$$;

create function public.resume_couple(p_couple_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_couple public.couples%rowtype;
  v_current record;
  v_cursor date;
  v_period_end date;
  v_key text;
  v_starts_at timestamptz;
  v_ends_at timestamptz;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select *
  into v_couple
  from public.couples
  where id = p_couple_id
  for update;

  if not found then
    raise exception 'couple_not_found';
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

  if v_couple.status <> 'paused' then
    raise exception 'couple_not_paused';
  end if;

  if v_couple.paused_by is distinct from v_uid then
    raise exception 'not_pause_initiator';
  end if;

  select *
  into v_current
  from public.resolve_period(v_couple.cadence, v_couple.time_zone);

  if v_couple.cadence = 'daily' then
    v_cursor := (v_couple.paused_at at time zone v_couple.time_zone)::date;
  else
    v_cursor := date_trunc('week', (v_couple.paused_at at time zone v_couple.time_zone)::date)::date;
  end if;

  while v_cursor <= (now() at time zone v_couple.time_zone)::date loop
    v_key := to_char(v_cursor, 'YYYY-MM-DD');
    if v_couple.cadence = 'daily' then
      v_period_end := v_cursor + 1;
    else
      v_period_end := v_cursor + 7;
    end if;
    v_starts_at := v_cursor::timestamp at time zone v_couple.time_zone;
    v_ends_at := v_period_end::timestamp at time zone v_couple.time_zone;

    insert into public.streak_periods (couple_id, period_key, starts_at, ends_at, outcome)
    values (p_couple_id, v_key, v_starts_at, v_ends_at, 'skipped')
    on conflict (couple_id, period_key) do nothing;

    update public.streak_periods
    set outcome = 'skipped'
    where couple_id = p_couple_id
      and period_key = v_key
      and outcome is null;

    v_cursor := v_period_end;
  end loop;

  insert into public.streak_periods (couple_id, period_key, starts_at, ends_at, outcome)
  values (p_couple_id, v_current.period_key, v_current.starts_at, v_current.ends_at, 'skipped')
  on conflict (couple_id, period_key) do nothing;

  update public.streak_periods
  set outcome = 'skipped'
  where couple_id = p_couple_id
    and period_key = v_current.period_key
    and outcome is null;

  update public.couples
  set status = 'active',
      paused_by = null,
      paused_at = null
  where id = p_couple_id
  returning * into v_couple;

  return jsonb_build_object(
    'status', 'active',
    'periodKey', v_current.period_key
  );
end;
$$;

revoke all on function public.settle_streak_period(uuid, text) from public, anon, authenticated;
revoke all on function public.pause_couple(uuid) from public, anon;
grant execute on function public.pause_couple(uuid) to authenticated;
revoke all on function public.resume_couple(uuid) from public, anon;
grant execute on function public.resume_couple(uuid) to authenticated;
