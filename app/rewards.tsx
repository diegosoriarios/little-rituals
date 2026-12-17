import { Redirect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Card, Field, InlineError, Screen, Subtitle, Title } from '../src/components/ui';
import { errorMessage } from '../src/lib/errors';
import { sanitizeDigits } from '../src/lib/validation';
import { useApp } from '../src/providers/AppProvider';
import {
  archiveReward,
  createReward,
  fetchRedemptions,
  fetchRewards,
  redeemReward,
  updateReward,
} from '../src/services/rewards';
import { colors, fontSizes, radii, spacing } from '../src/theme';
import type { RedemptionRow, RewardRow } from '../src/types/database';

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
      <Screen>
        <Text style={styles.kicker}>REWARDS</Text>
        <Title>Shared rewards come with a partner.</Title>
        <Subtitle>
          Pair with your partner to start earning shared points and redeeming rewards together.
          You can set up pairing from home.
        </Subtitle>
        <Card>
          <Text style={styles.cardBody}>
            Your points balance and rewards will appear here once you are paired.
          </Text>
        </Card>
        <Button
          label="Back to home"
          tone="secondary"
          onPress={() => router.replace('/home')}
        />
      </Screen>
    );
  }

  const partner = memberProfiles.find((member) => member.id !== profile.id);
  const activeRewards = rewards.filter((reward) => !reward.archived);
  const archivedRewards = rewards.filter((reward) => reward.archived);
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

  return (
    <Screen>
      <Text style={styles.kicker}>REWARDS</Text>
      <Title>Little rewards, together.</Title>
      <Subtitle>
        Turn shared points into something you both enjoy. Either partner can add, edit,
        archive, or redeem a reward without waiting for approval.
      </Subtitle>

      <Card>
        <Text style={styles.balanceLabel}>SHARED POINTS</Text>
        <Text style={styles.balanceValue}>{couple.points_balance}</Text>
        <Text style={styles.cardBody}>
          Points never expire. Rewards never change consent, intensity, confirmations, or
          vetoes.
        </Text>
      </Card>

      <InlineError message={error} />
      {!canMutate ? (
        <Text style={styles.readOnlyNote}>
          Rewards are read-only while this couple is not active.
        </Text>
      ) : null}

      {canMutate ? (
        <Card>
          <Text style={styles.cardTitle}>Add a reward</Text>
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
            onPress={handleCreate}
            loading={acting === 'create'}
            disabled={acting !== null}
          />
        </Card>
      ) : null}

      <Text style={styles.sectionTitle}>Available rewards</Text>
      {loading ? <Text style={styles.emptyText}>Loading rewards…</Text> : null}
      {!loading && activeRewards.length === 0 ? (
        <Card>
          <Text style={styles.emptyText}>
            No rewards yet. Add something small or silly you would both enjoy.
          </Text>
        </Card>
      ) : null}

      {activeRewards.map((reward) => {
        const shortfall = reward.cost - couple.points_balance;
        const canAfford = shortfall <= 0;
        const isEditing = editingId === reward.id;
        const isConfirmingArchive = archiveConfirmId === reward.id;

        return (
          <Card key={reward.id}>
            {isEditing ? (
              <View>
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
                <Text style={styles.cardBody}>
                  Saving changes affects future redemptions only. Past redemptions keep their
                  original name and cost.
                </Text>
                <View style={styles.buttonRow}>
                  <View style={styles.buttonCell}>
                    <Button
                      label="Save changes"
                      onPress={() => handleUpdate(reward.id)}
                      loading={acting === `edit:${reward.id}`}
                      disabled={acting !== null}
                    />
                  </View>
                  <View style={styles.buttonCell}>
                    <Button
                      label="Cancel"
                      tone="secondary"
                      onPress={cancelEdit}
                      disabled={acting !== null}
                    />
                  </View>
                </View>
              </View>
            ) : (
              <View>
                <View style={styles.rewardHeader}>
                  <Text style={styles.rewardLabel}>{reward.label}</Text>
                  <Text style={styles.rewardCost}>{reward.cost} points</Text>
                </View>
                <Button
                  label={
                    canMutate
                      ? canAfford
                        ? `Redeem for ${reward.cost} points`
                        : `Need ${shortfall} more points`
                      : 'Read-only right now'
                  }
                  onPress={() => handleRedeem(reward.id)}
                  loading={acting === `redeem:${reward.id}`}
                  disabled={!canMutate || !canAfford || acting !== null}
                />
                {canMutate ? (
                  isConfirmingArchive ? (
                    <View style={styles.confirmBox}>
                      <Text style={styles.confirmText}>
                        Archive this reward? Past redemptions stay in your history.
                      </Text>
                      <View style={styles.buttonRow}>
                        <View style={styles.buttonCell}>
                          <Button
                            label="Keep reward"
                            tone="secondary"
                            onPress={() => setArchiveConfirmId(null)}
                            disabled={acting !== null}
                          />
                        </View>
                        <View style={styles.buttonCell}>
                          <Button
                            label="Archive"
                            onPress={() => handleArchive(reward.id)}
                            loading={acting === `archive:${reward.id}`}
                            disabled={acting !== null}
                          />
                        </View>
                      </View>
                    </View>
                  ) : (
                    <View style={styles.buttonRow}>
                      <View style={styles.buttonCell}>
                        <Button
                          label="Edit"
                          tone="secondary"
                          onPress={() => startEdit(reward)}
                          disabled={acting !== null}
                        />
                      </View>
                      <View style={styles.buttonCell}>
                        <Button
                          label="Archive"
                          tone="secondary"
                          onPress={() => {
                            setArchiveConfirmId(reward.id);
                            if (editingId === reward.id) {
                              cancelEdit();
                            }
                          }}
                          disabled={acting !== null}
                        />
                      </View>
                    </View>
                  )
                ) : null}
              </View>
            )}
          </Card>
        );
      })}

      <Text style={styles.sectionTitle}>Recent redemptions</Text>
      <Card>
        {redemptions.length === 0 ? (
          <Text style={styles.emptyText}>No redemptions yet.</Text>
        ) : (
          redemptions.map((redemption, index) => (
            <View
              key={redemption.id}
              style={[
                styles.historyRow,
                index < redemptions.length - 1 && styles.historyRowDivider,
              ]}
            >
              <View style={styles.historyMain}>
                <Text style={styles.historyLabel}>{redemption.reward_label}</Text>
                <Text style={styles.historyMeta}>
                  Redeemed by {redeemerName(redemption.redeemed_by)}
                  {formatDate(redemption.created_at)
                    ? ` · ${formatDate(redemption.created_at)}`
                    : ''}
                </Text>
              </View>
              <Text style={styles.historyCost}>−{redemption.cost} pts</Text>
            </View>
          ))
        )}
      </Card>

      {archivedRewards.length > 0 ? (
        <>
          <Text style={styles.sectionTitle}>Archived rewards</Text>
          <Card>
            {archivedRewards.map((reward, index) => (
              <View
                key={reward.id}
                style={[
                  styles.historyRow,
                  index < archivedRewards.length - 1 && styles.historyRowDivider,
                ]}
              >
                <View style={styles.historyMain}>
                  <Text style={styles.historyLabel}>{reward.label}</Text>
                  <Text style={styles.historyMeta}>Archived · no longer redeemable</Text>
                </View>
                <Text style={styles.historyCost}>{reward.cost} pts</Text>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      <Button label="Back to home" tone="secondary" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  kicker: {
    color: colors.accent,
    fontSize: fontSizes.xs,
    fontWeight: '700',
    letterSpacing: 1.4,
    marginBottom: spacing.sm,
  },
  cardTitle: {
    color: colors.ink,
    fontSize: fontSizes.lg,
    fontWeight: '700',
    marginBottom: spacing.sm,
  },
  cardBody: {
    color: colors.inkMuted,
    fontSize: fontSizes.sm,
    lineHeight: 20,
    marginBottom: spacing.md,
  },
  balanceLabel: {
    color: colors.inkMuted,
    fontSize: fontSizes.xs,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  balanceValue: {
    color: colors.accent,
    fontSize: fontSizes.xxl,
    fontWeight: '700',
    marginBottom: spacing.sm,
  },
  readOnlyNote: {
    color: colors.warning,
    fontSize: fontSizes.sm,
    lineHeight: 20,
    marginBottom: spacing.md,
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: fontSizes.lg,
    fontWeight: '700',
    marginBottom: spacing.sm,
  },
  emptyText: {
    color: colors.inkMuted,
    fontSize: fontSizes.sm,
    lineHeight: 20,
  },
  rewardHeader: {
    alignItems: 'baseline',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  rewardLabel: {
    color: colors.ink,
    flex: 1,
    fontSize: fontSizes.lg,
    fontWeight: '700',
  },
  rewardCost: {
    color: colors.accent,
    fontSize: fontSizes.sm,
    fontWeight: '700',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  buttonCell: {
    flex: 1,
  },
  confirmBox: {
    backgroundColor: colors.accentSoft,
    borderRadius: radii.md,
    marginTop: spacing.md,
    padding: spacing.md,
  },
  confirmText: {
    color: colors.ink,
    fontSize: fontSizes.sm,
    lineHeight: 20,
  },
  historyRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  historyRowDivider: {
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
  },
  historyMain: {
    flex: 1,
  },
  historyLabel: {
    color: colors.ink,
    fontSize: fontSizes.md,
    fontWeight: '600',
  },
  historyMeta: {
    color: colors.inkMuted,
    fontSize: fontSizes.xs,
    marginTop: 2,
  },
  historyCost: {
    color: colors.inkMuted,
    fontSize: fontSizes.sm,
    fontWeight: '600',
  },
});
