alter table public.profiles
  add column if not exists intensity_max public.intensity_tier not null default 'funny';

alter table public.library_tasks
  add column if not exists act_tags text[] not null default '{}';

alter table public.tasks
  add column if not exists act_tags text[] not null default '{}',
  add column if not exists library_task_id uuid references public.library_tasks (id) on delete set null,
  add column if not exists confirmed_by uuid references public.profiles (id) on delete set null;

create table public.veto_cooldowns (
  couple_id uuid not null references public.couples (id) on delete cascade,
  tag text not null,
  veto_count integer not null default 0 check (veto_count >= 0),
  remaining_generations integer not null default 0 check (remaining_generations >= 0),
  updated_at timestamptz not null default now(),
  primary key (couple_id, tag)
);

alter table public.veto_cooldowns enable row level security;

create policy veto_cooldowns_select_member
  on public.veto_cooldowns for select to authenticated
  using (public.is_couple_member(couple_id));

grant select on public.veto_cooldowns to authenticated;

insert into public.library_tasks (text, intensity, primary_act_tag, act_tags)
values
  ('Send your partner a joke so bad it earns a dramatic eye roll.', 'funny', 'humor', array['humor']),
  ('Leave a silly voice note describing your partner as a very serious superhero.', 'funny', 'humor', array['humor', 'words']),
  ('Invent a two-line poem about your partner''s best quality.', 'funny', 'words', array['words', 'play']),
  ('Do your best impression of your partner''s morning stretch.', 'funny', 'play', array['play', 'humor']),
  ('Leave a warm note where your partner will find it today.', 'cute', 'notes', array['notes', 'words']),
  ('Take a ten-minute tea or coffee break together with phones away.', 'cute', 'quality_time', array['quality_time']),
  ('Give your partner a five-minute shoulder rub.', 'cute', 'touch', array['touch']),
  ('Share one small thing you appreciated about your partner today.', 'cute', 'words', array['words', 'quality_time']),
  ('Put on a song you both like and ask your partner for a slow dance.', 'sexy', 'dance', array['dance', 'touch']),
  ('Whisper one thing you find attractive about your partner.', 'sexy', 'words', array['words', 'romance']),
  ('Take ten minutes for unhurried touch, with no goal in mind.', 'sexy', 'touch', array['touch', 'romance']),
  ('Start a slow kiss and let your partner set the pace.', 'sexy', 'kissing', array['kissing', 'touch']),
  ('Choose a private spot at home and make out like you have nowhere else to be.', 'verySexy', 'kissing', array['kissing', 'intimacy']),
  ('Plan a distraction-free evening and let your partner set the pace.', 'verySexy', 'intimacy', array['intimacy', 'quality_time']),
  ('Share one private fantasy you would both enjoy, with no pressure to act on it.', 'verySexy', 'intimacy', array['intimacy', 'words']),
  ('Set aside twenty minutes for slow, unhurried intimacy and check in with each other.', 'verySexy', 'intimacy', array['intimacy', 'touch']);

create function public.intensity_level(p_tier public.intensity_tier)
returns integer
language sql
immutable
as $$
  select case p_tier
    when 'funny' then 1
    when 'cute' then 2
    when 'sexy' then 3
    when 'verySexy' then 4
  end;
$$;

