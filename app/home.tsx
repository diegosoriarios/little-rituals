import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Card, InlineError, Screen, Subtitle, Title } from '../src/components/ui';
import { errorMessage } from '../src/lib/errors';
import { useApp } from '../src/providers/AppProvider';
import { pauseCouple, resumeCouple } from '../src/services/pause';
import { fetchOwnRatings, rateTask } from '../src/services/ratings';
import {
  confirmTask,
  ensureCurrentPeriod,
  fetchPeriodTasks,
  rerollTask,
  vetoTask,
  youPickTask,
  type CurrentPeriod,
} from '../src/services/tasks';
import { colors, fontSizes, spacing } from '../src/theme';
import type { TaskRow } from '../src/types/database';
import { intensityLevels } from '../src/types/domain';
import type {
  IntensityTier,
  InvalidationReason,
  PeriodOutcome,
  RatingValue,
  TaskStatus,
} from '../src/types/domain';

const taskStatusLabels: Record<TaskStatus, string> = {
  pending: 'Waiting',
  confirmed: 'Confirmed',
  vetoed: 'Vetoed',
  rerolled: 'Rerolled',
  invalidated: 'Invalidated',
  expired: 'Expired',
};

const invalidationLabels: Record<InvalidationReason, string> = {
  consent: 'Invalidated by consent',
  paused: 'Invalidated by pause',
};

const intensityLabels: Record<IntensityTier, string> = {
  funny: 'Funny',
  cute: 'Cute',
  sexy: 'Sexy',
  verySexy: 'Very sexy',
};

const outcomeMessages: Record<PeriodOutcome, string> = {
  completed: 'Your streak is secured for this period.',
  skipped: 'This period was skipped, so your streak held.',
  missed: 'This period was missed, so your streak reset.',
};

const ratingOptions: { value: RatingValue; label: string }[] = [
  { value: 'loved', label: 'Loved' },
  { value: 'ok', label: 'OK' },
  { value: 'notForMe', label: 'Not for me' },
];

function isResolved(status: TaskStatus): boolean {
  return status === 'confirmed' || status === 'vetoed' || status === 'expired';
}

