import { supabase } from '../lib/supabase';
import type { CoupleMemberRow, CoupleRow, ProfileRow } from '../types/database';

const profileColumns =
  'id, display_name, is_adult, adult_confirmed_at, intensity_max, created_at';
const coupleColumns =
  'id, status, cadence, time_zone, push_time, plan, points_balance, streak_count, created_at, ended_at, paused_by, paused_at';
const memberColumns = 'couple_id, user_id, is_active, joined_at, left_at';

export async function fetchProfile(userId: string): Promise<ProfileRow | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select(profileColumns)
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data as ProfileRow | null;
}

export interface ActiveCoupleData {
  couple: CoupleRow;
  members: CoupleMemberRow[];
  profiles: ProfileRow[];
}

export async function fetchActiveCouple(userId: string): Promise<ActiveCoupleData | null> {
  const { data: membership, error: membershipError } = await supabase
    .from('couple_members')
    .select('couple_id')
    .eq('user_id', userId)
    .eq('is_active', true)
    .maybeSingle();

  if (membershipError) {
    throw membershipError;
  }

  if (!membership) {
    return null;
  }

  const coupleId = membership.couple_id as string;

  const { data: couple, error: coupleError } = await supabase
    .from('couples')
    .select(coupleColumns)
    .eq('id', coupleId)
    .maybeSingle();

  if (coupleError) {
    throw coupleError;
  }

  if (!couple) {
    return null;
  }

  const { data: members, error: membersError } = await supabase
    .from('couple_members')
    .select(memberColumns)
    .eq('couple_id', coupleId);

  if (membersError) {
    throw membersError;
  }

  const memberRows = (members ?? []) as CoupleMemberRow[];
  const memberIds = memberRows.map((member) => member.user_id);

  const { data: profiles, error: profilesError } = await supabase
    .from('profiles')
    .select(profileColumns)
    .in('id', memberIds);

  if (profilesError) {
    throw profilesError;
  }

  return {
    couple: couple as CoupleRow,
    members: memberRows,
    profiles: (profiles ?? []) as ProfileRow[],
  };
}
