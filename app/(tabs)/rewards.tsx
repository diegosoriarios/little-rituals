import { Redirect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  Badge,
  Banner,
  Button,
  Card,
  Field,
  InlineError,
  ProgressBar,
  Screen,
  Subtitle,
  Title,
} from '../../src/components/ui';
import { errorMessage } from '../../src/lib/errors';
import { sanitizeDigits } from '../../src/lib/validation';
import { useApp } from '../../src/providers/AppProvider';
import {
  archiveReward,
  createReward,
  fetchRedemptions,
  fetchRewards,
  redeemReward,
  updateReward,
} from '../../src/services/rewards';
import { colors, fonts, spacing } from '../../src/theme';
import type { RedemptionRow, RewardRow } from '../../src/types/database';

function parseCost(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const cost = Number(trimmed);
  if (!Number.isSafeInteger(cost) || cost <= 0 || cost > 2147483647) {
    return null;
  }
  return cost;
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function RewardsScreen() {
  const router = useRouter();
  const { profile, couple, memberProfiles, refresh } = useApp();
  const [rewards, setRewards] = useState<RewardRow[]>([]);
  const [redemptions, setRedemptions] = useState<RedemptionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [acting, setActing] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newCost, setNewCost] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editCost, setEditCost] = useState('');
  const [archiveConfirmId, setArchiveConfirmId] = useState<string | null>(null);
  const coupleId = couple?.id ?? null;

  const loadRewards = useCallback(async () => {
    if (!coupleId) {
      setRewards([]);
      setRedemptions([]);
      return;
    }
    const [nextRewards, nextRedemptions] = await Promise.all([
      fetchRewards(coupleId),
      fetchRedemptions(coupleId),
    ]);
    setRewards(nextRewards);
    setRedemptions(nextRedemptions);
  }, [coupleId]);

  useEffect(() => {
    if (!coupleId) {
      setRewards([]);
      setRedemptions([]);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);
    loadRewards()
      .catch((caught) => {
        if (active) {
          setError(errorMessage(caught));
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [coupleId, loadRewards]);

  if (!profile) {
    return <Redirect href="/" />;
  }

  if (!couple) {
    return (
      <Screen canvas="sun" dock>
        <Badge label="Rewards" background={colors.canvas.sky} />
        <Title>Treat Vault</Title>
        <Subtitle>Shared rewards come with a partner.</Subtitle>

        <Card>
          <Badge label="Locked" background={colors.canvas.coral} />
          <Text style={styles.lockedTitle}>Pair to unlock treats.</Text>
          <Text style={styles.cardBody}>
            Pair with your partner to start earning shared points and redeeming rewards
            together. Your points balance and rewards will appear here once you are paired.
          </Text>
          <Button
            label="Pair with a partner"
            onPress={() => router.push('/onboarding/pair')}
          />
        </Card>
      </Screen>
    );
  }

  const partner = memberProfiles.find((member) => member.id !== profile.id);
  const activeRewards = rewards.filter((reward) => !reward.archived);
  const archivedRewards = rewards.filter((reward) => reward.archived);
  const readyRewards = activeRewards.filter((reward) => reward.cost <= couple.points_balance);
  const savingRewards = activeRewards.filter((reward) => reward.cost > couple.points_balance);
  const canMutate = couple.status === 'active' || couple.status === 'paused';

  const redeemerName = (userId: string) => {
    if (userId === profile.id) {
      return 'You';
    }
    return partner?.display_name ?? 'Your partner';
  };

  const handleCreate = async () => {
    const label = newLabel.trim();
    if (label.length === 0 || label.length > 120) {
      setError('Enter a reward label up to 120 characters.');
      return;
    }
    const cost = parseCost(newCost);
    if (cost === null) {
      setError('Enter a whole-number point cost above 0.');
      return;
    }

    setError(null);
    setActing('create');
    try {
      await createReward(label, cost);
      setNewLabel('');
      setNewCost('');
      setShowAddForm(false);
      await loadRewards();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setActing(null);
    }
  };

  const startEdit = (reward: RewardRow) => {
    setError(null);
    setArchiveConfirmId(null);
    setShowAddForm(false);
    setEditingId(reward.id);
    setEditLabel(reward.label);
    setEditCost(String(reward.cost));
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditLabel('');
    setEditCost('');
  };

  const handleUpdate = async (rewardId: string) => {
    const label = editLabel.trim();
    if (label.length === 0 || label.length > 120) {
      setError('Enter a reward label up to 120 characters.');
      return;
    }
    const cost = parseCost(editCost);
    if (cost === null) {
      setError('Enter a whole-number point cost above 0.');
      return;
    }

    setError(null);
    setActing(`edit:${rewardId}`);
    try {
      await updateReward(rewardId, label, cost);
      cancelEdit();
      await loadRewards();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setActing(null);
    }
  };

  const handleArchive = async (rewardId: string) => {
    setError(null);
    setActing(`archive:${rewardId}`);
    try {
      await archiveReward(rewardId);
      setArchiveConfirmId(null);
      if (editingId === rewardId) {
        cancelEdit();
      }
      await loadRewards();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setActing(null);
    }
  };

  const handleRedeem = async (rewardId: string) => {
    setError(null);
    setActing(`redeem:${rewardId}`);
    try {
      await redeemReward(rewardId);
      await Promise.all([refresh(), loadRewards()]);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setActing(null);
    }
  };

  const requestArchive = (reward: RewardRow) => {
    setError(null);
    setArchiveConfirmId(reward.id);
    if (editingId === reward.id) {
      cancelEdit();
    }
  };

  const renderArchiveConfirm = (reward: RewardRow) => (
    <View style={styles.confirmBox}>
      <Text style={styles.confirmText}>
        Archive this reward? Past redemptions stay in your history.
      </Text>
      <View style={styles.buttonRow}>
        <Button
          label="Keep reward"
          tone="secondary"
          onPress={() => setArchiveConfirmId(null)}
          disabled={acting !== null}
          style={styles.buttonCell}
        />
        <Button
          label="Archive"
          tone="coral"
          onPress={() => void handleArchive(reward.id)}
          loading={acting === `archive:${reward.id}`}
          disabled={acting !== null}
          style={styles.buttonCell}
        />
      </View>
    </View>
  );

  const renderEditCard = (reward: RewardRow) => (
    <Card key={reward.id}>
      <Text style={styles.editTitle}>Edit reward</Text>
      <Field
        label="Reward label"
        value={editLabel}
        onChangeText={(value) => setEditLabel(value.slice(0, 120))}
        maxLength={120}
      />
      <Field
        label="Point cost"
        value={editCost}
        onChangeText={(value) => setEditCost(sanitizeDigits(value, 10))}
        keyboardType="number-pad"
        inputMode="numeric"
        maxLength={10}
      />
      <Text style={styles.editHint}>
        Saving changes affects future redemptions only. Past redemptions keep their original
        name and cost.
      </Text>
      <View style={styles.buttonRow}>
        <Button
          label="Save changes"
          onPress={() => void handleUpdate(reward.id)}
          loading={acting === `edit:${reward.id}`}
          disabled={acting !== null}
          style={styles.buttonCell}
        />
        <Button
          label="Cancel"
          tone="secondary"
          onPress={cancelEdit}
          disabled={acting !== null}
          style={styles.buttonCell}
        />
      </View>
    </Card>
  );

  return (
    <Screen canvas="sun" dock contentStyle={styles.screen}>
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <Title style={styles.screenTitle}>Treat Vault</Title>
          <Text style={styles.balanceLine}>{couple.points_balance} ★ shared points</Text>
        </View>
        {canMutate ? (
          <Button
            small
            label={showAddForm ? 'Close' : '+ Add treat'}
            onPress={() => {
              setError(null);
              setShowAddForm((open) => !open);
            }}
            tone="coral"
            disabled={acting !== null}
          />
        ) : null}
      </View>

      <InlineError message={error} />

      {!canMutate ? (
        <Banner
          message="Rewards are read-only while this couple is not active."
          tone="warning"
        />
      ) : null}

      {canMutate && showAddForm ? (
        <Card>
          <Text style={styles.formTitle}>Add a treat</Text>
          <Field
            label="Reward label"
            value={newLabel}
            onChangeText={(value) => setNewLabel(value.slice(0, 120))}
            placeholder="Breakfast in bed"
            maxLength={120}
          />
          <Field
            label="Point cost"
            value={newCost}
            onChangeText={(value) => setNewCost(sanitizeDigits(value, 10))}
            placeholder="80"
            keyboardType="number-pad"
            inputMode="numeric"
            maxLength={10}
          />
          <Button
            label="Add reward"
            onPress={() => void handleCreate()}
            loading={acting === 'create'}
            disabled={acting !== null}
          />
        </Card>
      ) : null}

      <View style={styles.bodyArea}>
        {loading ? (
          <Card small tone="cream">
            <View style={styles.loadingRow}>
              <ActivityIndicator color={colors.ink} />
              <Text style={styles.loadingText}>Loading rewards…</Text>
            </View>
          </Card>
        ) : null}

        {!loading && activeRewards.length === 0 ? (
          <Card tone="cream">
            <Text style={styles.emptyText}>
              No rewards yet. Add something small or silly you would both enjoy.
            </Text>
          </Card>
        ) : null}

        {readyRewards.map((reward) => {
        if (canMutate && editingId === reward.id) {
          return renderEditCard(reward);
        }
        const isConfirmingArchive = archiveConfirmId === reward.id;
        return (
          <Card key={reward.id}>
            <View style={styles.rewardTop}>
              <Badge label="Ready" background={colors.canvas.mint} />
              <Text style={styles.rewardCost}>{reward.cost} ★</Text>
            </View>
            <Text style={styles.rewardTitle}>{reward.label}</Text>
            {canMutate ? (
              <>
                <View style={styles.rewardActions}>
                  <Button
                    label="Redeem"
                    onPress={() => void handleRedeem(reward.id)}
                    loading={acting === `redeem:${reward.id}`}
                    disabled={acting !== null}
                    style={styles.redeemButton}
                  />
                  <Button
                    label="Edit"
                    tone="secondary"
                    onPress={() => startEdit(reward)}
                    disabled={acting !== null}
                    style={styles.editButton}
                  />
                </View>
                {isConfirmingArchive ? (
                  renderArchiveConfirm(reward)
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ disabled: acting !== null }}
                    disabled={acting !== null}
                    onPress={() => requestArchive(reward)}
                    style={styles.archiveLink}
                  >
                    <Text style={styles.archiveLinkText}>Archive reward</Text>
                  </Pressable>
                )}
              </>
            ) : (
              <Text style={styles.readOnlyText}>Read-only right now.</Text>
            )}
          </Card>
        );
      })}

      {savingRewards.map((reward) => {
        if (canMutate && editingId === reward.id) {
          return renderEditCard(reward);
        }
        const shortfall = reward.cost - couple.points_balance;
        const isConfirmingArchive = archiveConfirmId === reward.id;
        return (
          <Card key={reward.id} small tone="cream">
            <View style={styles.rewardTop}>
              <Badge label="Saving" background={colors.canvas.sky} />
              <Text style={styles.savingCost}>
                {couple.points_balance} / {reward.cost} ★
              </Text>
            </View>
            <Text style={styles.savingTitle}>{reward.label}</Text>
            <ProgressBar max={reward.cost} value={couple.points_balance} />
            <View style={styles.savingMetaRow}>
              <Text style={styles.savingHint}>Need {shortfall} more points</Text>
              {canMutate ? (
                <View style={styles.savingActions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ disabled: acting !== null }}
                    disabled={acting !== null}
                    hitSlop={6}
                    onPress={() => startEdit(reward)}
                    style={styles.savingAction}
                  >
                    <Text style={styles.savingActionText}>Edit</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ disabled: acting !== null }}
                    disabled={acting !== null}
                    hitSlop={6}
                    onPress={() => requestArchive(reward)}
                    style={styles.savingAction}
                  >
                    <Text style={styles.savingActionText}>Archive</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
            {isConfirmingArchive ? renderArchiveConfirm(reward) : null}
          </Card>
        );
      })}

      {!loading ? (
        <>
          {redemptions.length === 0 ? (
            <Card small tone="cream">
              <Text style={styles.emptyText}>No redemptions yet.</Text>
            </Card>
          ) : (
            redemptions.map((redemption) => {
              const date = formatDate(redemption.created_at);
              const label = date
                ? `${redemption.reward_label} · ${date}`
                : redemption.reward_label;
              return (
                <Card
                  key={redemption.id}
                  small
                  style={styles.historyCard}
                  contentStyle={styles.historyRow}
                >
                  <Text
                    accessibilityLabel={`${redemption.reward_label}, redeemed by ${redeemerName(redemption.redeemed_by)}${date ? ` on ${date}` : ''}`}
                    numberOfLines={2}
                    style={[styles.historyLabel, styles.historyMain]}
                  >
                    {label}
                  </Text>
                  <Text style={styles.historyCost}>−{redemption.cost} ★</Text>
                </Card>
              );
            })
          )}

          {archivedRewards.length > 0 ? (
            <Card small tone="cream">
              {archivedRewards.map((reward, index) => (
                <View
                  key={reward.id}
                  style={[
                    styles.archivedRow,
                    index < archivedRewards.length - 1 && styles.archivedRowDivider,
                  ]}
                >
                  <Text
                    accessibilityLabel={`${reward.label}, archived, no longer redeemable`}
                    numberOfLines={2}
                    style={[styles.historyLabel, styles.historyMain]}
                  >
                    {reward.label} · Archived
                  </Text>
                  <Text style={styles.historyCost}>{reward.cost} ★</Text>
                </View>
              ))}
            </Card>
          ) : null}
        </>
      ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    justifyContent: 'flex-start',
  },
  bodyArea: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: spacing.sm,
  },
  headerRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  headerText: {
    flex: 1,
  },
  screenTitle: {
    fontSize: 30,
    lineHeight: 32,
    marginBottom: 2,
  },
  balanceLine: {
    color: colors.ink,
    fontFamily: fonts.bodyBold,
    fontSize: 13,
  },
  lockedTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 22,
    marginBottom: spacing.xs,
    marginTop: spacing.sm,
  },
  cardBody: {
    color: colors.inkMuted,
    fontFamily: fonts.bodySemi,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: spacing.md,
  },
  formTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 20,
    marginBottom: spacing.sm,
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
  emptyText: {
    color: colors.inkMuted,
    fontFamily: fonts.bodySemi,
    fontSize: 13,
    lineHeight: 19,
  },
  sectionTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 20,
    marginBottom: spacing.sm,
    marginTop: spacing.md,
  },
  rewardTop: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  rewardCost: {
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    fontSize: 16,
  },
  rewardTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 22,
    letterSpacing: -0.3,
    lineHeight: 26,
    marginBottom: spacing.md,
  },
  rewardActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  redeemButton: {
    flex: 1,
  },
  editButton: {
    minWidth: 84,
  },
  archiveLink: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.sm,
    minHeight: 44,
  },
  archiveLinkText: {
    color: colors.inkMuted,
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    textDecorationLine: 'underline',
  },
  readOnlyText: {
    color: colors.warning,
    fontFamily: fonts.bodyBold,
    fontSize: 12,
  },
  savingCost: {
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    fontSize: 13,
  },
  savingTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 19,
    lineHeight: 22,
    marginBottom: spacing.sm,
  },
  savingMetaRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
    justifyContent: 'space-between',
    minHeight: 44,
    marginTop: 2,
  },
  savingHint: {
    color: colors.rose,
    flex: 1,
    fontFamily: fonts.bodyExtra,
    fontSize: 12,
  },
  savingActions: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 2,
  },
  savingAction: {
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 6,
  },
  savingActionText: {
    color: colors.inkMuted,
    fontFamily: fonts.bodyExtra,
    fontSize: 12,
    textDecorationLine: 'underline',
  },
  confirmBox: {
    backgroundColor: colors.surface,
    borderColor: colors.ink,
    borderRadius: 18,
    borderWidth: 2,
    marginTop: spacing.md,
    padding: spacing.md,
  },
  confirmText: {
    color: colors.ink,
    fontFamily: fonts.bodySemi,
    fontSize: 13,
    lineHeight: 19,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  buttonCell: {
    flex: 1,
  },
  editTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 20,
    marginBottom: spacing.sm,
  },
  editHint: {
    color: colors.inkMuted,
    fontFamily: fonts.bodySemi,
    fontSize: 12,
    lineHeight: 17,
  },
  historyCard: {
    marginBottom: 10,
  },
  historyRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  historyMain: {
    flex: 1,
  },
  historyLabel: {
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    fontSize: 13,
    lineHeight: 18,
  },
  historyMeta: {
    color: colors.inkMuted,
    fontFamily: fonts.body,
    fontSize: 11,
    marginTop: 2,
  },
  historyCost: {
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    fontSize: 13,
  },
  archivedRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
  },
  archivedRowDivider: {
    borderBottomColor: 'rgba(26, 22, 21, 0.16)',
    borderBottomWidth: 1,
  },
});