function formatLabel(value: string): string {
  if (!value) {
    return '';
  }
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function formatDeadline(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function statusColor(status: TaskStatus): string {
  if (status === 'confirmed') {
    return colors.success;
  }
  if (status === 'expired') {
    return colors.warning;
  }
  if (status === 'pending') {
    return colors.accent;
  }
  return colors.inkMuted;
}

export default function HomeScreen() {
  const router = useRouter();
  const { profile, couple, memberProfiles, refresh, signOut } = useApp();
  const [error, setError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [loadingBoard, setLoadingBoard] = useState(false);
  const [period, setPeriod] = useState<CurrentPeriod | null>(null);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [acting, setActing] = useState<{
    taskId: string;
    action: 'confirm' | 'veto' | 'reroll' | 'youPick';
    intensity?: IntensityTier;
  } | null>(null);
  const [ratings, setRatings] = useState<Record<string, RatingValue>>({});
  const [ratingAction, setRatingAction] = useState<{ taskId: string; value: RatingValue } | null>(
    null,
  );
  const [coupleAction, setCoupleAction] = useState<'pause' | 'resume' | null>(null);
  const coupleId = couple?.id ?? null;
  const coupleStatus = couple?.status ?? null;
  const profileId = profile?.id ?? null;

  const reloadBoard = useCallback(async () => {
    if (!coupleId) {
      return;
    }
    if (coupleStatus !== 'active') {
      setPeriod(null);
      setTasks([]);
      setRatings({});
      return;
    }
    const current = await ensureCurrentPeriod(coupleId);
    const rows = await fetchPeriodTasks(coupleId, current.periodKey);
    const ownTaskIds = rows
      .filter((task) => task.assignee_id === profileId && isResolved(task.status))
      .map((task) => task.id);
    const ownRatings = await fetchOwnRatings(ownTaskIds);
    setPeriod(current);
    setTasks(rows);
    setRatings(
      Object.fromEntries(ownRatings.map((rating) => [rating.task_id, rating.value])),
    );
  }, [coupleId, coupleStatus, profileId]);

  useFocusEffect(
    useCallback(() => {
      if (!coupleId) {
        setPeriod(null);
        setTasks([]);
        setRatings({});
        return;
      }

      let active = true;
      setLoadingBoard(true);
      setError(null);
      reloadBoard()
        .catch((caught) => {
          if (active) {
            setError(errorMessage(caught));
          }
        })
        .finally(() => {
          if (active) {
            setLoadingBoard(false);
          }
        });

      return () => {
        active = false;
      };
    }, [coupleId, reloadBoard]),
  );

  const handleSignOut = async () => {
    setError(null);
    setSigningOut(true);
    try {
      await signOut();
    } catch (caught) {
      setError(errorMessage(caught));
      setSigningOut(false);
    }
  };

  if (!profile) {
    return <Redirect href="/" />;
  }

  if (!couple) {
    return (
      <Screen>
        <Text style={styles.kicker}>LITTLE RITUALS</Text>
        <Title>Hi, {profile.display_name}.</Title>
        <Subtitle>
          Your Little Rituals account is ready. Pair with a partner whenever you want.
        </Subtitle>

        <InlineError message={error} />

        <Card>
          <Text style={styles.cardTitle}>You're not paired yet</Text>
          <Text style={styles.cardBody}>
            Pair with one partner to unlock rituals, shared points, streaks, and rewards. You
            can browse now, and set your own consent and no-list in the meantime.
          </Text>
          <Button
            label="Pair with a partner"
            onPress={() => router.push('/onboarding/pair')}
          />
        </Card>

        <Card>
          <Text style={styles.cardTitle}>Consent & no-list</Text>
          <Text style={styles.cardBody}>
            Set your intensity ceiling and no-list now. Your boundaries carry over when you
            pair.
          </Text>
          <Button
            label="Open consent settings"
            tone="secondary"
            onPress={() => router.push('/settings')}
          />
        </Card>

        <Button
          label="Sign out"
          tone="secondary"
          onPress={() => void handleSignOut()}
          loading={signingOut}
        />
      </Screen>
    );
  }

  const partner = memberProfiles.find((member) => member.id !== profile.id);
  const deadline = period ? formatDeadline(period.endsAt) : '';
  const pausedBy = memberProfiles.find((member) => member.id === couple.paused_by);
  const pausedByName = pausedBy?.display_name ?? 'your partner';
  const pausedByMe = couple.paused_by === profile.id;
  const sharedIntensityCap = partner
    ? Math.min(
        intensityLevels[profile.intensity_max],
        intensityLevels[partner.intensity_max],
      )
    : intensityLevels[profile.intensity_max];
  const youPickOptions = (Object.keys(intensityLevels) as IntensityTier[]).filter(
    (tier) => intensityLevels[tier] <= sharedIntensityCap,
  );

  const handleTaskAction = async (
    taskId: string,
    action: 'confirm' | 'veto' | 'reroll' | 'youPick',
    intensity?: IntensityTier,
  ) => {
    setError(null);
    setActing({ taskId, action, intensity });
    try {
      if (action === 'confirm') {
        await confirmTask(taskId);
      } else if (action === 'veto') {
        await vetoTask(taskId);
      } else if (action === 'reroll') {
        await rerollTask(taskId);
      } else if (intensity) {
        await youPickTask(taskId, intensity);
      }
      await refresh();
      await reloadBoard();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setActing(null);
    }
  };

  const handleRateTask = async (taskId: string, value: RatingValue) => {
    setError(null);
    setRatingAction({ taskId, value });
    try {
      const result = await rateTask(taskId, value);
      setRatings((current) => ({ ...current, [taskId]: result.value }));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setRatingAction(null);
    }
  };

  const handleCoupleAction = async (action: 'pause' | 'resume') => {
    if (!coupleId) {
      return;
    }
    setError(null);
    setCoupleAction(action);
    try {
      if (action === 'pause') {
        await pauseCouple(coupleId);
      } else {
        await resumeCouple(coupleId);
      }
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCoupleAction(null);
    }
  };

  return (
    <Screen>
      <Text style={styles.kicker}>LITTLE RITUALS</Text>
      <Title>Hi, {profile.display_name}.</Title>
      <Subtitle>
        {partner
          ? `Your private space with ${partner.display_name}.`
          : 'Your private space is ready.'}
      </Subtitle>

      <InlineError message={error} />

      <Card>
        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{couple.points_balance}</Text>
            <Text style={styles.statLabel}>points</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.stat}>
            <Text style={styles.statValue}>{couple.streak_count}</Text>
            <Text style={styles.statLabel}>streak</Text>
          </View>
        </View>
      </Card>

      {couple.status === 'active' ? (
        <>
          <Text style={styles.sectionTitle}>
            {couple.cadence === 'daily' ? "Today's rituals" : "This week's rituals"}
          </Text>
          {deadline ? <Text style={styles.sectionHint}>Closes {deadline}</Text> : null}
          {period?.outcome ? (
            <Text
              style={[
                styles.outcomeText,
                period.outcome !== 'completed' && styles.outcomeTextMuted,
              ]}
            >
              {outcomeMessages[period.outcome]}
            </Text>
          ) : null}

          {loadingBoard && tasks.length === 0 ? (
            <Card>
              <Text style={styles.cardBody}>Loading this period...</Text>
            </Card>
          ) : null}

          {!error && !loadingBoard && tasks.length === 0 ? (
            <Card>
              <Text style={styles.cardBody}>No rituals are open right now. Check back soon.</Text>
            </Card>
          ) : null}

          {tasks.map((task) => {
            const isMine = task.assignee_id === profile.id;
            const isPending = task.status === 'pending';
            const assignee = memberProfiles.find((member) => member.id === task.assignee_id);
            const confirmingThis =
              acting?.taskId === task.id && acting.action === 'confirm' ? true : false;
            const vetoingThis =
              acting?.taskId === task.id && acting.action === 'veto' ? true : false;
            const rerollingThis =
              acting?.taskId === task.id && acting.action === 'reroll' ? true : false;
            const canReroll = couple.plan === 'paid' && couple.points_balance >= 30;
            const canYouPick = couple.plan === 'paid' && couple.points_balance >= 40;
            const currentRating = ratings[task.id];
            const ratingThis = ratingAction?.taskId === task.id ? ratingAction.value : null;

            return (
              <Card key={task.id}>
                <View style={styles.taskHeader}>
                  <Text style={styles.taskOwner}>
                    {isMine ? 'For you' : `For ${assignee?.display_name ?? 'your partner'}`}
                  </Text>
                  <Text style={styles.taskMeta}>{intensityLabels[task.intensity]}</Text>
                </View>
                <Text style={styles.taskText}>{task.text}</Text>
                <Text style={[styles.taskStatus, { color: statusColor(task.status) }]}>
                  {task.status === 'invalidated' && task.invalidation_reason
                    ? invalidationLabels[task.invalidation_reason]
                    : taskStatusLabels[task.status]}
                </Text>

                {isPending ? (
                  <View style={styles.taskActions}>
                    {isMine ? (
                      <Text style={styles.taskHint}>Your partner confirms this one.</Text>
                    ) : (
                      <Button
                        label="Confirm"
                        onPress={() => void handleTaskAction(task.id, 'confirm')}
                        loading={confirmingThis}
                        disabled={acting !== null}
                      />
                    )}
                    <View style={isMine ? styles.actionSpacer : styles.actionGap}>
                      <Button
                        label="Veto"
                        tone="secondary"
                        onPress={() => void handleTaskAction(task.id, 'veto')}
                        loading={vetoingThis}
                        disabled={acting !== null}
                      />
                    </View>

                    {isMine && couple.plan === 'paid' ? (
                      <View style={styles.taskTool}>
                        <Text style={styles.taskToolTitle}>Reroll · 30 pts</Text>
                        <Text style={styles.taskToolHint}>
                          Replace this with another eligible task. One reroll per task slot each
                          period.
                        </Text>
                        <Button
                          label={canReroll ? 'Reroll task' : `Need ${30 - couple.points_balance} more pts`}
                          tone="secondary"
                          onPress={() => void handleTaskAction(task.id, 'reroll')}
                          loading={rerollingThis}
                          disabled={!canReroll || acting !== null}
                        />
                      </View>
                    ) : null}

                    {!isMine && couple.plan === 'paid' ? (
                      <View style={styles.taskTool}>
                        <Text style={styles.taskToolTitle}>You-pick · 40 pts</Text>
                        <Text style={styles.taskToolHint}>
                          Replace your partner's task with a tier you choose. It still needs
                          confirmation and can be vetoed.
                        </Text>
                        <View style={styles.youPickRow}>
                          {youPickOptions.map((tier) => {
                            const pickingThis =
                              acting?.taskId === task.id &&
                              acting.action === 'youPick' &&
                              acting.intensity === tier;
                            const disabled = !canYouPick || acting !== null;
                            return (
                              <Pressable
                                key={tier}
                                accessibilityRole="button"
                                accessibilityState={{ disabled, busy: pickingThis }}
                                disabled={disabled}
                                onPress={() =>
                                  void handleTaskAction(task.id, 'youPick', tier)
                                }
                                style={[
                                  styles.youPickChip,
                                  pickingThis && styles.youPickChipActive,
                                  disabled && styles.youPickChipDisabled,
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.youPickChipText,
                                    pickingThis && styles.youPickChipTextActive,
                                  ]}
                                >
                                  {pickingThis
                                    ? 'Replacing...'
                                    : intensityLabels[tier]}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                        {!canYouPick ? (
                          <Text style={styles.taskToolHint}>
                            Need {40 - couple.points_balance} more points for you-pick.
                          </Text>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                ) : null}

                {isMine && isResolved(task.status) ? (
                  <View style={styles.ratingBlock}>
                    <Text style={styles.ratingLabel}>How was it?</Text>
                    <Text style={styles.ratingHint}>
                      Private to you. Ratings never change points, consent, or your streak.
                    </Text>
                    <View style={styles.ratingRow}>
                      {ratingOptions.map((option) => {
                        const selected = currentRating === option.value;
                        return (
                          <Pressable
                            key={option.value}
                            accessibilityRole="radio"
                            accessibilityState={{ selected, disabled: ratingAction !== null }}
                            disabled={ratingAction !== null}
                            onPress={() => void handleRateTask(task.id, option.value)}
                            style={[styles.ratingChip, selected && styles.ratingChipSelected]}
                          >
                            <Text
                              style={[
                                styles.ratingChipLabel,
                                selected && styles.ratingChipLabelSelected,
                              ]}
                            >
                              {option.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    {ratingThis ? (
                      <Text style={styles.ratingHint}>Saving your rating...</Text>
                    ) : null}
                    {currentRating === 'notForMe' ? (
                      <Pressable onPress={() => router.push('/settings')}>
                        <Text style={styles.ratingShortcut}>
                          Want to see less like this? Add a no-list entry in Settings.
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
              </Card>
            );
          })}

          <Card>
            <Text style={styles.cardTitle}>Need a break?</Text>
            <Text style={styles.cardBody}>
              Pause stops rituals and reminders and holds your streak. Either partner can pause;
              only the partner who paused can resume.
            </Text>
            <Button
              label="Pause couple"
              tone="secondary"
              onPress={() => void handleCoupleAction('pause')}
              loading={coupleAction === 'pause'}
              disabled={coupleAction !== null}
            />
          </Card>
        </>
      ) : couple.status === 'paused' ? (
        <Card>
          <Text style={styles.cardTitle}>Paused</Text>
          <Text style={styles.cardBody}>
            Rituals and reminders are on hold. Your streak is protected while paused.
          </Text>
          {couple.paused_by ? (
            <View style={[styles.row, styles.pausedRow]}>
              <Text style={styles.rowLabel}>Paused by</Text>
              <Text style={styles.rowValue}>{pausedByMe ? 'You' : pausedByName}</Text>
            </View>
          ) : null}
          {pausedByMe ? (
            <Button
              label="Resume couple"
              onPress={() => void handleCoupleAction('resume')}
              loading={coupleAction === 'resume'}
              disabled={coupleAction !== null}
            />
          ) : (
            <Text style={styles.cardHint}>
              Only {pausedByName} can resume. You can pick things back up together then.
            </Text>
          )}
        </Card>
      ) : (
        <Card>
          <Text style={styles.cardBody}>This couple space is not active right now.</Text>
        </Card>
      )}

      <Card>
        <Text style={styles.cardTitle}>Your rhythm</Text>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Plan</Text>
          <Text style={styles.rowValue}>{formatLabel(couple.plan)}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Cadence</Text>
          <Text style={styles.rowValue}>{formatLabel(couple.cadence)}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Check-in</Text>
          <Text style={styles.rowValue}>{couple.push_time}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Time zone</Text>
          <Text style={styles.rowValue}>{couple.time_zone}</Text>
        </View>
        <View style={[styles.row, styles.rowLast]}>
          <Text style={styles.rowLabel}>Freeze</Text>
          <Text style={styles.rowValue}>80 pts · max 2/month</Text>
        </View>
        <Text style={styles.cardHint}>
          On a paid plan, a freeze is used automatically when a period would be missed, keeping
          your streak. Paused time never uses a freeze.
        </Text>
      </Card>

      <Card>
        <Text style={styles.cardTitle}>Consent & no-list</Text>
        <Text style={styles.cardBody}>
          Change your intensity ceiling or list what is off the table. Anything either of you
          lists is excluded for both of you, and pending rituals update right away.
        </Text>
        <Button
          label="Open consent settings"
          tone="secondary"
          onPress={() => router.push('/settings')}
        />
      </Card>

      <Card>
        <Text style={styles.cardTitle}>Rewards</Text>
        <Text style={styles.cardBody}>
          Turn shared points into something you both enjoy. Either partner can add, edit, or
          redeem a reward without waiting for approval.
        </Text>
        <Button
          label="Open rewards"
          tone="secondary"
          onPress={() => router.push('/rewards')}
        />
      </Card>

      <Button
        label="Sign out"
        tone="secondary"
        onPress={() => void handleSignOut()}
        loading={signingOut}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  kicker: {
    color: colors.accent,
    fontSize: fontSizes.xs,
    fontWeight: '700',
    letterSpacing: 2,
    marginBottom: spacing.md,
  },
  statsRow: {
    alignItems: 'center',
    flexDirection: 'row',
  },
  stat: {
    alignItems: 'center',
    flex: 1,
  },
  statValue: {
    color: colors.accent,
    fontSize: fontSizes.xxl,
    fontWeight: '700',
  },
  statLabel: {
    color: colors.inkMuted,
    fontSize: fontSizes.sm,
    marginTop: spacing.xs,
  },
  statDivider: {
    backgroundColor: colors.border,
    height: 56,
    width: 1,
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: fontSizes.lg,
    fontWeight: '700',
    marginBottom: spacing.xs,
  },
  sectionHint: {
    color: colors.inkMuted,
    fontSize: fontSizes.sm,
    marginBottom: spacing.sm,
  },
  outcomeText: {
    color: colors.success,
    fontSize: fontSizes.sm,
    fontWeight: '600',
    marginBottom: spacing.md,
  },
  outcomeTextMuted: {
    color: colors.inkMuted,
  },
  cardTitle: {
    color: colors.ink,
    fontSize: fontSizes.lg,
    fontWeight: '700',
    marginBottom: spacing.sm,
  },
  cardBody: {
    color: colors.inkMuted,
    fontSize: fontSizes.md,
    lineHeight: 22,
  },
  cardHint: {
    color: colors.inkMuted,
    fontSize: fontSizes.sm,
    lineHeight: 20,
    marginTop: spacing.md,
  },
  pausedRow: {
    marginBottom: spacing.md,
    marginTop: spacing.md,
  },
  taskHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  taskOwner: {
    color: colors.accent,
    fontSize: fontSizes.xs,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  taskMeta: {
    color: colors.inkMuted,
    fontSize: fontSizes.xs,
    fontWeight: '600',
  },
  taskText: {
    color: colors.ink,
    fontSize: fontSizes.lg,
    fontWeight: '600',
    lineHeight: 28,
    marginBottom: spacing.sm,
  },
  taskStatus: {
    fontSize: fontSizes.sm,
    fontWeight: '700',
    marginBottom: spacing.md,
  },
  taskActions: {
    marginTop: spacing.xs,
  },
  taskHint: {
    color: colors.inkMuted,
    fontSize: fontSizes.sm,
    marginBottom: spacing.sm,
  },
  actionGap: {
    marginTop: spacing.sm,
  },
  actionSpacer: {
    marginTop: 0,
  },
  taskTool: {
    borderTopColor: colors.border,
    borderTopWidth: 1,
    marginTop: spacing.md,
    paddingTop: spacing.md,
  },
  taskToolTitle: {
    color: colors.ink,
    fontSize: fontSizes.sm,
    fontWeight: '700',
    marginBottom: spacing.xs,
  },
  taskToolHint: {
    color: colors.inkMuted,
    fontSize: fontSizes.xs,
    lineHeight: 18,
    marginBottom: spacing.sm,
  },
  youPickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  youPickChip: {
    backgroundColor: colors.surface,
    borderColor: colors.accent,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  youPickChipActive: {
    backgroundColor: colors.accent,
  },
  youPickChipDisabled: {
    opacity: 0.45,
  },
  youPickChipText: {
    color: colors.accent,
    fontSize: fontSizes.sm,
    fontWeight: '600',
  },
  youPickChipTextActive: {
    color: colors.surface,
  },
  ratingBlock: {
    borderTopColor: colors.border,
    borderTopWidth: 1,
    marginTop: spacing.sm,
    paddingTop: spacing.md,
  },
  ratingLabel: {
    color: colors.ink,
    fontSize: fontSizes.sm,
    fontWeight: '700',
    marginBottom: spacing.xs,
  },
  ratingHint: {
    color: colors.inkMuted,
    fontSize: fontSizes.xs,
    lineHeight: 18,
    marginBottom: spacing.sm,
  },
  ratingRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  ratingChip: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  ratingChipSelected: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  ratingChipLabel: {
    color: colors.ink,
    fontSize: fontSizes.sm,
    fontWeight: '600',
  },
  ratingChipLabelSelected: {
    color: colors.surface,
  },
  ratingShortcut: {
    color: colors.accent,
    fontSize: fontSizes.sm,
    fontWeight: '600',
    lineHeight: 20,
    marginTop: spacing.sm,
  },
  row: {
    alignItems: 'center',
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
  },
  rowLast: {
    borderBottomWidth: 0,
    paddingBottom: 0,
  },
  rowLabel: {
    color: colors.inkMuted,
    fontSize: fontSizes.sm,
  },
  rowValue: {
    color: colors.ink,
    fontSize: fontSizes.sm,
    fontWeight: '600',
    maxWidth: '60%',
    textAlign: 'right',
  },
});
