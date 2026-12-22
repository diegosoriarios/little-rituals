import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  Badge,
  Banner,
  Button,
  Card,
  Chip,
  HudPill,
  InlineError,
  Screen,
  Subtitle,
  Title,
  intensityBackground,
  intensityBadgeColors,
  intensityLabel,
} from '../../src/components/ui';
import { reportError } from '../../src/lib/errors';
import { useApp } from '../../src/providers/AppProvider';
import { fetchOwnRatings, rateTask } from '../../src/services/ratings';
import {
  confirmTask,
  ensureCurrentPeriod,
  fetchPeriodTasks,
  rerollTask,
  vetoTask,
  youPickTask,
  type CurrentPeriod,
} from '../../src/services/tasks';
import { colors, fonts, spacing, type CanvasName } from '../../src/theme';
import type { TaskRow } from '../../src/types/database';
import { intensityLevels } from '../../src/types/domain';
import type {
  IntensityTier,
  InvalidationReason,
  PeriodOutcome,
  RatingValue,
  TaskStatus,
} from '../../src/types/domain';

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
  featureFlag: 'Invalidated by content settings',
};

const outcomeMessages: Record<PeriodOutcome, string> = {
  completed: 'Your streak is secured for this period.',
  skipped: 'This period was skipped, so your streak held.',
  missed: 'This period was missed, so your streak reset.',
};

const ratingOptions: { value: RatingValue; label: string }[] = [
  { value: 'loved', label: '♥ Loved' },
  { value: 'ok', label: '👍 OK' },
  { value: 'notForMe', label: 'Not for me' },
];

type TierCanvas = 'sun' | 'coral' | 'sky' | 'lilac';

const canvasForIntensity: Record<IntensityTier, TierCanvas> = {
  funny: 'sun',
  cute: 'coral',
  sexy: 'sky',
  verySexy: 'lilac',
};

const emojiForIntensity: Record<IntensityTier, string> = {
  funny: '💃',
  cute: '💌',
  sexy: '💋',
  verySexy: '🔥',
};

function isResolved(status: TaskStatus): boolean {
  return status === 'confirmed' || status === 'vetoed' || status === 'expired';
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
    return colors.rose;
  }
  return colors.inkMuted;
}

function statusBadgeColors(status: TaskStatus): { background: string; color: string } {
  if (status === 'confirmed') {
    return { background: colors.successSoft, color: colors.success };
  }
  if (status === 'expired') {
    return { background: colors.warningSoft, color: colors.warning };
  }
  if (status === 'vetoed') {
    return { background: colors.dangerSoft, color: colors.danger };
  }
  return { background: colors.surface, color: colors.inkMuted };
}

function latestTaskFor(tasks: TaskRow[], assigneeId: string): TaskRow | undefined {
  let latest: TaskRow | undefined;
  for (const task of tasks) {
    if (task.assignee_id !== assigneeId) {
      continue;
    }
    if (
      !latest ||
      new Date(task.created_at).getTime() >= new Date(latest.created_at).getTime()
    ) {
      latest = task;
    }
  }
  return latest;
}

