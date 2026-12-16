create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create type public.couple_status as enum ('active', 'paused', 'ended', 'pendingDeletion');
create type public.cadence as enum ('daily', 'weekly');
create type public.plan_tier as enum ('free', 'paid');
create type public.intensity_tier as enum ('funny', 'cute', 'sexy', 'verySexy');
create type public.task_status as enum ('pending', 'confirmed', 'vetoed', 'rerolled', 'invalidated', 'expired');
create type public.period_outcome as enum ('completed', 'skipped', 'missed');
create type public.no_list_mode as enum ('never', 'notLately');
create type public.rating_value as enum ('loved', 'ok', 'notForMe');
create type public.ledger_reason as enum (
  'confirmation',
  'milestone',
  'reroll',
  'freeze',
  'youPick',
  'themePack',
  'rewardRedemption',
  'submissionBonus'
);
create type public.submission_status as enum ('submitted', 'inReview', 'accepted', 'rejected', 'withdrawn');
create type public.subscription_status as enum ('active', 'grace', 'expired', 'conflict');
create type public.subscription_plan as enum ('monthly', 'annual');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 1 and 80),
  is_adult boolean not null default false,
  adult_confirmed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.couples (
  id uuid primary key default gen_random_uuid(),
  status public.couple_status not null default 'active',
  cadence public.cadence not null default 'weekly',
  time_zone text not null default 'UTC',
  push_time time not null default '08:00',
  plan public.plan_tier not null default 'free',
  points_balance integer not null default 0 check (points_balance >= 0),
  streak_count integer not null default 0 check (streak_count >= 0),
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  check (cadence = 'weekly' or plan = 'paid')
);

create table public.couple_members (
  couple_id uuid not null references public.couples (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  is_active boolean not null default true,
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (couple_id, user_id)
);

create unique index couple_members_one_active_per_user
  on public.couple_members (user_id)
  where is_active;

create index couple_members_couple_active
  on public.couple_members (couple_id)
  where is_active;

create function public.enforce_couple_member_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.couple_members where couple_id = new.couple_id) >= 2 then
    raise exception 'couple_member_limit';
  end if;
  return new;
end;
$$;

create trigger couple_members_limit
  before insert on public.couple_members
  for each row execute function public.enforce_couple_member_limit();

create function public.is_couple_member(p_couple_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.couple_members
    where couple_id = p_couple_id
      and user_id = auth.uid()
  );
$$;

create function public.shares_couple_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.couple_members me
    join public.couple_members other on other.couple_id = me.couple_id
    where me.user_id = auth.uid()
      and other.user_id = p_user_id
  );
$$;

create table public.invite_codes (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles (id) on delete cascade,
  code_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by uuid references public.profiles (id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index invite_codes_creator_active
  on public.invite_codes (creator_id)
  where used_at is null and revoked_at is null;

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples (id) on delete cascade,
  period_key text not null,
  assignee_id uuid not null references public.profiles (id) on delete cascade,
  text text not null check (char_length(text) between 1 and 500),
  intensity public.intensity_tier not null,
  primary_act_tag text not null,
  status public.task_status not null default 'pending',
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id) on delete set null
);

create unique index tasks_one_pending_per_assignee_period
  on public.tasks (couple_id, assignee_id, period_key)
  where status = 'pending';

create index tasks_couple_period on public.tasks (couple_id, period_key);

create table public.streak_periods (
  couple_id uuid not null references public.couples (id) on delete cascade,
  period_key text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  outcome public.period_outcome,
  primary key (couple_id, period_key)
);

create table public.no_list_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  mode public.no_list_mode not null,
  tag text,
  note text,
  created_at timestamptz not null default now(),
  check (tag is not null or note is not null)
);

create index no_list_entries_user on public.no_list_entries (user_id);

create function public.enforce_no_list_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.no_list_entries where user_id = new.user_id) >= 5 then
    raise exception 'no_list_limit';
  end if;
  return new;
end;
$$;

create trigger no_list_entries_limit
  before insert on public.no_list_entries
  for each row execute function public.enforce_no_list_limit();

create table public.ratings (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  member_id uuid not null references public.profiles (id) on delete cascade,
  value public.rating_value not null,
  created_at timestamptz not null default now(),
  unique (task_id, member_id)
);

create table public.points_ledger (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples (id) on delete cascade,
  delta integer not null check (delta <> 0),
  reason public.ledger_reason not null,
  reference_id text not null,
  actor_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (couple_id, reason, reference_id)
);

create index points_ledger_couple on public.points_ledger (couple_id, created_at);