create function public.effective_intensity_cap(p_couple_id uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select least(
    coalesce(
      (
        select min(public.intensity_level(p.intensity_max))
        from public.couple_members cm
        join public.profiles p on p.id = cm.user_id
        where cm.couple_id = p_couple_id
          and cm.is_active
      ),
      1
    ),
    coalesce(
      (
        select case when c.plan = 'free' then 2 else 4 end
        from public.couples c
        where c.id = p_couple_id
      ),
      2
    )
  );
$$;

create function public.resolve_period(p_cadence public.cadence, p_time_zone text)
returns table (period_key text, starts_at timestamptz, ends_at timestamptz)
language plpgsql
stable
as $$
declare
  v_local_date date := (now() at time zone p_time_zone)::date;
  v_start_date date;
  v_next_date date;
begin
  if p_cadence = 'daily' then
    v_start_date := v_local_date;
    v_next_date := v_local_date + 1;
  else
    v_start_date := date_trunc('week', v_local_date)::date;
    v_next_date := v_start_date + 7;
  end if;

  period_key := to_char(v_start_date, 'YYYY-MM-DD');
  starts_at := v_start_date::timestamp at time zone p_time_zone;
  ends_at := v_next_date::timestamp at time zone p_time_zone;
  return next;
end;
$$;

create function public.award_streak_milestones(p_couple_id uuid, p_streak integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bonus integer;
  v_reference text;
begin
  if p_streak = 7 then
    v_bonus := 20;
    v_reference := 'streak-7';
  elsif p_streak = 30 then
    v_bonus := 50;
    v_reference := 'streak-30';
  elsif p_streak = 100 then
    v_bonus := 100;
    v_reference := 'streak-100';
  else
    return;
  end if;

  insert into public.points_ledger (couple_id, delta, reason, reference_id, actor_id)
  values (p_couple_id, v_bonus, 'milestone', v_reference, null)
  on conflict (couple_id, reason, reference_id) do nothing;

  if found then
    update public.couples
    set points_balance = points_balance + v_bonus
    where id = p_couple_id;
  end if;
end;
$$;

create function public.settle_streak_period(p_couple_id uuid, p_period_key text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_period public.streak_periods%rowtype;
  v_outcome public.period_outcome;
  v_streak integer;
begin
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
    v_outcome := 'missed';
    update public.couples
    set streak_count = 0
    where id = p_couple_id;
  else
    v_outcome := 'skipped';
  end if;

  update public.streak_periods
  set outcome = v_outcome
  where couple_id = p_couple_id
    and period_key = p_period_key;
end;
$$;

create function public.ensure_current_period(p_couple_id uuid)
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
  v_library_id uuid;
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

    v_library_id := null;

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

create function public.confirm_task(p_task_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_task public.tasks%rowtype;
  v_couple public.couples%rowtype;
  v_current record;
  v_period public.streak_periods%rowtype;
  v_is_first boolean;
  v_points integer;
  v_streak integer;
  v_points_balance integer;
  v_points_awarded integer := 0;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select couple_id
  into v_couple.id
  from public.tasks
  where id = p_task_id;

  if not found then
    raise exception 'task_not_found';
  end if;

  select *
  into v_couple
  from public.couples
  where id = v_couple.id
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

  if v_task.status = 'confirmed' then
    return jsonb_build_object('ok', false, 'reason', 'alreadyConfirmed');
  end if;

  if v_task.status <> 'pending' then
    raise exception 'task_not_pending';
  end if;

  if v_task.assignee_id = v_uid then
    raise exception 'self_confirm';
  end if;

  if v_couple.status <> 'active' then
    raise exception 'couple_not_active';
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

  v_is_first := v_period.outcome is null;

  update public.tasks
  set status = 'confirmed',
      confirmed_by = v_uid,
      resolved_by = v_uid,
      resolved_at = now()
  where id = v_task.id;

  insert into public.points_ledger (couple_id, delta, reason, reference_id, actor_id)
  values (v_task.couple_id, 10, 'confirmation', v_task.id::text, v_uid)
  on conflict (couple_id, reason, reference_id) do nothing;

  if found then
    v_points_awarded := 10;
    update public.couples
    set points_balance = points_balance + 10
    where id = v_task.couple_id
    returning points_balance into v_points;
  end if;

  if v_is_first then
    update public.streak_periods
    set outcome = 'completed'
    where couple_id = v_task.couple_id
      and period_key = v_task.period_key;

    update public.couples
    set streak_count = streak_count + 1
    where id = v_task.couple_id
    returning streak_count into v_streak;

    perform public.award_streak_milestones(v_task.couple_id, v_streak);
  end if;

  select c.points_balance, c.streak_count
  into v_points_balance, v_streak
  from public.couples c
  where c.id = v_task.couple_id;

  return jsonb_build_object(
    'ok', true,
    'status', 'confirmed',
    'pointsAwarded', v_points_awarded,
    'streakIncremented', v_is_first,
    'streak', v_streak,
    'pointsBalance', v_points_balance
  );
end;
$$;

create function public.veto_task(p_task_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_task public.tasks%rowtype;
  v_couple public.couples%rowtype;
  v_current record;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select couple_id
  into v_couple.id
  from public.tasks
  where id = p_task_id;

  if not found then
    raise exception 'task_not_found';
  end if;

  select *
  into v_couple
  from public.couples
  where id = v_couple.id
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

  if v_task.status <> 'pending' then
    return jsonb_build_object('ok', false, 'reason', 'alreadyResolved');
  end if;

  if v_couple.status <> 'active' then
    raise exception 'couple_not_active';
  end if;

  select *
  into v_current
  from public.resolve_period(v_couple.cadence, v_couple.time_zone);

  if v_task.period_key <> v_current.period_key or now() >= v_current.ends_at then
    raise exception 'period_closed';
  end if;

  update public.tasks
  set status = 'vetoed',
      resolved_by = v_uid,
      resolved_at = now()
  where id = v_task.id;

  insert into public.veto_cooldowns (couple_id, tag, veto_count, remaining_generations)
  values (v_task.couple_id, v_task.primary_act_tag, 1, 0)
  on conflict (couple_id, tag) do update
    set veto_count = case
          when public.veto_cooldowns.veto_count + 1 >= 3 then 0
          else public.veto_cooldowns.veto_count + 1
        end,
        remaining_generations = case
          when public.veto_cooldowns.veto_count + 1 >= 3 then greatest(public.veto_cooldowns.remaining_generations, 5)
          else public.veto_cooldowns.remaining_generations
        end,
        updated_at = now();

  return jsonb_build_object('ok', true, 'status', 'vetoed');
end;
$$;

drop function public.complete_profile(text, date);

create function public.complete_profile(
  p_display_name text,
  p_birth_date date,
  p_intensity_max public.intensity_tier
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.profiles;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  if p_display_name is null or char_length(trim(p_display_name)) not between 1 and 80 then
    raise exception 'invalid_display_name';
  end if;

  if p_birth_date is null or p_birth_date > (current_date - interval '18 years')::date then
    raise exception 'adult_required';
  end if;

  if p_intensity_max is null then
    raise exception 'invalid_intensity';
  end if;

  insert into public.profiles (id, display_name, is_adult, adult_confirmed_at, intensity_max)
  values (auth.uid(), trim(p_display_name), true, now(), p_intensity_max)
  on conflict (id) do update
    set display_name = excluded.display_name,
        is_adult = true,
        intensity_max = excluded.intensity_max,
        adult_confirmed_at = coalesce(profiles.adult_confirmed_at, excluded.adult_confirmed_at)
  returning * into v_profile;

  return v_profile;
end;
$$;

revoke all on function public.intensity_level(public.intensity_tier) from public, anon, authenticated;
revoke all on function public.effective_intensity_cap(uuid) from public, anon, authenticated;
revoke all on function public.resolve_period(public.cadence, text) from public, anon, authenticated;
revoke all on function public.award_streak_milestones(uuid, integer) from public, anon, authenticated;
revoke all on function public.settle_streak_period(uuid, text) from public, anon, authenticated;

revoke all on function public.ensure_current_period(uuid) from public, anon;
grant execute on function public.ensure_current_period(uuid) to authenticated;

revoke all on function public.confirm_task(uuid) from public, anon;
grant execute on function public.confirm_task(uuid) to authenticated;

revoke all on function public.veto_task(uuid) from public, anon;
grant execute on function public.veto_task(uuid) to authenticated;

revoke all on function public.complete_profile(text, date, public.intensity_tier) from public, anon;
grant execute on function public.complete_profile(text, date, public.intensity_tier) to authenticated;
