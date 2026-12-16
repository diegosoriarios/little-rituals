import { supabase } from '../lib/supabase';
import type { RedemptionRow, RewardRow } from '../types/database';

const rewardColumns = 'id, couple_id, label, cost, archived, created_at, updated_at';
const redemptionColumns =
  'id, couple_id, reward_id, reward_label, redeemed_by, cost, created_at';

export interface RedeemRewardResult {
  ok: true;
  redemption: RedemptionRow;
  pointsBalance: number;
}

export async function fetchRewards(coupleId: string): Promise<RewardRow[]> {
  const { data, error } = await supabase
    .from('rewards')
    .select(rewardColumns)
    .eq('couple_id', coupleId)
    .order('archived', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) {
    throw error;
  }

  return (data ?? []) as RewardRow[];
}

export async function fetchRedemptions(coupleId: string): Promise<RedemptionRow[]> {
  const { data, error } = await supabase
    .from('redemptions')
    .select(redemptionColumns)
    .eq('couple_id', coupleId)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    throw error;
  }

  return (data ?? []) as RedemptionRow[];
}

export async function createReward(label: string, cost: number): Promise<RewardRow> {
  const { data, error } = await supabase.rpc('create_reward', {
    p_label: label,
    p_cost: cost,
  });

  if (error) {
    throw error;
  }

  const row = (Array.isArray(data) ? data[0] : data) as RewardRow | null;

  if (!row || typeof row.id !== 'string') {
    throw new Error('invalid_response');
  }

  return row;
}

export async function updateReward(
  rewardId: string,
  label: string,
  cost: number,
): Promise<RewardRow> {
  const { data, error } = await supabase.rpc('update_reward', {
    p_reward_id: rewardId,
    p_label: label,
    p_cost: cost,
  });

  if (error) {
    throw error;
  }

  const row = (Array.isArray(data) ? data[0] : data) as RewardRow | null;

  if (!row || typeof row.id !== 'string') {
    throw new Error('invalid_response');
  }

  return row;
}

export async function archiveReward(rewardId: string): Promise<RewardRow> {
  const { data, error } = await supabase.rpc('archive_reward', {
    p_reward_id: rewardId,
  });

  if (error) {
    throw error;
  }

  const row = (Array.isArray(data) ? data[0] : data) as RewardRow | null;

  if (!row || typeof row.id !== 'string') {
    throw new Error('invalid_response');
  }

  return row;
}

export async function redeemReward(rewardId: string): Promise<RedeemRewardResult> {
  const { data, error } = await supabase.rpc('redeem_reward', {
    p_reward_id: rewardId,
  });

  if (error) {
    throw error;
  }

  const result = (Array.isArray(data) ? data[0] : data) as RedeemRewardResult | null;

  if (
    !result ||
    result.ok !== true ||
    !result.redemption ||
    typeof result.redemption.id !== 'string' ||
    typeof result.pointsBalance !== 'number'
  ) {
    throw new Error('invalid_response');
  }

  return result;
}
