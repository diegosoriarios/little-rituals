-- Admin allowlist, client error logs, audit log, and helper/error-reporting
-- functions. Tables are accessed only through security-definer RPCs.

create table public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.client_error_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  couple_id uuid references public.couples (id) on delete set null,
  route text,
  platform text,
  app_version text,
  message text not null,
  stack text,
  context jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index client_error_logs_created_at
  on public.client_error_logs (created_at desc);

create index client_error_logs_user
  on public.client_error_logs (user_id);

create table public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.profiles (id) on delete set null,
  action text not null,
  couple_id uuid references public.couples (id) on delete set null,
  target_user_id uuid references public.profiles (id) on delete set null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index admin_audit_log_created_at
  on public.admin_audit_log (created_at desc);

create index admin_audit_log_couple
  on public.admin_audit_log (couple_id, created_at desc);

alter table public.admin_users enable row level security;
alter table public.client_error_logs enable row level security;
alter table public.admin_audit_log enable row level security;

-- No direct API access: all reads/writes go through the RPCs below.
revoke all on table public.admin_users from public, anon, authenticated;
revoke all on table public.client_error_logs from public, anon, authenticated;
revoke all on table public.admin_audit_log from public, anon, authenticated;

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admin_users
    where user_id = auth.uid()
  );
$$;

create function public.am_i_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin();
$$;

create function public.log_client_error(
  p_message text,
  p_stack text default null,
  p_context jsonb default '{}'::jsonb,
  p_route text default null,
  p_platform text default null,
  p_app_version text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid;
  v_id uuid;
  v_message text := left(trim(coalesce(p_message, '')), 2000);
  v_recent_count integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  if v_message = '' then
    v_message := '(empty error message)';
  end if;

  -- Basic flood protection: 60 log rows per user per 5 minutes.
  select count(*)
  into v_recent_count
  from public.client_error_logs
  where user_id = v_uid
    and created_at > now() - interval '5 minutes';

  if v_recent_count >= 60 then
    raise exception 'error_log_rate_limited';
  end if;

  select couple_id
  into v_couple_id
  from public.couple_members
  where user_id = v_uid
    and is_active
  limit 1;

  insert into public.client_error_logs (
    user_id,
    couple_id,
    route,
    platform,
    app_version,
    message,
    stack,
    context
  )
  values (
    v_uid,
    v_couple_id,
    left(coalesce(p_route, ''), 300),
    left(coalesce(p_platform, ''), 60),
    left(coalesce(p_app_version, ''), 60),
    v_message,
    left(coalesce(p_stack, ''), 8000),
    case
      when p_context is null or jsonb_typeof(p_context) <> 'object' then '{}'::jsonb
      else p_context
    end
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

revoke all on function public.am_i_admin() from public, anon;
grant execute on function public.am_i_admin() to authenticated;

revoke all on function public.log_client_error(text, text, jsonb, text, text, text) from public, anon;
grant execute on function public.log_client_error(text, text, jsonb, text, text, text) to authenticated;

-- Bootstrap your admin account once via the SQL editor:
--   insert into public.admin_users (user_id)
--   select id from auth.users where email = 'you@example.com'
--   on conflict (user_id) do nothing;
