import type {
  Cadence,
  CoupleStatus,
  IntensityTier,
  InvalidationReason,
  NoListMode,
  PlanTier,
  RatingValue,
  TaskStatus,
} from './domain';

export interface ProfileRow {
  id: string;
  display_name: string;
  is_adult: boolean;
  adult_confirmed_at: string | null;
  intensity_max: IntensityTier;
  created_at: string;
}

export interface CoupleRow {
  id: string;
  status: CoupleStatus;
  cadence: Cadence;
  time_zone: string;
  push_time: string;
  plan: PlanTier;
  points_balance: number;
  streak_count: number;
  created_at: string;
  ended_at: string | null;
  paused_by: string | null;
  paused_at: string | null;
}

export interface CoupleMemberRow {
  couple_id: string;
  user_id: string;
  is_active: boolean;
  joined_at: string;
  left_at: string | null;
}

export interface TaskRow {
  id: string;
  couple_id: string;
  period_key: string;
  assignee_id: string;
  text: string;
  intensity: IntensityTier;
  primary_act_tag: string;
  act_tags: string[];
  status: TaskStatus;
  invalidation_reason: InvalidationReason | null;
  created_at: string;
  resolved_at: string | null;
  resolved_by: string | null;
  confirmed_by: string | null;
  library_task_id: string | null;
  archetype?: string | null;
  setting?: 'private' | 'semi-private' | 'public-safe';
  explicit?: boolean;
  flags?: string[];
  admin_override?: boolean;
}

export interface NoListEntryRow {
  id: string;
  user_id: string;
  mode: NoListMode;
  tag: string | null;
  note: string | null;
  created_at: string;
}

export interface ActTagRow {
  tag: string;
  label: string;
  sort_order: number;
  active: boolean;
  created_at: string;
}

export interface RatingRow {
  id: string;
  task_id: string;
  member_id: string;
  value: RatingValue;
  created_at: string;
}

export interface VetoCooldownRow {
  couple_id: string;
  tag: string;
  veto_count: number;
  remaining_generations: number;
  updated_at: string;
}

export interface RewardRow {
  id: string;
  couple_id: string;
  label: string;
  cost: number;
  archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface RedemptionRow {
  id: string;
  couple_id: string;
  reward_id: string;
  reward_label: string;
  redeemed_by: string;
  cost: number;
  created_at: string;
}
