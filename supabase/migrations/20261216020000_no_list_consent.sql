alter table public.tasks
  add column if not exists invalidation_reason text;

alter table public.tasks
  drop constraint if exists tasks_invalidation_reason_check;

alter table public.tasks
  add constraint tasks_invalidation_reason_check check (
    (status = 'invalidated' and invalidation_reason is not null)
    or (status <> 'invalidated' and invalidation_reason is null)
  );

create table public.act_tags (
  tag text primary key check (tag ~ '^[a-z][a-z0-9_]*$'),
  label text not null check (char_length(trim(label)) between 1 and 80),
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.act_tags enable row level security;

create policy act_tags_select_active
  on public.act_tags for select to authenticated
  using (active);

grant select on public.act_tags to authenticated;

insert into public.act_tags (tag, label, sort_order)
values
  ('humor', 'Humor and jokes', 10),
  ('words', 'Words and compliments', 20),
  ('play', 'Playful challenges', 30),
  ('notes', 'Notes and messages', 40),
  ('quality_time', 'Quality time', 50),
  ('touch', 'Touch and affection', 60),
  ('dance', 'Music and dancing', 70),
  ('romance', 'Romance', 80),
  ('kissing', 'Kissing', 90),
  ('intimacy', 'Intimacy', 100)
on conflict (tag) do nothing;

alter table public.no_list_entries
  add constraint no_list_entries_tag_fkey
    foreign key (tag) references public.act_tags (tag) on update cascade,
  add constraint no_list_entries_text_check check (
    (tag is null or tag ~ '^[a-z][a-z0-9_]*$')
    and (note is null or char_length(trim(note)) between 1 and 80)
    and (tag is not null or note is not null)
  );

create policy no_list_entries_select_shared
  on public.no_list_entries for select to authenticated
  using (public.shares_couple_with(user_id));

create function public.member_intensity_cap(p_couple_id uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select min(public.intensity_level(p.intensity_max))
      from public.couple_members cm
      join public.profiles p on p.id = cm.user_id
      where cm.couple_id = p_couple_id
        and cm.is_active
    ),
    1
  );
$$;