create table public.rewards (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples (id) on delete cascade,
  label text not null check (char_length(trim(label)) between 1 and 120),
  cost integer not null check (cost > 0),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.redemptions (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples (id) on delete cascade,
  reward_id uuid not null references public.rewards (id) on delete restrict,
  redeemed_by uuid not null references public.profiles (id) on delete restrict,
  cost integer not null check (cost > 0),
  created_at timestamptz not null default now()
);

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  submitter_id uuid not null references public.profiles (id) on delete cascade,
  text text not null check (char_length(text) between 1 and 500),
  status public.submission_status not null default 'submitted',
  created_at timestamptz not null default now(),
  moderated_at timestamptz,
  moderated_by uuid references public.profiles (id) on delete set null
);

create index submissions_submitter on public.submissions (submitter_id);

create table public.library_tasks (
  id uuid primary key default gen_random_uuid(),
  text text not null check (char_length(text) between 1 and 500),
  intensity public.intensity_tier not null,
  primary_act_tag text not null,
  source_submission_id uuid references public.submissions (id) on delete set null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null unique references public.couples (id) on delete cascade,
  subscriber_id uuid references public.profiles (id) on delete set null,
  revenuecat_app_user_id uuid,
  status public.subscription_status not null,
  plan public.subscription_plan not null,
  period_ends_at timestamptz,
  updated_at timestamptz not null default now()
);

create table public.device_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  expo_push_token text not null unique,
  platform text not null check (platform in ('ios', 'android')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index device_tokens_user on public.device_tokens (user_id);

create table public.deletion_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  couple_id uuid references public.couples (id) on delete set null,
  requested_at timestamptz not null default now(),
  purge_at timestamptz not null,
  cancelled_at timestamptz,
  completed_at timestamptz
);

create unique index deletion_requests_one_pending_per_user
  on public.deletion_requests (user_id)
  where completed_at is null and cancelled_at is null;

alter table public.profiles enable row level security;
alter table public.couples enable row level security;
alter table public.couple_members enable row level security;
alter table public.invite_codes enable row level security;
alter table public.tasks enable row level security;
alter table public.streak_periods enable row level security;
alter table public.no_list_entries enable row level security;
alter table public.ratings enable row level security;
alter table public.points_ledger enable row level security;
alter table public.rewards enable row level security;
alter table public.redemptions enable row level security;
alter table public.submissions enable row level security;
alter table public.library_tasks enable row level security;
alter table public.subscriptions enable row level security;
alter table public.device_tokens enable row level security;
alter table public.deletion_requests enable row level security;

create policy profiles_select_self_or_partner
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.shares_couple_with(id));

create policy couples_select_member
  on public.couples for select to authenticated
  using (public.is_couple_member(id));

create policy couple_members_select_member
  on public.couple_members for select to authenticated
  using (public.is_couple_member(couple_id) or user_id = (select auth.uid()));

create policy invite_codes_select_creator
  on public.invite_codes for select to authenticated
  using (creator_id = (select auth.uid()));

create policy tasks_select_member
  on public.tasks for select to authenticated
  using (public.is_couple_member(couple_id));

create policy streak_periods_select_member
  on public.streak_periods for select to authenticated
  using (public.is_couple_member(couple_id));

create policy no_list_entries_select_own
  on public.no_list_entries for select to authenticated
  using (user_id = (select auth.uid()));

create policy ratings_select_own
  on public.ratings for select to authenticated
  using (member_id = (select auth.uid()));

create policy points_ledger_select_member
  on public.points_ledger for select to authenticated
  using (
    public.is_couple_member(couple_id)
    and (reason <> 'submissionBonus' or actor_id = (select auth.uid()))
  );

create policy rewards_select_member
  on public.rewards for select to authenticated
  using (public.is_couple_member(couple_id));

create policy redemptions_select_member
  on public.redemptions for select to authenticated
  using (public.is_couple_member(couple_id));

create policy submissions_select_own
  on public.submissions for select to authenticated
  using (submitter_id = (select auth.uid()));

create policy submissions_insert_own
  on public.submissions for insert to authenticated
  with check (
    submitter_id = (select auth.uid())
    and status = 'submitted'
  );

create policy library_tasks_select_active
  on public.library_tasks for select to authenticated
  using (active);

create policy subscriptions_select_member
  on public.subscriptions for select to authenticated
  using (public.is_couple_member(couple_id));

create policy device_tokens_select_own
  on public.device_tokens for select to authenticated
  using (user_id = (select auth.uid()));

create policy device_tokens_insert_own
  on public.device_tokens for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy device_tokens_update_own
  on public.device_tokens for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy device_tokens_delete_own
  on public.device_tokens for delete to authenticated
  using (user_id = (select auth.uid()));

