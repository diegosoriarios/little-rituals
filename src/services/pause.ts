import { supabase } from '../lib/supabase';

export interface PauseState {
  status: 'paused';
  pausedBy: string;
  pausedAt: string;
  periodKey?: string;
}

export interface ResumeState {
  status: 'active';
  periodKey: string;
}

export async function pauseCouple(coupleId: string): Promise<PauseState> {
  const { data, error } = await supabase.rpc('pause_couple', {
    p_couple_id: coupleId,
  });

  if (error) {
    throw error;
  }

  const result = (Array.isArray(data) ? data[0] : data) as PauseState | null;

  if (
    !result ||
    result.status !== 'paused' ||
    typeof result.pausedBy !== 'string' ||
    typeof result.pausedAt !== 'string'
  ) {
    throw new Error('invalid_response');
  }

  return result;
}

export async function resumeCouple(coupleId: string): Promise<ResumeState> {
  const { data, error } = await supabase.rpc('resume_couple', {
    p_couple_id: coupleId,
  });

  if (error) {
    throw error;
  }

  const result = (Array.isArray(data) ? data[0] : data) as ResumeState | null;

  if (
    !result ||
    result.status !== 'active' ||
    typeof result.periodKey !== 'string'
  ) {
    throw new Error('invalid_response');
  }

  return result;
}
