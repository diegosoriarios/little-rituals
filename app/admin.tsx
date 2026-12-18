import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  Badge,
  Banner,
  Button,
  Card,
  Chip,
  Field,
  InlineError,
  LoadingScreen,
  Screen,
  SegmentedControl,
  Subtitle,
  Title,
  intensityBackground,
  intensityLabel,
} from '../src/components/ui';
import { reportError } from '../src/lib/errors';
import { useApp } from '../src/providers/AppProvider';
import {
  adminAdjustPoints,
  adminAssignTask,
  adminClearErrors,
  adminFetchLibraryTasks,
  adminGetCouple,
  adminListCouples,
  adminListErrors,
  adminSetStreak,
  type AdminCoupleDetail,
  type AdminCoupleSummary,
  type AdminErrorLog,
  type AdminLibraryTask,
} from '../src/services/admin';
import { colors, fonts, radii, spacing } from '../src/theme';
import { intensityLevels } from '../src/types/domain';
import type { IntensityTier } from '../src/types/domain';

type AdminSection = 'couples' | 'errors';
type TierFilter = 'all' | IntensityTier;

const sectionOptions = [
  { value: 'couples' as const, label: 'Couples' },
  { value: 'errors' as const, label: 'Error logs' },
];

const tierOptions: { value: TierFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'funny', label: 'Funny' },
  { value: 'cute', label: 'Cute' },
  { value: 'sexy', label: 'Sexy' },
  { value: 'verySexy', label: 'Very Sexy' },
];

