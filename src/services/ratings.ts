import { supabase } from '../lib/supabase';
import type { RatingRow } from '../types/database';
import type { RatingValue } from '../types/domain';

const ratingColumns = 'id, task_id, member_id, value, created_at';

export interface RateTaskResult {
  ok: true;
  taskId: string;
  value: RatingValue;
}

export async function fetchOwnRatings(taskIds: string[]): Promise<RatingRow[]> {
  if (taskIds.length === 0) {
    return [];
  }

  const { data, error } = await supabase
    .from('ratings')
    .select(ratingColumns)
    .in('task_id', taskIds)
    .order('created_at', { ascending: true });

  if (error) {
    throw error;
  }

  return (data ?? []) as RatingRow[];
}

export async function rateTask(taskId: string, value: RatingValue): Promise<RateTaskResult> {
  const { data, error } = await supabase.rpc('rate_task', {
    p_task_id: taskId,
    p_value: value,
  });

  if (error) {
    throw error;
  }

  const result = (Array.isArray(data) ? data[0] : data) as RateTaskResult | null;

  if (!result || result.ok !== true || typeof result.taskId !== 'string') {
    throw new Error('invalid_response');
  }

  return result;
}
