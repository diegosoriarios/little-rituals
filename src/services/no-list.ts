import { supabase } from '../lib/supabase';
import type { ActTagRow, NoListEntryRow } from '../types/database';
import type { IntensityTier, NoListMode } from '../types/domain';

const noListColumns = 'id, user_id, mode, tag, note, created_at';
const actTagColumns = 'tag, label, sort_order, active, created_at';

export async function fetchActTags(): Promise<ActTagRow[]> {
  const { data, error } = await supabase
    .from('act_tags')
    .select(actTagColumns)
    .eq('active', true)
    .order('sort_order', { ascending: true });

  if (error) {
    throw error;
  }

  return (data ?? []) as ActTagRow[];
}

export async function fetchNoListEntries(
  memberIds: string[],
): Promise<NoListEntryRow[]> {
  if (memberIds.length === 0) {
    return [];
  }

  const { data, error } = await supabase
    .from('no_list_entries')
    .select(noListColumns)
    .in('user_id', memberIds)
    .order('created_at', { ascending: true });

  if (error) {
    throw error;
  }

  return (data ?? []) as NoListEntryRow[];
}

export async function setIntensityMax(intensityMax: IntensityTier): Promise<void> {
  const { data, error } = await supabase.rpc('set_intensity_max', {
    p_intensity_max: intensityMax,
  });

  if (error) {
    throw error;
  }

  const row = (Array.isArray(data) ? data[0] : data) as { id?: string } | null;

  if (!row || typeof row.id !== 'string') {
    throw new Error('invalid_response');
  }
}

export async function addNoListEntry(
  mode: NoListMode,
  tag: string | null,
  note: string | null,
): Promise<NoListEntryRow> {
  const { data, error } = await supabase.rpc('add_no_list_entry', {
    p_mode: mode,
    p_tag: tag,
    p_note: note,
  });

  if (error) {
    throw error;
  }

  const row = (Array.isArray(data) ? data[0] : data) as NoListEntryRow | null;

  if (!row || typeof row.id !== 'string') {
    throw new Error('invalid_response');
  }

  return row;
}

export async function removeNoListEntry(entryId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_no_list_entry', {
    p_entry_id: entryId,
  });

  if (error) {
    throw error;
  }
}
