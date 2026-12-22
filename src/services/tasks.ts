import { supabase } from '../lib/supabase';
import type { TaskRow } from '../types/database';
import type { IntensityTier, PeriodOutcome } from '../types/domain';

export interface CurrentPeriod {
  periodKey: string;
  startsAt: string;
  endsAt: string;
  outcome: PeriodOutcome | null;
}

export type ConfirmTaskResult =
  | {
      ok: true;
      status: 'confirmed';
      pointsAwarded: number;
      streakIncremented: boolean;
      streak: number;
      pointsBalance: number;
    }
  | { ok: false; reason: 'alreadyConfirmed' };

export type VetoTaskResult =
  | { ok: true; status: 'vetoed' }
  | { ok: false; reason: 'alreadyResolved' };

export interface TaskActionResult {
  ok: true;
  task: TaskRow;
  replacedTaskId: string;
  pointsBalance: number;
}

const taskColumns =
  'id, couple_id, period_key, assignee_id, text, intensity, primary_act_tag, act_tags, status, invalidation_reason, created_at, resolved_at, resolved_by, confirmed_by, library_task_id, archetype, setting, explicit, flags, admin_override';

export async function ensureCurrentPeriod(coupleId: string): Promise<CurrentPeriod> {
  const { data, error } = await supabase.rpc('ensure_current_period', {
    p_couple_id: coupleId,
  });

  if (error) {
    throw error;
  }

  const row = (Array.isArray(data) ? data[0] : data) as CurrentPeriod | null;

  if (!row || typeof row.periodKey !== 'string') {
    throw new Error('invalid_response');
  }

  return row;
}

export async function fetchPeriodTasks(coupleId: string, periodKey: string): Promise<TaskRow[]> {
  const { data, error } = await supabase
    .from('tasks')
    .select(taskColumns)
    .eq('couple_id', coupleId)
    .eq('period_key', periodKey)
    .order('created_at', { ascending: true });

  if (error) {
    throw error;
  }

  return (data ?? []) as TaskRow[];
}

export async function confirmTask(taskId: string): Promise<ConfirmTaskResult> {
  const { data, error } = await supabase.rpc('confirm_task', {
    p_task_id: taskId,
  });

  if (error) {
    throw error;
  }

  const result = (Array.isArray(data) ? data[0] : data) as ConfirmTaskResult | null;

  if (!result || typeof result.ok !== 'boolean') {
    throw new Error('invalid_response');
  }

  return result;
}

export async function vetoTask(taskId: string): Promise<VetoTaskResult> {
  const { data, error } = await supabase.rpc('veto_task', {
    p_task_id: taskId,
  });

  if (error) {
    throw error;
  }

  const result = (Array.isArray(data) ? data[0] : data) as VetoTaskResult | null;

  if (!result || typeof result.ok !== 'boolean') {
    throw new Error('invalid_response');
  }

  return result;
}


function parseTaskActionResult(data: unknown): TaskActionResult {
  const result = (Array.isArray(data) ? data[0] : data) as TaskActionResult | null;

  if (
    !result ||
    result.ok !== true ||
    !result.task ||
    typeof result.task.id !== 'string' ||
    typeof result.replacedTaskId !== 'string' ||
    typeof result.pointsBalance !== 'number'
  ) {
    throw new Error('invalid_response');
  }

  return result;
}

export async function rerollTask(taskId: string): Promise<TaskActionResult> {
  const { data, error } = await supabase.rpc('reroll_task', {
    p_task_id: taskId,
  });

  if (error) {
    throw error;
  }

  return parseTaskActionResult(data);
}

export async function youPickTask(
  taskId: string,
  intensity: IntensityTier,
): Promise<TaskActionResult> {
  const { data, error } = await supabase.rpc('you_pick_task', {
    p_task_id: taskId,
    p_intensity: intensity,
  });

  if (error) {
    throw error;
  }

  return parseTaskActionResult(data);
}
