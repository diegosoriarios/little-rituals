import { supabase } from '../lib/supabase';
import type { IntensityTier, LedgerReason, PeriodOutcome, TaskStatus } from '../types/domain';

export interface AdminCoupleMember {
  userId: string;
  displayName: string;
  isActive: boolean;
  joinedAt: string;
  email: string | null;
}

export interface AdminCoupleSummary {
  id: string;
  status: string;
  cadence: string;
  time_zone: string;
  push_time: string;
  plan: string;
  points_balance: number;
  streak_count: number;
  created_at: string;
  ended_at: string | null;
  members: AdminCoupleMember[];
}

export interface AdminTask {
  id: string;
  assigneeId: string;
  text: string;
  intensity: IntensityTier;
  primaryActTag: string;
  actTags: string[];
  status: TaskStatus;
  invalidationReason: string | null;
  adminOverride: boolean;
  archetype: string | null;
  setting: 'private' | 'semi-private' | 'public-safe';
  explicit: boolean;
  flags: string[];
  createdAt: string;
  resolvedAt: string | null;
}

export interface AdminLedgerEntry {
  id: string;
  delta: number;
  reason: LedgerReason;
  referenceId: string;
  actorId: string | null;
  createdAt: string;
}

export interface AdminAuditEntry {
  id: string;
  adminId: string | null;
  action: string;
  targetUserId: string | null;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface AdminCoupleDetail {
  id: string;
  status: string;
  cadence: string;
  timeZone: string;
  pushTime: string;
  plan: string;
  pointsBalance: number;
  streakCount: number;
  createdAt: string;
  endedAt: string | null;
  pausedBy: string | null;
  pausedAt: string | null;
  members: AdminCoupleMember[];
  period: {
    periodKey: string;
    startsAt: string;
    endsAt: string;
    outcome: PeriodOutcome | null;
  };
  tasks: AdminTask[];
  ledger: AdminLedgerEntry[];
  auditLog: AdminAuditEntry[];
}

export interface AdminLibraryTask {
  id: string;
  text: string;
  intensity: IntensityTier;
  primary_act_tag: string;
  act_tags: string[];
  archetype: string | null;
  setting: 'private' | 'semi-private' | 'public-safe';
  explicit: boolean;
  flags: string[];
}

export interface AdminFeatureFlag {
  key: string;
  enabled: boolean;
  description: string;
  updated_at: string;
}

export interface AdminErrorLog {
  id: string;
  user_id: string | null;
  couple_id: string | null;
  route: string | null;
  platform: string | null;
  app_version: string | null;
  message: string;
  stack: string | null;
  context: Record<string, unknown>;
  created_at: string;
  display_name: string | null;
  email: string | null;
}

export interface AdminAssignResult {
  ok: true;
  task: {
    id: string;
    assignee_id: string;
    text: string;
    intensity: IntensityTier;
    status: TaskStatus;
    admin_override?: boolean;
  };
  replacedTaskIds: string[];
  auditId: string;
}

function unwrap<T>(data: unknown): T {
  const value = Array.isArray(data) ? data[0] : data;
  return value as T;
}

export async function adminListCouples(): Promise<AdminCoupleSummary[]> {
  const { data, error } = await supabase.rpc('admin_list_couples');

  if (error) {
    throw error;
  }

  return (unwrap<AdminCoupleSummary[]>(data) ?? []) as AdminCoupleSummary[];
}

export async function adminGetCouple(coupleId: string): Promise<AdminCoupleDetail> {
  const { data, error } = await supabase.rpc('admin_get_couple', {
    p_couple_id: coupleId,
  });

  if (error) {
    throw error;
  }

  const detail = unwrap<AdminCoupleDetail>(data);

  if (!detail || typeof detail.id !== 'string') {
    throw new Error('invalid_response');
  }

  return detail;
}

export async function adminFetchLibraryTasks(): Promise<AdminLibraryTask[]> {
  const { data, error } = await supabase
    .from('library_tasks')
    .select('id, text, intensity, primary_act_tag, act_tags, archetype, setting, explicit, flags')
    .eq('active', true)
    .order('intensity', { ascending: true })
    .order('text', { ascending: true });

  if (error) {
    throw error;
  }

  return (data ?? []) as AdminLibraryTask[];
}

export async function adminAssignTask(
  coupleId: string,
  assigneeId: string,
  libraryTaskId: string,
): Promise<AdminAssignResult> {
  const { data, error } = await supabase.rpc('admin_assign_task', {
    p_couple_id: coupleId,
    p_assignee_id: assigneeId,
    p_library_task_id: libraryTaskId,
  });

  if (error) {
    throw error;
  }

  const result = unwrap<AdminAssignResult>(data);

  if (!result || result.ok !== true || !result.task?.id) {
    throw new Error('invalid_response');
  }

  return result;
}

export async function adminAdjustPoints(
  coupleId: string,
  delta: number,
  note: string | null,
): Promise<{ ok: true; pointsBalance: number; auditId: string }> {
  const { data, error } = await supabase.rpc('admin_adjust_points', {
    p_couple_id: coupleId,
    p_delta: delta,
    p_note: note,
  });

  if (error) {
    throw error;
  }

  const result = unwrap<{ ok: true; pointsBalance: number; auditId: string }>(data);

  if (!result || result.ok !== true || typeof result.pointsBalance !== 'number') {
    throw new Error('invalid_response');
  }

  return result;
}

export async function adminSetStreak(
  coupleId: string,
  streak: number,
  note: string | null,
): Promise<{ ok: true; streakCount: number; auditId: string }> {
  const { data, error } = await supabase.rpc('admin_set_streak', {
    p_couple_id: coupleId,
    p_streak: streak,
    p_note: note,
  });

  if (error) {
    throw error;
  }

  const result = unwrap<{ ok: true; streakCount: number; auditId: string }>(data);

  if (!result || result.ok !== true || typeof result.streakCount !== 'number') {
    throw new Error('invalid_response');
  }

  return result;
}

export async function adminListErrors(limit = 200): Promise<AdminErrorLog[]> {
  const { data, error } = await supabase.rpc('admin_list_errors', {
    p_limit: limit,
  });

  if (error) {
    throw error;
  }

  return (unwrap<AdminErrorLog[]>(data) ?? []) as AdminErrorLog[];
}

export async function adminListFeatureFlags(): Promise<AdminFeatureFlag[]> {
  const { data, error } = await supabase.rpc('admin_list_feature_flags');

  if (error) {
    throw error;
  }

  return (unwrap<AdminFeatureFlag[]>(data) ?? []) as AdminFeatureFlag[];
}

export async function adminSetFeatureFlag(
  key: string,
  enabled: boolean,
): Promise<{ ok: true; key: string; enabled: boolean; invalidated: number }> {
  const { data, error } = await supabase.rpc('admin_set_feature_flag', {
    p_key: key,
    p_enabled: enabled,
  });

  if (error) {
    throw error;
  }

  const result = unwrap<{
    ok: true;
    key: string;
    enabled: boolean;
    invalidated: number;
  }>(data);

  if (!result || result.ok !== true) {
    throw new Error('invalid_response');
  }

  return result;
}

export async function adminClearErrors(before: string | null = null): Promise<number> {
  const { data, error } = await supabase.rpc('admin_clear_errors', {
    p_before: before,
  });

  if (error) {
    throw error;
  }

  return typeof data === 'number' ? data : 0;
}
