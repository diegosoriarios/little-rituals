import { supabase } from '../lib/supabase';
import type { IntensityTier } from '../types/domain';

export async function completeProfile(
  displayName: string,
  birthDate: string,
  intensityMax: IntensityTier,
): Promise<void> {
  const { error } = await supabase.rpc('complete_profile', {
    p_display_name: displayName,
    p_birth_date: birthDate,
    p_intensity_max: intensityMax,
  });

  if (error) {
    throw error;
  }
}

export interface InviteCode {
  code: string;
  expires_at: string;
}

export async function createPairingInvite(): Promise<InviteCode> {
  const { data, error } = await supabase.rpc('create_pairing_invite');

  if (error) {
    throw error;
  }

  const row = (Array.isArray(data) ? data[0] : data) as InviteCode | null;

  if (!row || typeof row.code !== 'string') {
    throw new Error('invalid_response');
  }

  return row;
}

export async function joinCouple(code: string): Promise<void> {
  const { error } = await supabase.rpc('join_couple', {
    p_code: code,
  });

  if (error) {
    throw error;
  }
}
