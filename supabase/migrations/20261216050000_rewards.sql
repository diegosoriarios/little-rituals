alter table public.redemptions
  add column if not exists reward_label text;

update public.redemptions r
set reward_label = rw.label
from public.rewards rw
where rw.id = r.reward_id
  and r.reward_label is null;

update public.redemptions
set reward_label = 'Reward'
where reward_label is null;

alter table public.redemptions
  alter column reward_label set not null;

alter table public.redemptions
  add constraint redemptions_reward_label_length
  check (char_length(trim(reward_label)) between 1 and 120);

create index if not exists redemptions_couple_created
  on public.redemptions (couple_id, created_at desc);

create index if not exists redemptions_reward
  on public.redemptions (reward_id);

create function public.create_reward(p_label text, p_cost integer)
returns public.rewards
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_couple public.couples%rowtype;
  v_label text := trim(coalesce(p_label, ''));
  v_reward public.rewards%rowtype;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select c.*
  into v_couple
  from public.couples c
  join public.couple_members cm on cm.couple_id = c.id
  where cm.user_id = v_uid
    and cm.is_active
  for update of c;

  if not found then
    raise exception 'not_couple_member';
  end if;

  if v_couple.status not in ('active', 'paused') then
    raise exception 'couple_not_active';
  end if;

  if char_length(v_label) not between 1 and 120 then
    raise exception 'invalid_reward_label';
  end if;

  if p_cost is null or p_cost <= 0 then
    raise exception 'invalid_reward_cost';
  end if;

  insert into public.rewards (couple_id, label, cost)
  values (v_couple.id, v_label, p_cost)
  returning * into v_reward;

  return v_reward;
end;
$$;

create function public.update_reward(p_reward_id uuid, p_label text, p_cost integer)
returns public.rewards
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_couple public.couples%rowtype;
  v_reward public.rewards%rowtype;
  v_label text := trim(coalesce(p_label, ''));
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select c.*
  into v_couple
  from public.couples c
  join public.couple_members cm on cm.couple_id = c.id
  where cm.user_id = v_uid
    and cm.is_active
  for update of c;

  if not found then
    raise exception 'not_couple_member';
  end if;

  if v_couple.status not in ('active', 'paused') then
    raise exception 'couple_not_active';
  end if;

  select *
  into v_reward
  from public.rewards
  where id = p_reward_id
    and couple_id = v_couple.id
  for update;

  if not found then
    raise exception 'reward_not_found';
  end if;

  if v_reward.archived then
    raise exception 'reward_archived';
  end if;

  if char_length(v_label) not between 1 and 120 then
    raise exception 'invalid_reward_label';
  end if;

  if p_cost is null or p_cost <= 0 then
    raise exception 'invalid_reward_cost';
  end if;

  update public.rewards
  set label = v_label,
      cost = p_cost,
      updated_at = now()
  where id = v_reward.id
  returning * into v_reward;

  return v_reward;
end;
$$;

create function public.archive_reward(p_reward_id uuid)
returns public.rewards
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_couple public.couples%rowtype;
  v_reward public.rewards%rowtype;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select c.*
  into v_couple
  from public.couples c
  join public.couple_members cm on cm.couple_id = c.id
  where cm.user_id = v_uid
    and cm.is_active
  for update of c;

  if not found then
    raise exception 'not_couple_member';
  end if;

  if v_couple.status not in ('active', 'paused') then
    raise exception 'couple_not_active';
  end if;

  select *
  into v_reward
  from public.rewards
  where id = p_reward_id
    and couple_id = v_couple.id
  for update;

  if not found then
    raise exception 'reward_not_found';
  end if;

  if not v_reward.archived then
    update public.rewards
    set archived = true,
        updated_at = now()
    where id = v_reward.id
    returning * into v_reward;
  end if;

  return v_reward;
end;
$$;

create function public.redeem_reward(p_reward_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_couple public.couples%rowtype;
  v_reward public.rewards%rowtype;
  v_redemption public.redemptions%rowtype;
  v_redemption_id uuid := gen_random_uuid();
  v_points_balance integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select c.*
  into v_couple
  from public.couples c
  join public.couple_members cm on cm.couple_id = c.id
  where cm.user_id = v_uid
    and cm.is_active
  for update of c;

  if not found then
    raise exception 'not_couple_member';
  end if;

  if v_couple.status not in ('active', 'paused') then
    raise exception 'couple_not_active';
  end if;

  select *
  into v_reward
  from public.rewards
  where id = p_reward_id
    and couple_id = v_couple.id
  for update;

  if not found then
    raise exception 'reward_not_found';
  end if;

  if v_reward.archived then
    raise exception 'reward_archived';
  end if;

  if v_couple.points_balance < v_reward.cost then
    raise exception 'insufficient_points';
  end if;

  insert into public.redemptions (
    id,
    couple_id,
    reward_id,
    reward_label,
    redeemed_by,
    cost
  )
  values (
    v_redemption_id,
    v_couple.id,
    v_reward.id,
    v_reward.label,
    v_uid,
    v_reward.cost
  )
  returning * into v_redemption;

  insert into public.points_ledger (
    couple_id,
    delta,
    reason,
    reference_id,
    actor_id
  )
  values (
    v_couple.id,
    -v_reward.cost,
    'rewardRedemption',
    'redemption:' || v_redemption_id,
    v_uid
  );

  update public.couples
  set points_balance = points_balance - v_reward.cost
  where id = v_couple.id
  returning points_balance into v_points_balance;

  return jsonb_build_object(
    'ok', true,
    'redemption', to_jsonb(v_redemption),
    'pointsBalance', v_points_balance
  );
end;
$$;

revoke all on function public.create_reward(text, integer) from public, anon;
grant execute on function public.create_reward(text, integer) to authenticated;

revoke all on function public.update_reward(uuid, text, integer) from public, anon;
grant execute on function public.update_reward(uuid, text, integer) to authenticated;

revoke all on function public.archive_reward(uuid) from public, anon;
grant execute on function public.archive_reward(uuid) to authenticated;

revoke all on function public.redeem_reward(uuid) from public, anon;
grant execute on function public.redeem_reward(uuid) to authenticated;