function formatDateTime(value: string | null | undefined): string {
  if (!value) {
    return '—';
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function memberLabel(member: { displayName: string; email: string | null }): string {
  return member.email ? `${member.displayName} · ${member.email}` : member.displayName;
}

export default function AdminScreen() {
  const router = useRouter();
  const { initializing, isAdmin } = useApp();
  const [section, setSection] = useState<AdminSection>('couples');

  const [couples, setCouples] = useState<AdminCoupleSummary[]>([]);
  const [loadingCouples, setLoadingCouples] = useState(false);
  const [selectedCoupleId, setSelectedCoupleId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminCoupleDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [library, setLibrary] = useState<AdminLibraryTask[]>([]);
  const [pickerAssigneeId, setPickerAssigneeId] = useState<string | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerTier, setPickerTier] = useState<TierFilter>('all');

  const [pointsDelta, setPointsDelta] = useState('10');
  const [streakDraft, setStreakDraft] = useState('');
  const [scoreNote, setScoreNote] = useState('');

  const [errors, setErrors] = useState<AdminErrorLog[]>([]);
  const [loadingErrors, setLoadingErrors] = useState(false);
  const [errorSearch, setErrorSearch] = useState('');
  const [expandedErrorId, setExpandedErrorId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadCouples = useCallback(async () => {
    setLoadingCouples(true);

    try {
      const next = await adminListCouples();
      setCouples(next);
    } catch (caught) {
      setError(reportError(caught));
    } finally {
      setLoadingCouples(false);
    }
  }, []);

  const loadDetail = useCallback(async (coupleId: string) => {
    setLoadingDetail(true);

    try {
      const next = await adminGetCouple(coupleId);
      setDetail(next);
      setStreakDraft(String(next.streakCount));
    } catch (caught) {
      setError(reportError(caught));
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const loadErrors = useCallback(async () => {
    setLoadingErrors(true);

    try {
      const next = await adminListErrors(200);
      setErrors(next);
    } catch (caught) {
      setError(reportError(caught));
    } finally {
      setLoadingErrors(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) {
      void loadCouples();
    }
  }, [isAdmin, loadCouples]);

  useEffect(() => {
    if (isAdmin && section === 'errors') {
      void loadErrors();
    }
  }, [isAdmin, section, loadErrors]);

  const filteredLibrary = useMemo(() => {
    const query = pickerSearch.trim().toLowerCase();

    return library.filter((task) => {
      if (pickerTier !== 'all' && task.intensity !== pickerTier) {
        return false;
      }

      if (!query) {
        return true;
      }

      return (
        task.text.toLowerCase().includes(query) ||
        task.primary_act_tag.includes(query) ||
        task.act_tags.some((tag) => tag.includes(query))
      );
    });
  }, [library, pickerTier, pickerSearch]);

  const filteredErrors = useMemo(() => {
    const query = errorSearch.trim().toLowerCase();

    if (!query) {
      return errors;
    }

    return errors.filter((entry) => {
      const haystack = [
        entry.message,
        entry.route ?? '',
        entry.platform ?? '',
        entry.email ?? '',
        entry.display_name ?? '',
        entry.stack ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [errorSearch, errors]);

  const openCouple = async (coupleId: string) => {
    setError(null);
    setNotice(null);
    setSelectedCoupleId(coupleId);
    setDetail(null);
    setPickerAssigneeId(null);
    await loadDetail(coupleId);
  };

  const reloadCurrentCouple = async () => {
    if (!selectedCoupleId) {
      return;
    }

    await Promise.all([loadDetail(selectedCoupleId), loadCouples()]);
  };

  const openIdeaPicker = async (assigneeId: string) => {
    setError(null);
    setNotice(null);
    setPickerAssigneeId(assigneeId);
    setPickerSearch('');
    setPickerTier('all');

    if (library.length === 0) {
      try {
        const tasks = await adminFetchLibraryTasks();
        setLibrary(tasks);
      } catch (caught) {
        setError(reportError(caught));
      }
    }
  };

  const handleAssign = async (libraryTask: AdminLibraryTask) => {
    if (!detail || !pickerAssigneeId || busy) {
      return;
    }

    setError(null);
    setNotice(null);
    setBusy('assign');

    try {
      await adminAssignTask(detail.id, pickerAssigneeId, libraryTask.id);
      setPickerAssigneeId(null);
      setNotice('Idea assigned to the selected partner.');
      await reloadCurrentCouple();
    } catch (caught) {
      setError(reportError(caught));
    } finally {
      setBusy(null);
    }
  };

  const handleAdjustPoints = async () => {
    if (!detail || busy) {
      return;
    }

    setError(null);
    setNotice(null);

    const trimmed = pointsDelta.trim();

    if (!/^-?\d+$/.test(trimmed)) {
      setError('Enter a whole number, for example 10 or -5.');
      return;
    }

    const delta = Number(trimmed);

    if (!Number.isSafeInteger(delta) || delta === 0) {
      setError('Enter a non-zero points change.');
      return;
    }

    setBusy('points');

    try {
      const result = await adminAdjustPoints(detail.id, delta, scoreNote.trim() || null);
      setNotice(`Points updated. New balance: ${result.pointsBalance}.`);
      setScoreNote('');
      await reloadCurrentCouple();
    } catch (caught) {
      setError(reportError(caught));
    } finally {
      setBusy(null);
    }
  };

  const handleSetStreak = async () => {
    if (!detail || busy) {
      return;
    }

    setError(null);
    setNotice(null);

    const trimmed = streakDraft.trim();

    if (!/^\d+$/.test(trimmed)) {
      setError('Enter a whole-number streak (0 or more).');
      return;
    }

    const streak = Number(trimmed);

    if (!Number.isSafeInteger(streak) || streak < 0 || streak > 100000) {
      setError('Enter a streak between 0 and 100000.');
      return;
    }

    setBusy('streak');

    try {
      const result = await adminSetStreak(detail.id, streak, scoreNote.trim() || null);
      setNotice(`Streak set to ${result.streakCount}.`);
      setScoreNote('');
      await reloadCurrentCouple();
    } catch (caught) {
      setError(reportError(caught));
    } finally {
      setBusy(null);
    }
  };

  const handleClearErrors = async () => {
    if (busy) {
      return;
    }

    setError(null);
    setNotice(null);
    setBusy('clear-errors');

    try {
      const deleted = await adminClearErrors(null);
      setConfirmClear(false);
      setNotice(`Cleared ${deleted} error log entr${deleted === 1 ? 'y' : 'ies'}.`);
      await loadErrors();
    } catch (caught) {
      setError(reportError(caught));
    } finally {
      setBusy(null);
    }
  };

  if (initializing) {
    return <LoadingScreen label="Opening admin" />;
  }

  if (!isAdmin) {
    return (
      <Screen canvas="cream">
        <Badge label="Admin" background={colors.canvas.sun} />
        <Title>Admins only.</Title>
        <Subtitle>This area is only available to the app owner account.</Subtitle>
        <Button label="Back to Together" onPress={() => router.replace('/settings')} />
      </Screen>
    );
  }

  return (
    <Screen canvas="cream" contentStyle={styles.screen}>
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <Badge label="Admin" background={colors.canvas.sun} />
          <Title style={styles.title}>Control room.</Title>
          <Subtitle style={styles.subtitle}>
            Manage couples, assign ideas, adjust scores, and review error logs.
          </Subtitle>
        </View>
        <Button
          label="← Together"
          onPress={() => router.replace('/settings')}
          small
          tone="secondary"
        />
      </View>

      <SegmentedControl options={sectionOptions} value={section} onChange={setSection} />

      <InlineError message={error} />
      <Banner message={notice} tone="success" />

      {section === 'couples' && !selectedCoupleId ? (
        <View style={styles.stack}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Couples ({couples.length})</Text>
            <Button
              label="Refresh"
              onPress={() => void loadCouples()}
              loading={loadingCouples}
              small
              tone="secondary"
            />
          </View>

          {couples.length === 0 && !loadingCouples ? (
            <Card>
              <Text style={styles.mutedText}>No couples found yet.</Text>
            </Card>
          ) : null}

          {couples.map((couple) => (
            <Pressable
              key={couple.id}
              accessibilityRole="button"
              onPress={() => void openCouple(couple.id)}
            >
              <Card>
                <View style={styles.rowBetween}>
                  <Badge
                    label={couple.status}
                    background={
                      couple.status === 'active'
                        ? colors.canvas.mint
                        : couple.status === 'paused'
                          ? colors.canvas.sky
                          : colors.canvas.coral
                    }
                  />
                  <Text style={styles.metaText}>{couple.cadence} · {couple.plan}</Text>
                </View>
                <Text style={styles.cardTitle}>
                  {couple.members.map((member) => member.displayName).join(' & ') || 'No members'}
                </Text>
                <Text style={styles.mutedText}>
                  {couple.members
                    .map((member) => member.email ?? member.userId.slice(0, 8))
                    .join(' · ')}
                </Text>
                <View style={styles.statRow}>
                  <Text style={styles.statText}>★ {couple.points_balance} pts</Text>
                  <Text style={styles.statText}>🔥 {couple.streak_count} streak</Text>
                  <Text style={styles.statText}>{couple.time_zone}</Text>
                </View>
                <Text style={styles.linkText}>Open couple →</Text>
              </Card>
            </Pressable>
          ))}
        </View>
      ) : null}

      {section === 'couples' && selectedCoupleId ? (
        <View style={styles.stack}>
          <View style={styles.sectionHeader}>
            <Button
              label="← All couples"
              onPress={() => {
                setSelectedCoupleId(null);
                setDetail(null);
                setPickerAssigneeId(null);
              }}
              small
              tone="secondary"
            />
            <Button
              label="Refresh"
              onPress={() => void reloadCurrentCouple()}
              loading={loadingDetail}
              small
              tone="secondary"
            />
          </View>

          {loadingDetail && !detail ? (
            <Card>
              <Text style={styles.mutedText}>Loading couple…</Text>
            </Card>
          ) : null}

          {detail ? (
            <>
              <Card>
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>
                    {detail.members.map((member) => member.displayName).join(' & ') || 'Couple'}
                  </Text>
                  <Badge
                    label={detail.status}
                    background={
                      detail.status === 'active'
                        ? colors.canvas.mint
                        : detail.status === 'paused'
                          ? colors.canvas.sky
                          : colors.canvas.coral
                    }
                  />
                </View>
                {detail.members.map((member) => (
                  <Text key={member.userId} style={styles.mutedText}>
                    {memberLabel(member)} · {member.isActive ? 'active' : 'inactive'}
                  </Text>
                ))}
                <View style={styles.statRow}>
                  <Text style={styles.statText}>★ {detail.pointsBalance} pts</Text>
                  <Text style={styles.statText}>🔥 {detail.streakCount} streak</Text>
                  <Text style={styles.statText}>{detail.plan}</Text>
                </View>
                <Text style={styles.metaText}>
                  Period {detail.period.periodKey} · ends {formatDateTime(detail.period.endsAt)}
                  {detail.period.outcome ? ` · outcome: ${detail.period.outcome}` : ''}
                </Text>
              </Card>

              <Text style={styles.sectionTitle}>Current period ideas</Text>
              {detail.members
                .filter((member) => member.isActive)
                .map((member) => {
                  const memberTasks = detail.tasks.filter(
                    (task) => task.assigneeId === member.userId,
                  );
                  const pending = memberTasks.filter((task) => task.status === 'pending');
                  const isPicking = pickerAssigneeId === member.userId;

                  return (
                    <Card key={member.userId}>
                      <View style={styles.rowBetween}>
                        <Text style={styles.cardTitle}>{member.displayName}</Text>
                        <Button
                          label={isPicking ? 'Close picker' : 'Pick idea'}
                          onPress={() =>
                            isPicking
                              ? setPickerAssigneeId(null)
                              : void openIdeaPicker(member.userId)
                          }
                          small
                          tone="secondary"
                        />
                      </View>

                      {memberTasks.length === 0 ? (
                        <Text style={styles.mutedText}>No ideas this period yet.</Text>
                      ) : (
                        memberTasks.map((task) => (
                          <View key={task.id} style={styles.taskRow}>
                            <Badge
                              label={intensityLabel(task.intensity)}
                              background={intensityBackground(task.intensity)}
                              color={colors.ink}
                            />
                            <Text style={styles.taskText}>{task.text}</Text>
                            <Text style={styles.metaText}>
                              {task.status} · {task.primaryActTag}
                              {task.adminOverride ? ' · admin override' : ''}
                            </Text>
                          </View>
                        ))
                      )}

                      {isPicking ? (
                        <View style={styles.picker}>
                          <Banner
                            message="Admin override: assigning here bypasses intensity ceilings and no-list limits."
                            tone="warning"
                          />
                          <Field
                            label="Search ideas"
                            placeholder="Search text or tag"
                            value={pickerSearch}
                            onChangeText={setPickerSearch}
                          />
                          <View style={styles.chipWrap}>
                            {tierOptions.map((option) => (
                              <Chip
                                key={option.value}
                                label={option.label}
                                selected={pickerTier === option.value}
                                onPress={() => setPickerTier(option.value)}
                                background={
                                  pickerTier === option.value ? colors.ink : colors.surface
                                }
                                color={
                                  pickerTier === option.value ? colors.onDark : colors.ink
                                }
                              />
                            ))}
                          </View>
                          <Text style={styles.metaText}>
                            {filteredLibrary.length} idea
                            {filteredLibrary.length === 1 ? '' : 's'} available
                          </Text>
                          {filteredLibrary.map((task) => (
                            <View key={task.id} style={styles.pickerRow}>
                              <View style={styles.pickerInfo}>
                                <Badge
                                  label={intensityLabel(task.intensity)}
                                  background={intensityBackground(task.intensity)}
                                />
                                <Text style={styles.taskText}>{task.text}</Text>
                                <Text style={styles.metaText}>{task.act_tags.join(', ')}</Text>
                              </View>
                              <Button
                                label="Assign"
                                onPress={() => void handleAssign(task)}
                                loading={busy === 'assign'}
                                disabled={busy !== null}
                                small
                              />
                            </View>
                          ))}
                        </View>
                      ) : null}
                    </Card>
                  );
                })}

              <Card>
                <Text style={styles.cardTitle}>Scores</Text>
                <Field
                  label="Points change (+/−)"
                  placeholder="10"
                  keyboardType="numbers-and-punctuation"
                  value={pointsDelta}
                  onChangeText={setPointsDelta}
                />
                <Field
                  label="Set streak"
                  placeholder={String(detail.streakCount)}
                  keyboardType="number-pad"
                  value={streakDraft}
                  onChangeText={setStreakDraft}
                />
                <Field
                  label="Note (optional, stored in audit log)"
                  placeholder="Reason for this change"
                  value={scoreNote}
                  onChangeText={setScoreNote}
                />
                <View style={styles.buttonRow}>
                  <Button
                    label="Adjust points"
                    onPress={() => void handleAdjustPoints()}
                    loading={busy === 'points'}
                    disabled={busy !== null}
                    tone="sun"
                    style={styles.flexButton}
                  />
                  <Button
                    label="Set streak"
                    onPress={() => void handleSetStreak()}
                    loading={busy === 'streak'}
                    disabled={busy !== null}
                    tone="sky"
                    style={styles.flexButton}
                  />
                </View>
              </Card>

              <Card>
                <Text style={styles.cardTitle}>Recent ledger</Text>
                {detail.ledger.length === 0 ? (
                  <Text style={styles.mutedText}>No ledger entries yet.</Text>
                ) : (
                  detail.ledger.map((entry) => (
                    <Text key={entry.id} style={styles.listLine}>
                      {entry.delta > 0 ? '+' : ''}
                      {entry.delta} · {entry.reason} · {formatDateTime(entry.createdAt)}
                    </Text>
                  ))
                )}
              </Card>

              <Card>
                <Text style={styles.cardTitle}>Admin audit</Text>
                {detail.auditLog.length === 0 ? (
                  <Text style={styles.mutedText}>No admin actions for this couple yet.</Text>
                ) : (
                  detail.auditLog.map((entry) => (
                    <View key={entry.id} style={styles.auditRow}>
                      <Text style={styles.listLine}>
                        {entry.action} · {formatDateTime(entry.createdAt)}
                      </Text>
                      <Text style={styles.metaText}>{JSON.stringify(entry.payload)}</Text>
                    </View>
                  ))
                )}
              </Card>
            </>
          ) : null}
        </View>
      ) : null}

      {section === 'errors' ? (
        <View style={styles.stack}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>
              Error logs ({filteredErrors.length}/{errors.length})
            </Text>
            <View style={styles.buttonRowTight}>
              <Button
                label="Refresh"
                onPress={() => void loadErrors()}
                loading={loadingErrors}
                small
                tone="secondary"
              />
              <Button
                label="Clear all"
                onPress={() => setConfirmClear(true)}
                disabled={errors.length === 0 || busy !== null}
                small
                tone="coral"
              />
            </View>
          </View>

          {confirmClear ? (
            <Card>
              <Text style={styles.cardTitle}>Clear all error logs?</Text>
              <Text style={styles.mutedText}>This permanently deletes the log entries.</Text>
              <View style={styles.buttonRow}>
                <Button
                  label="Cancel"
                  onPress={() => setConfirmClear(false)}
                  small
                  tone="secondary"
                  style={styles.flexButton}
                />
                <Button
                  label="Yes, clear all"
                  onPress={() => void handleClearErrors()}
                  loading={busy === 'clear-errors'}
                  small
                  tone="coral"
                  style={styles.flexButton}
                />
              </View>
            </Card>
          ) : null}

          <Field
            label="Search logs"
            placeholder="Message, route, user, platform"
            value={errorSearch}
            onChangeText={setErrorSearch}
          />

          {filteredErrors.length === 0 && !loadingErrors ? (
            <Card>
              <Text style={styles.mutedText}>
                {errors.length === 0 ? 'No errors logged.' : 'No logs match your search.'}
              </Text>
            </Card>
          ) : null}

          {filteredErrors.map((entry) => {
            const expanded = expandedErrorId === entry.id;

            return (
              <Pressable
                key={entry.id}
                accessibilityRole="button"
                onPress={() => setExpandedErrorId(expanded ? null : entry.id)}
              >
                <Card>
                  <View style={styles.rowBetween}>
                    <Text style={styles.metaText}>{formatDateTime(entry.created_at)}</Text>
                    <Badge label={entry.platform || 'unknown'} background={colors.cream} />
                  </View>
                  <Text style={styles.errorMessage}>{entry.message}</Text>
                  <Text style={styles.metaText}>
                    {entry.display_name ?? entry.email ?? 'Unknown user'}
                    {entry.route ? ` · ${entry.route}` : ''}
                    {entry.app_version ? ` · v${entry.app_version}` : ''}
                  </Text>
                  {expanded ? (
                    <View style={styles.errorDetails}>
                      {entry.stack ? (
                        <Text selectable style={styles.monoText}>
                          {entry.stack}
                        </Text>
                      ) : null}
                      <Text selectable style={styles.monoText}>
                        {JSON.stringify(entry.context, null, 2)}
                      </Text>
                    </View>
                  ) : (
                    <Text style={styles.linkText}>Tap for stack &amp; context</Text>
                  )}
                </Card>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <View style={styles.footerSpace} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    gap: spacing.md,
  },
  headerRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
  },
  headerText: {
    flex: 1,
    gap: spacing.xs,
  },
  title: {
    fontSize: 34,
  },
  subtitle: {
    marginBottom: 0,
  },
  stack: {
    gap: spacing.md,
  },
  sectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    justifyContent: 'space-between',
  },
  sectionTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 20,
  },
  rowBetween: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    justifyContent: 'space-between',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  buttonRowTight: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  flexButton: {
    flex: 1,
  },
  cardTitle: {
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    fontSize: 17,
    marginBottom: spacing.xs,
  },
  mutedText: {
    color: colors.inkMuted,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
  },
  metaText: {
    color: colors.inkMuted,
    fontFamily: fonts.bodySemi,
    fontSize: 12,
    lineHeight: 17,
  },
  listLine: {
    color: colors.ink,
    fontFamily: fonts.bodySemi,
    fontSize: 13,
    lineHeight: 20,
  },
  statRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  statText: {
    color: colors.ink,
    fontFamily: fonts.bodyBold,
    fontSize: 13,
  },
  linkText: {
    color: colors.rose,
    fontFamily: fonts.bodyBold,
    fontSize: 13,
    marginTop: spacing.sm,
  },
  taskRow: {
    borderTopColor: colors.cream,
    borderTopWidth: 1,
    gap: spacing.xs,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
  },
  taskText: {
    color: colors.ink,
    fontFamily: fonts.bodySemi,
    fontSize: 14,
    lineHeight: 20,
  },
  picker: {
    backgroundColor: colors.cream,
    borderRadius: radii.md,
    gap: spacing.sm,
    marginTop: spacing.md,
    padding: spacing.md,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  pickerRow: {
    alignItems: 'center',
    borderTopColor: colors.border,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: spacing.sm,
    paddingTop: spacing.sm,
  },
  pickerInfo: {
    flex: 1,
    gap: spacing.xs,
  },
  auditRow: {
    borderTopColor: colors.cream,
    borderTopWidth: 1,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
  },
  errorMessage: {
    color: colors.ink,
    fontFamily: fonts.bodyBold,
    fontSize: 15,
    lineHeight: 21,
    marginVertical: spacing.xs,
  },
  errorDetails: {
    backgroundColor: colors.cream,
    borderRadius: radii.sm,
    gap: spacing.xs,
    marginTop: spacing.sm,
    padding: spacing.sm,
  },
  monoText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 16,
  },
  footerSpace: {
    height: spacing.xl,
  },
});