export default function HomeScreen() {
  const router = useRouter();
  const { profile, couple, memberProfiles, refresh } = useApp();
  const [error, setError] = useState<string | null>(null);
  const [loadingBoard, setLoadingBoard] = useState(false);
  const [period, setPeriod] = useState<CurrentPeriod | null>(null);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [activeSide, setActiveSide] = useState<'me' | 'partner'>('me');
  const [youPickOpen, setYouPickOpen] = useState(false);
  const [acting, setActing] = useState<{
    taskId: string;
    action: 'confirm' | 'veto' | 'reroll' | 'youPick';
    intensity?: IntensityTier;
  } | null>(null);
  const [ratings, setRatings] = useState<Record<string, RatingValue>>({});
  const [ratingAction, setRatingAction] = useState<{ taskId: string; value: RatingValue } | null>(
    null,
  );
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
            setError(reportError(caught));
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

  if (!profile) {
    return <Redirect href="/" />;
  }

  if (!couple) {
    return (
      <Screen canvas="sky" dock>
        <Badge label="Browse only" background={colors.canvas.sun} />
        <Title>Hi, {profile.display_name}.</Title>
        <Subtitle>
          Your Little Rituals account is ready. Pair with a partner whenever you want.
        </Subtitle>

        <InlineError message={error} />

        <Card>
          <Text style={styles.cardTitle}>You&apos;re not paired yet</Text>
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
          <Text style={styles.cardTitle}>Consent &amp; no-list</Text>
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
      </Screen>
    );
  }

  const partner = memberProfiles.find((member) => member.id !== profile.id);
  const partnerName = partner?.display_name ?? 'your partner';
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
  const ownTask = latestTaskFor(tasks, profile.id);
  const partnerTask = partner ? latestTaskFor(tasks, partner.id) : undefined;

  let activeTask: TaskRow | undefined;
  let otherTask: TaskRow | undefined;
  if (activeSide === 'me') {
    if (ownTask) {
      activeTask = ownTask;
      otherTask = partnerTask;
    } else {
      activeTask = partnerTask;
    }
  } else if (partnerTask) {
    activeTask = partnerTask;
    otherTask = ownTask;
  } else {
    activeTask = ownTask;
  }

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
      if (action === 'youPick') {
        setYouPickOpen(false);
      }
      await refresh();
      await reloadBoard();
    } catch (caught) {
      setError(reportError(caught));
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
      setError(reportError(caught));
    } finally {
      setRatingAction(null);
    }
  };

  const streakLabel =
    couple.status === 'active' ? 'Safe' : couple.status === 'paused' ? 'Paused' : 'Inactive';
  const streakSecured = couple.status === 'active' && period?.outcome === 'completed';

  const renderHud = (canvasName: CanvasName) => (
    <View style={styles.hudRow}>
      <HudPill
        label={`★ ${couple.points_balance} pts`}
        background={canvasName === 'sun' ? colors.canvas.mint : colors.canvas.sun}
      />
      <HudPill
        label={streakSecured ? '✓ Streak secured' : `🔥 ${couple.streak_count} streak · ${streakLabel}`}
        background={streakSecured ? colors.canvas.mint : colors.surface}
      />
    </View>
  );

  if (couple.status === 'paused') {
    return (
      <Screen canvas="cream" dock>
        {renderHud('cream')}
        <InlineError message={error} />

        <Card style={styles.pausedCard}>
          <Badge label="Paused" background={colors.canvas.sky} />
          <Title style={styles.stateTitle}>On hold.</Title>
          <Text style={styles.cardBody}>
            Rituals and reminders are on hold. Your streak is protected while paused.
          </Text>
          {couple.paused_by ? (
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Paused by</Text>
              <Text style={styles.infoValue}>{pausedByMe ? 'You' : pausedByName}</Text>
            </View>
          ) : null}
          <Text style={styles.stateHint}>
            {pausedByMe
              ? 'You can resume the couple from Together whenever you are ready.'
              : `Only ${pausedByName} can resume. You can pick things back up together then.`}
          </Text>
          <Button
            label="Open Together"
            tone="secondary"
            onPress={() => router.push('/settings')}
          />
        </Card>
      </Screen>
    );
  }

  if (couple.status !== 'active') {
    return (
      <Screen canvas="cream" dock>
        {renderHud('cream')}
        <InlineError message={error} />
        <Card style={styles.pausedCard}>
          <Badge label="Inactive" background={colors.canvas.coral} />
          <Title style={styles.stateTitle}>This space is resting.</Title>
          <Text style={styles.cardBody}>This couple space is not active right now.</Text>
          <Button
            label="Open Together"
            tone="secondary"
            onPress={() => router.push('/settings')}
          />
        </Card>
      </Screen>
    );
  }

  const deadline = period ? formatDeadline(period.endsAt) : '';
  const activeIsMine = activeTask ? activeTask.assignee_id === profile.id : false;
  const activeIsPending = activeTask?.status === 'pending';
  const canvas: CanvasName = activeTask ? canvasForIntensity[activeTask.intensity] : 'sun';
  const canReroll = couple.plan === 'paid' && couple.points_balance >= 30;
  const canYouPick = couple.plan === 'paid' && couple.points_balance >= 40;
  const swapNote =
    activeTask?.status === 'pending' && couple.plan === 'paid'
      ? activeIsMine
        ? ' · One swap per card'
        : ' · One pick per card'
      : '';
  const activeDeadlineHint = deadline
    ? `Closes ${deadline}${swapNote}`
    : swapNote.replace(/^ · /, '');

  const assigningAction =
    activeTask && acting?.taskId === activeTask.id ? acting.action : null;
  const confirmingThis = assigningAction === 'confirm';
  const vetoingThis = assigningAction === 'veto';
  const rerollingThis = assigningAction === 'reroll';
  const activeRating = activeTask ? ratings[activeTask.id] : undefined;
  const ratingThis = activeTask && ratingAction?.taskId === activeTask.id;
  const activeStatusLabel =
    activeTask?.status === 'invalidated' && activeTask.invalidation_reason
      ? invalidationLabels[activeTask.invalidation_reason]
      : activeTask
        ? taskStatusLabels[activeTask.status]
        : '';
  const showResolvedCard = activeTask ? isResolved(activeTask.status) : false;

  const flipToOther = otherTask ? (
    <Pressable
      accessibilityRole="button"
      hitSlop={8}
      onPress={() => {
        setYouPickOpen(false);
        setActiveSide((current) => (current === 'me' ? 'partner' : 'me'));
      }}
      style={styles.flipButton}
    >
      <Text style={styles.flipText}>
        Flip to{' '}
        {otherTask.assignee_id === profile.id ? 'your dare' : `${partnerName}'s`} ↻
      </Text>
    </Pressable>
  ) : null;

  return (
    <Screen canvas={canvas} dock contentStyle={styles.screen}>
      {renderHud(canvas)}
      <InlineError message={error} />

      {period?.outcome && period.outcome !== 'completed' ? (
        <Banner message={outcomeMessages[period.outcome]} tone="warning" />
      ) : null}

      <View style={styles.centerArea}>
        {loadingBoard && tasks.length === 0 ? (
          <Card>
            <View style={styles.loadingRow}>
              <ActivityIndicator color={colors.ink} />
              <Text style={styles.loadingText}>Loading this period...</Text>
            </View>
          </Card>
        ) : null}

        {!error && !loadingBoard && tasks.length === 0 ? (
          <Card>
            <Text style={styles.cardBody}>No rituals are open right now. Check back soon.</Text>
          </Card>
        ) : null}

        {activeTask ? (
          <View style={styles.stack}>
            {otherTask && !showResolvedCard ? (
              <Card
                small
                style={styles.underCard}
                contentStyle={styles.underCardContent}
                tone={canvasForIntensity[otherTask.intensity]}
              >
                <View style={styles.underCardRow}>
                  <Text style={styles.underCardLabel}>
                    {otherTask.assignee_id === profile.id ? 'Your dare' : `For ${partnerName}`}
                  </Text>
                  <Text style={styles.underCardLabel}>
                    {intensityLabel(otherTask.intensity)}
                  </Text>
                </View>
              </Card>
            ) : null}

            {showResolvedCard ? (
              <Card
                style={styles.activeCard}
                contentStyle={styles.activeCardContent}
              >
                <View style={styles.cardHeader}>
                  <Badge
                    label={activeIsMine ? 'Your dare' : `For ${partnerName}`}
                    background={activeIsMine ? colors.canvas.sun : colors.canvas.sky}
                  />
                  <Badge
                    label={
                      activeTask.status === 'confirmed'
                        ? '✓ Confirmed'
                        : activeStatusLabel
                    }
                    background={statusBadgeColors(activeTask.status).background}
                    color={statusBadgeColors(activeTask.status).color}
                  />
                </View>

                {activeTask.explicit || (activeTask.setting && activeTask.setting !== 'private') ? (
                  <View style={styles.contentBadgeRow}>
                    {activeTask.explicit ? (
                      <Badge label="Explicit" background={colors.canvas.lilac} />
                    ) : null}
                    {activeTask.setting && activeTask.setting !== 'private' ? (
                      <Badge
                        label={activeTask.setting === 'public-safe' ? 'Out & about' : 'Semi-private'}
                        background={colors.canvas.sky}
                      />
                    ) : null}
                  </View>
                ) : null}
                <Text style={styles.resolvedDareText}>{activeTask.text}</Text>

                {activeIsMine ? (
                  <View style={styles.ratingBox}>
                    <View style={styles.ratingHeader}>
                      <Text style={styles.ratingLabel}>How did it feel?</Text>
                      <Text style={styles.ratingPrivate}>Private to you</Text>
                    </View>
                    <View style={styles.ratingRow}>
                      {ratingOptions.map((option) => {
                        const selected = activeRating === option.value;
                        return (
                          <Pressable
                            key={option.value}
                            accessibilityRole="radio"
                            accessibilityState={{
                              selected,
                              disabled: ratingAction !== null,
                            }}
                            disabled={ratingAction !== null}
                            onPress={() => void handleRateTask(activeTask.id, option.value)}
                            style={[
                              styles.ratingChip,
                              selected && styles.ratingChipSelected,
                              ratingAction !== null && !selected && styles.ratingChipMuted,
                            ]}
                          >
                            <Text style={styles.ratingChipText}>{option.label}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    <Text style={styles.ratingHint}>
                      {ratingThis
                        ? 'Saving your rating...'
                        : 'Ratings never change points or streaks.'}
                    </Text>
                    {activeRating === 'notForMe' ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => router.push('/settings')}
                        style={styles.ratingShortcut}
                      >
                        <Text style={styles.ratingShortcutText}>
                          Want to see less like this? Add a no-list entry in Together.
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}

                {otherTask ? <View style={styles.resolvedFooter}>{flipToOther}</View> : null}
              </Card>
            ) : (
              <Card
                style={[styles.activeCard, otherTask ? styles.activeCardStacked : null]}
                tilt={1}
                contentStyle={styles.activeCardContent}
              >
                <View style={styles.cardHeader}>
                  <Badge
                    label={activeIsMine ? 'Your dare' : `For ${partnerName}`}
                    background={activeIsMine ? colors.canvas.sun : colors.canvas.sky}
                  />
                  <Badge
                    label={intensityLabel(activeTask.intensity)}
                    background={intensityBadgeColors(activeTask.intensity).background}
                    color={intensityBadgeColors(activeTask.intensity).color}
                  />
                </View>

                <View style={styles.dareRow}>
                  <View
                    style={[
                      styles.artTile,
                      { backgroundColor: intensityBackground(activeTask.intensity) },
                    ]}
                  >
                    <Text style={styles.artEmoji}>{emojiForIntensity[activeTask.intensity]}</Text>
                  </View>
                  <Text style={styles.dareText}>{activeTask.text}</Text>
                </View>

                {activeTask.explicit || (activeTask.setting && activeTask.setting !== 'private') ? (
                  <View style={styles.contentBadgeRow}>
                    {activeTask.explicit ? (
                      <Badge label="Explicit" background={colors.canvas.lilac} />
                    ) : null}
                    {activeTask.setting && activeTask.setting !== 'private' ? (
                      <Badge
                        label={activeTask.setting === 'public-safe' ? 'Out & about' : 'Semi-private'}
                        background={colors.canvas.sky}
                      />
                    ) : null}
                  </View>
                ) : null}

                <View style={styles.cardFooter}>
                  <Text
                    style={[
                      styles.footerStatus,
                      {
                        color: activeIsPending
                          ? colors.rose
                          : statusColor(activeTask.status),
                      },
                    ]}
                  >
                    {activeIsPending
                      ? activeIsMine
                        ? `● Waiting for ${partnerName}`
                        : `● Did ${partnerName} complete it?`
                      : `● ${activeStatusLabel}`}
                  </Text>
                  <View style={styles.footerActions}>
                    {!activeIsMine && couple.plan === 'paid' && activeIsPending ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{
                          disabled: !canYouPick || acting !== null,
                          expanded: youPickOpen,
                        }}
                        disabled={!canYouPick || acting !== null}
                        hitSlop={8}
                        onPress={() => setYouPickOpen((open) => !open)}
                        style={styles.flipButton}
                      >
                        <Text
                          style={[
                            styles.flipText,
                            (!canYouPick || acting !== null) && styles.mutedText,
                          ]}
                        >
                          {youPickOpen
                            ? 'Close tier picker'
                            : canYouPick
                              ? 'Pick tier · 40★'
                              : `Need ${40 - couple.points_balance} more pts`}
                        </Text>
                      </Pressable>
                    ) : null}
                    {flipToOther}
                  </View>
                </View>
              </Card>
            )}
          </View>
        ) : null}
      </View>

      {activeTask && activeIsPending ? (
        <View style={styles.bottomArea}>
          <Text style={styles.headline}>
            {activeIsMine
              ? 'Two people.\nOne daily dare.'
              : `Your call.\nConfirm ${partnerName}'s card.`}
          </Text>
          {activeDeadlineHint ? <Text style={styles.deadlineHint}>{activeDeadlineHint}</Text> : null}

          <View style={styles.actionRow}>
            {activeIsMine ? (
              couple.plan === 'paid' ? (
                <Button
                  label={canReroll ? 'Swap Card · 30★' : `Need ${30 - couple.points_balance} more pts`}
                  onPress={() => void handleTaskAction(activeTask.id, 'reroll')}
                  loading={rerollingThis}
                  disabled={!canReroll || acting !== null}
                  style={styles.actionPrimary}
                />
              ) : null
            ) : (
              <Button
                label={`Confirm ${partnerName} Did It ✓`}
                onPress={() => void handleTaskAction(activeTask.id, 'confirm')}
                loading={confirmingThis}
                disabled={acting !== null}
                style={styles.actionPrimary}
              />
            )}
            <Button
              label="Veto"
              tone="secondary"
              onPress={() => void handleTaskAction(activeTask.id, 'veto')}
              loading={vetoingThis}
              disabled={acting !== null}
              style={
                activeIsMine && couple.plan !== 'paid'
                  ? styles.actionFull
                  : styles.actionSecondary
              }
            />
          </View>

          {activeIsMine && couple.plan !== 'paid' ? (
            <Text style={styles.planHint}>
              {partnerName} confirms this one. Swap is available on the paid plan.
            </Text>
          ) : null}

          {!activeIsMine && couple.plan === 'paid' && youPickOpen && canYouPick ? (
            <Card small tone="cream" style={styles.youPickPanel}>
              <Text style={styles.youPickTitle}>Replace {partnerName}&apos;s dare</Text>
              <Text style={styles.youPickHint}>
                Pick a tier within your shared ceiling. It still needs confirmation and can be
                vetoed.
              </Text>
              <View style={styles.youPickRow}>
                {youPickOptions.map((tier) => {
                  const pickingThis =
                    acting?.taskId === activeTask.id &&
                    acting.action === 'youPick' &&
                    acting.intensity === tier;
                  return (
                    <Chip
                      key={tier}
                      background={intensityBackground(tier)}
                      color={colors.ink}
                      disabled={acting !== null}
                      label={
                        pickingThis ? `Replacing ${intensityLabel(tier)}…` : intensityLabel(tier)
                      }
                      onPress={() => void handleTaskAction(activeTask.id, 'youPick', tier)}
                      selected={pickingThis}
                    />
                  );
                })}
              </View>
            </Card>
          ) : null}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    justifyContent: 'flex-start',
  },
  hudRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  centerArea: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: spacing.sm,
  },
  bottomArea: {
    paddingTop: spacing.sm,
  },
  footerActions: {
    alignItems: 'flex-end',
    gap: 2,
    justifyContent: 'center',
  },
  cardTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 22,
    marginBottom: spacing.xs,
  },
  cardBody: {
    color: colors.inkMuted,
    fontFamily: fonts.bodySemi,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: spacing.md,
  },
  loadingCard: {
    marginTop: spacing.lg,
  },
  loadingRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  loadingText: {
    color: colors.ink,
    fontFamily: fonts.bodyBold,
    fontSize: 13,
  },
  stack: {
    marginBottom: 0,
    marginTop: 10,
  },
  underCard: {
    marginBottom: 0,
    marginHorizontal: 10,
    transform: [{ translateY: 10 }, { rotate: '-3deg' }],
    zIndex: 1,
  },
  underCardContent: {
    minHeight: 58,
    paddingBottom: 26,
    paddingHorizontal: 18,
    paddingTop: 14,
  },
  underCardRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  underCardLabel: {
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    fontSize: 11,
    textTransform: 'uppercase',
  },
  activeCard: {
    marginBottom: 0,
    zIndex: 2,
  },
  activeCardStacked: {
    marginTop: -18,
  },
  activeCardContent: {
    padding: 20,
  },
  cardHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  contentBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  dareRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 14,
  },
  artTile: {
    alignItems: 'center',
    borderColor: colors.ink,
    borderRadius: 18,
    borderWidth: 2,
    flexShrink: 0,
    height: 96,
    justifyContent: 'center',
    width: 80,
  },
  artEmoji: {
    fontSize: 34,
  },
  dareText: {
    color: colors.ink,
    flex: 1,
    fontFamily: fonts.display,
    fontSize: 21,
    letterSpacing: -0.4,
    lineHeight: 25,
  },
  resolvedDareText: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 23,
    letterSpacing: -0.4,
    lineHeight: 27,
  },
  resolvedFooter: {
    alignItems: 'flex-end',
    marginTop: spacing.md,
  },
  cardFooter: {
    alignItems: 'center',
    borderColor: 'rgba(26, 22, 21, 0.18)',
    borderStyle: 'dashed',
    borderTopWidth: 2,
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
    marginTop: spacing.md,
    paddingTop: 12,
  },
  footerStatus: {
    flex: 1,
    fontFamily: fonts.bodyExtra,
    fontSize: 12,
  },
  flipButton: {
    justifyContent: 'center',
    minHeight: 32,
  },
  flipText: {
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    fontSize: 12,
    textDecorationLine: 'underline',
  },
  ratingBox: {
    backgroundColor: colors.cream,
    borderColor: colors.ink,
    borderRadius: 18,
    borderWidth: 2,
    marginTop: 16,
    padding: 14,
  },
  ratingHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  ratingLabel: {
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    fontSize: 12,
  },
  ratingPrivate: {
    color: colors.inkMuted,
    fontFamily: fonts.bodyBold,
    fontSize: 11,
  },
  ratingRow: {
    flexDirection: 'row',
    gap: 6,
  },
  ratingChip: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.ink,
    borderRadius: 999,
    borderWidth: 2,
    flex: 1,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 4,
    paddingVertical: 8,
  },
  ratingChipSelected: {
    backgroundColor: colors.canvas.coral,
  },
  ratingChipMuted: {
    opacity: 0.55,
  },
  ratingChipText: {
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    fontSize: 11.5,
  },
  ratingHint: {
    color: colors.inkMuted,
    fontFamily: fonts.bodyBold,
    fontSize: 11,
    lineHeight: 16,
    marginTop: spacing.sm,
  },
  ratingShortcut: {
    marginTop: spacing.sm,
    minHeight: 28,
  },
  ratingShortcutText: {
    color: colors.rose,
    fontFamily: fonts.bodyExtra,
    fontSize: 11.5,
    lineHeight: 16,
    textDecorationLine: 'underline',
  },
  headline: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 30,
    letterSpacing: -0.6,
    lineHeight: 31,
    marginBottom: spacing.xs,
  },
  deadlineHint: {
    color: colors.ink,
    fontFamily: fonts.bodySemi,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: spacing.md,
    opacity: 0.88,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: spacing.sm,
  },
  actionPrimary: {
    flex: 1,
  },
  actionSecondary: {
    minWidth: 92,
  },
  actionFull: {
    flex: 1,
  },
  planHint: {
    color: colors.ink,
    fontFamily: fonts.bodySemi,
    fontSize: 12,
    lineHeight: 17,
    marginTop: spacing.xs,
    opacity: 0.8,
  },
  youPickToggle: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xs,
    minHeight: 44,
  },
  youPickToggleText: {
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    fontSize: 13,
    textDecorationLine: 'underline',
  },
  mutedText: {
    opacity: 0.55,
  },
  youPickPanel: {
    marginTop: spacing.xs,
  },
  youPickTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 18,
    marginBottom: spacing.xs,
  },
  youPickHint: {
    color: colors.inkMuted,
    fontFamily: fonts.bodySemi,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: spacing.sm,
  },
  youPickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  pausedCard: {
    marginTop: spacing.lg,
  },
  stateTitle: {
    fontSize: 28,
    lineHeight: 30,
    marginTop: spacing.sm,
  },
  infoRow: {
    alignItems: 'center',
    borderBottomColor: 'rgba(26, 22, 21, 0.16)',
    borderBottomWidth: 1,
    borderTopColor: 'rgba(26, 22, 21, 0.16)',
    borderTopWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
    paddingVertical: spacing.sm,
  },
  infoLabel: {
    color: colors.inkMuted,
    fontFamily: fonts.bodySemi,
    fontSize: 13,
  },
  infoValue: {
    color: colors.ink,
    fontFamily: fonts.bodyBold,
    fontSize: 13,
  },
  stateHint: {
    color: colors.inkMuted,
    fontFamily: fonts.bodySemi,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: spacing.md,
  },
});
