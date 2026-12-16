import { supabase } from '../lib/supabase';
import type { VetoCooldownRow } from '../types/database';

const cooldownColumns = 'couple_id, tag, veto_count, remaining_generations, updated_at';

export async function fetchVetoCooldowns(coupleId: string): Promise<VetoCooldownRow[]> {
  const { data, error } = await supabase
    .from('veto_cooldowns')
    .select(cooldownColumns)
    .eq('couple_id', coupleId)
    .gt('remaining_generations', 0)
    .order('updated_at', { ascending: true });

  if (error) {
    throw error;
  }

  return (data ?? []) as VetoCooldownRow[];
}