create function public.invalidate_consent_tasks(p_couple_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cap integer := public.member_intensity_cap(p_couple_id);
  v_count integer;
begin
  update public.tasks t
  set status = 'invalidated',
      invalidation_reason = 'consent',
      resolved_at = now(),
      resolved_by = null
  where t.couple_id = p_couple_id
    and t.status = 'pending'
    and (
      public.intensity_level(t.intensity) > v_cap
      or t.primary_act_tag in ('public', 'photos')
      or t.act_tags && array['public', 'photos']::text[]
      or exists (
        select 1
        from public.no_list_entries nle
        where nle.user_id in (
          select cm.user_id
          from public.couple_members cm
          where cm.couple_id = p_couple_id
            and cm.is_active
        )
          and (
            (
              nle.tag is not null
              and (nle.tag = t.primary_act_tag or nle.tag = any(t.act_tags))
            )
            or (
              nle.note is not null
              and nle.note <> ''
              and lower(t.text) like '%' || lower(trim(nle.note)) || '%'
            )
          )
      )
    );

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.complete_profile(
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
  v_couple_id uuid;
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

  select c.id
  into v_couple_id
  from public.couple_members cm
  join public.couples c on c.id = cm.couple_id
  where cm.user_id = auth.uid()
    and cm.is_active
  for update of c;

  insert into public.profiles (id, display_name, is_adult, adult_confirmed_at, intensity_max)
  values (auth.uid(), trim(p_display_name), true, now(), p_intensity_max)
  on conflict (id) do update
    set display_name = excluded.display_name,
        is_adult = true,
        intensity_max = excluded.intensity_max,
        adult_confirmed_at = coalesce(profiles.adult_confirmed_at, excluded.adult_confirmed_at)
  returning * into v_profile;

  if v_couple_id is not null then
    perform public.invalidate_consent_tasks(v_couple_id);
  end if;

  return v_profile;
end;
$$;

create function public.set_intensity_max(p_intensity_max public.intensity_tier)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.profiles;
  v_couple_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  if p_intensity_max is null then
    raise exception 'invalid_intensity';
  end if;

  select c.id
  into v_couple_id
  from public.couple_members cm
  join public.couples c on c.id = cm.couple_id
  where cm.user_id = auth.uid()
    and cm.is_active
  for update of c;

  update public.profiles
  set intensity_max = p_intensity_max
  where id = auth.uid()
    and is_adult
  returning * into v_profile;

  if not found then
    raise exception 'profile_not_found';
  end if;

  if v_couple_id is not null then
    perform public.invalidate_consent_tasks(v_couple_id);
  end if;

  return jsonb_build_object(
    'id', v_profile.id,
    'intensityMax', v_profile.intensity_max
  );
end;
$$;

create function public.add_no_list_entry(
  p_mode public.no_list_mode,
  p_tag text default null,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid;
  v_tag text;
  v_note text;
  v_entry public.no_list_entries;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  if p_mode is null then
    raise exception 'invalid_mode';
  end if;

  if not exists (
    select 1
    from public.profiles
    where id = v_uid
      and is_adult
  ) then
    raise exception 'adult_required';
  end if;

  select c.id
  into v_couple_id
  from public.couple_members cm
  join public.couples c on c.id = cm.couple_id
  where cm.user_id = v_uid
    and cm.is_active
  for update of c;

  v_tag := nullif(lower(trim(coalesce(p_tag, ''))), '');
  v_note := nullif(trim(coalesce(p_note, '')), '');

  if v_tag is not null then
    if not exists (
      select 1
      from public.act_tags
      where tag = v_tag
        and active
    ) then
      raise exception 'invalid_tag';
    end if;
  end if;

  if v_note is not null and char_length(v_note) > 80 then
    raise exception 'invalid_note';
  end if;

  if v_tag is null and v_note is null then
    raise exception 'no_list_entry_required';
  end if;

  insert into public.no_list_entries (user_id, mode, tag, note)
  values (v_uid, p_mode, v_tag, v_note)
  returning * into v_entry;

  if v_couple_id is not null then
    perform public.invalidate_consent_tasks(v_couple_id);
  end if;

  return to_jsonb(v_entry);
end;
$$;

create function public.remove_no_list_entry(p_entry_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_couple_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  select c.id
  into v_couple_id
  from public.couple_members cm
  join public.couples c on c.id = cm.couple_id
  where cm.user_id = auth.uid()
    and cm.is_active
  for update of c;

  delete from public.no_list_entries
  where id = p_entry_id
    and user_id = auth.uid();

  if not found then
    raise exception 'no_list_entry_not_found';
  end if;
end;
$$;

create or replace function public.confirm_task(p_task_id uuid)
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

  if not exists (
    select 1
    from public.couple_members
    where couple_id = v_couple.id
      and user_id = v_uid
      and is_active
  ) then
    raise exception 'not_couple_member';
  end if;

  if v_couple.status <> 'active' then
    raise exception 'couple_not_active';
  end if;

  perform public.invalidate_consent_tasks(v_couple.id);

  select *
  into v_task
  from public.tasks
  where id = p_task_id
  for update;

  if not found then
    raise exception 'task_not_found';
  end if;

  if v_task.status = 'confirmed' then
    return jsonb_build_object('ok', false, 'reason', 'alreadyConfirmed');
  end if;

  if v_task.status = 'invalidated' then
    return jsonb_build_object('ok', false, 'reason', 'invalidated');
  end if;

  if v_task.status <> 'pending' then
    raise exception 'task_not_pending';
  end if;

  if v_task.assignee_id = v_uid then
    raise exception 'self_confirm';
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

create or replace function public.veto_task(p_task_id uuid)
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

  if not exists (
    select 1
    from public.couple_members
    where couple_id = v_couple.id
      and user_id = v_uid
      and is_active
  ) then
    raise exception 'not_couple_member';
  end if;

  if v_couple.status <> 'active' then
    raise exception 'couple_not_active';
  end if;

  perform public.invalidate_consent_tasks(v_couple.id);

  select *
  into v_task
  from public.tasks
  where id = p_task_id
  for update;

  if not found then
    raise exception 'task_not_found';
  end if;

  if v_task.status <> 'pending' then
    return jsonb_build_object('ok', false, 'reason', 'alreadyResolved');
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

revoke all on function public.member_intensity_cap(uuid) from public, anon, authenticated;
revoke all on function public.invalidate_consent_tasks(uuid) from public, anon, authenticated;

revoke all on function public.complete_profile(text, date, public.intensity_tier) from public, anon;
grant execute on function public.complete_profile(text, date, public.intensity_tier) to authenticated;

revoke all on function public.set_intensity_max(public.intensity_tier) from public, anon;
grant execute on function public.set_intensity_max(public.intensity_tier) to authenticated;

revoke all on function public.add_no_list_entry(public.no_list_mode, text, text) from public, anon;
grant execute on function public.add_no_list_entry(public.no_list_mode, text, text) to authenticated;

revoke all on function public.remove_no_list_entry(uuid) from public, anon;
grant execute on function public.remove_no_list_entry(uuid) to authenticated;

revoke all on function public.confirm_task(uuid) from public, anon;
grant execute on function public.confirm_task(uuid) to authenticated;

revoke all on function public.veto_task(uuid) from public, anon;
grant execute on function public.veto_task(uuid) to authenticated;