create policy deletion_requests_select_own
  on public.deletion_requests for select to authenticated
  using (user_id = (select auth.uid()));

create function public.complete_profile(p_display_name text, p_birth_date date)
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

  insert into public.profiles (id, display_name, is_adult, adult_confirmed_at)
  values (auth.uid(), trim(p_display_name), true, now())
  on conflict (id) do update
    set display_name = excluded.display_name,
        is_adult = true,
        adult_confirmed_at = coalesce(profiles.adult_confirmed_at, excluded.adult_confirmed_at)
  returning * into v_profile;

  return v_profile;
end;
$$;

create function public.create_pairing_invite()
returns table (code text, expires_at timestamptz)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_code text;
  v_expires_at timestamptz := now() + interval '24 hours';
  v_recent_count integer;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and is_adult
  ) then
    raise exception 'adult_required';
  end if;

  if exists (
    select 1 from public.couple_members
    where user_id = auth.uid() and is_active
  ) then
    raise exception 'already_paired';
  end if;

  select count(*) into v_recent_count
  from public.invite_codes
  where creator_id = auth.uid()
    and created_at > now() - interval '1 hour';

  if v_recent_count >= 5 then
    raise exception 'invite_rate_limited';
  end if;

  update public.invite_codes
  set revoked_at = now()
  where creator_id = auth.uid()
    and used_at is null
    and revoked_at is null;

  v_code := upper(encode(extensions.gen_random_bytes(4), 'hex'));

  insert into public.invite_codes (creator_id, code_hash, expires_at)
  values (
    auth.uid(),
    encode(extensions.digest(v_code, 'sha256'), 'hex'),
    v_expires_at
  );

  return query select v_code, v_expires_at;
end;
$$;

create function public.join_couple(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_invite public.invite_codes%rowtype;
  v_code_hash text;
  v_couple_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and is_adult
  ) then
    raise exception 'adult_required';
  end if;

  if exists (
    select 1 from public.couple_members
    where user_id = auth.uid() and is_active
  ) then
    raise exception 'already_paired';
  end if;

  v_code_hash := encode(extensions.digest(upper(trim(p_code)), 'sha256'), 'hex');

  select * into v_invite
  from public.invite_codes
  where code_hash = v_code_hash
  for update;

  if not found
    or v_invite.used_at is not null
    or v_invite.revoked_at is not null
    or v_invite.expires_at <= now()
  then
    raise exception 'invalid_invite';
  end if;

  if v_invite.creator_id = auth.uid() then
    raise exception 'cannot_join_own_invite';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = v_invite.creator_id and is_adult
  ) then
    raise exception 'invalid_invite';
  end if;

  if exists (
    select 1 from public.couple_members
    where user_id = v_invite.creator_id and is_active
  ) then
    raise exception 'invalid_invite';
  end if;

  insert into public.couples default values
  returning id into v_couple_id;

  insert into public.couple_members (couple_id, user_id)
  values
    (v_couple_id, v_invite.creator_id),
    (v_couple_id, auth.uid());

  update public.invite_codes
  set used_at = now(), used_by = auth.uid()
  where id = v_invite.id;

  update public.invite_codes
  set revoked_at = now()
  where creator_id = auth.uid()
    and used_at is null
    and revoked_at is null;

  return v_couple_id;
end;
$$;

revoke all on all tables in schema public from anon;
grant select on
  public.profiles,
  public.couples,
  public.couple_members,
  public.invite_codes,
  public.tasks,
  public.streak_periods,
  public.no_list_entries,
  public.ratings,
  public.points_ledger,
  public.rewards,
  public.redemptions,
  public.submissions,
  public.library_tasks,
  public.subscriptions,
  public.device_tokens,
  public.deletion_requests
to authenticated;

grant insert on public.submissions to authenticated;
grant insert, update, delete on public.device_tokens to authenticated;

revoke all on function public.is_couple_member(uuid) from public, anon;
grant execute on function public.is_couple_member(uuid) to authenticated;

revoke all on function public.shares_couple_with(uuid) from public, anon;
grant execute on function public.shares_couple_with(uuid) to authenticated;

revoke all on function public.complete_profile(text, date) from public, anon;
grant execute on function public.complete_profile(text, date) to authenticated;

revoke all on function public.create_pairing_invite() from public, anon;
grant execute on function public.create_pairing_invite() to authenticated;

revoke all on function public.join_couple(text) from public, anon;
grant execute on function public.join_couple(text) to authenticated;

revoke all on function public.enforce_couple_member_limit() from public, anon, authenticated;
revoke all on function public.enforce_no_list_limit() from public, anon, authenticated;
