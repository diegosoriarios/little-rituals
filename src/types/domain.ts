export const intensityLevels = {
  funny: 1,
  cute: 2,
  sexy: 3,
  verySexy: 4,
} as const;

export type IntensityTier = keyof typeof intensityLevels;
export type PlanTier = 'free' | 'paid';
export type Cadence = 'daily' | 'weekly';
export type PeriodOutcome = 'completed' | 'skipped' | 'missed';
export type TaskStatus =
  | 'pending'
  | 'confirmed'
  | 'vetoed'
  | 'rerolled'
  | 'invalidated'
  | 'expired';
export type InvalidationReason = 'consent' | 'paused' | 'featureFlag';
export type NoListMode = 'never' | 'notLately';
export type RatingValue = 'loved' | 'ok' | 'notForMe';
export type SubscriptionStatus = 'active' | 'grace' | 'expired' | 'conflict';
export type SubmissionStatus =
  | 'submitted'
  | 'inReview'
  | 'accepted'
  | 'rejected'
  | 'withdrawn';
export type CoupleStatus = 'active' | 'paused' | 'ended' | 'pendingDeletion';
export type MemberStatus = 'active' | 'pendingDeletion';
export type LedgerReason =
  | 'confirmation'
  | 'milestone'
  | 'reroll'
  | 'freeze'
  | 'youPick'
  | 'themePack'
  | 'rewardRedemption'
  | 'submissionBonus'
  | 'adminAdjustment';

export interface Member {
  id: string;
  displayName: string;
  intensityMax: IntensityTier;
  status: MemberStatus;
}

export interface Couple {
  id: string;
  memberIds: string[];
  status: CoupleStatus;
  cadence: Cadence;
  timezone: string;
  pushTime: string;
  plan: PlanTier;
}

export interface Task {
  id: string;
  coupleId: string;
  periodKey: string;
  assigneeId: string;
  text: string;
  intensity: IntensityTier;
  primaryActTag: string;
  status: TaskStatus;
  createdAt: string;
  resolvedAt?: string;
}

export interface StreakPeriod {
  key: string;
  startsAt: string;
  endsAt: string;
  outcome?: PeriodOutcome;
}

export interface NoListEntry {
  id: string;
  memberId: string;
  mode: NoListMode;
  tag?: string;
  note?: string;
  createdAt: string;
}

export interface Rating {
  id: string;
  taskId: string;
  memberId: string;
  value: RatingValue;
  createdAt: string;
}

export interface PointsLedgerEntry {
  id: string;
  coupleId: string;
  delta: number;
  reason: LedgerReason;
  referenceId?: string;
  actorId?: string;
  createdAt: string;
}

export interface Reward {
  id: string;
  coupleId: string;
  label: string;
  cost: number;
  archived: boolean;
  createdAt: string;
}

export interface Redemption {
  id: string;
  coupleId: string;
  rewardId: string;
  rewardLabel: string;
  redeemedBy: string;
  cost: number;
  createdAt: string;
}

export interface Subscription {
  id: string;
  coupleId: string;
  subscriberId: string;
  status: SubscriptionStatus;
  plan: 'monthly' | 'annual';
  periodEndsAt?: string;
}

export interface Submission {
  id: string;
  submitterId: string;
  text: string;
  status: SubmissionStatus;
  createdAt: string;
}

export interface DeletionRequest {
  id: string;
  memberId: string;
  requestedAt: string;
  purgeAt: string;
  cancelledAt?: string;
  completedAt?: string;
}
