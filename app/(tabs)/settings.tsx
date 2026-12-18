import { Redirect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  Chip,
  Field,
  InlineError,
  Screen,
  Subtitle,
  Title,
  intensityBackground,
  intensityLabel,
} from '../../src/components/ui';
import { reportError } from '../../src/lib/errors';
import { useApp } from '../../src/providers/AppProvider';
import { fetchVetoCooldowns } from '../../src/services/cooldowns';
import {
  addNoListEntry,
  fetchActTags,
  fetchNoListEntries,
  removeNoListEntry,
  setIntensityMax,
} from '../../src/services/no-list';
import { pauseCouple, resumeCouple } from '../../src/services/pause';
import { colors, fonts, spacing } from '../../src/theme';
import type { ActTagRow, NoListEntryRow, VetoCooldownRow } from '../../src/types/database';
import { intensityLevels } from '../../src/types/domain';
import type { IntensityTier, NoListMode } from '../../src/types/domain';

const intensityOptions: IntensityTier[] = ['funny', 'cute', 'sexy', 'verySexy'];

const modeOptions: { value: NoListMode; label: string }[] = [
  { value: 'never', label: 'Never' },
  { value: 'notLately', label: 'Not lately' },
];

const modeLabels: Record<NoListMode, string> = {
  never: 'Never',
  notLately: 'Not lately',
};

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function isOlderThanThirtyDays(value: string): boolean {
  const time = new Date(value).getTime();
  return !Number.isNaN(time) && Date.now() - time >= THIRTY_DAYS_MS;
}

function formatLabel(value: string): string {
  if (!value) {
    return '';
  }
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export default function SettingsScreen() {
  const router = useRouter();
  const { profile, couple, memberProfiles, isAdmin, refresh, signOut } = useApp();
  const [entries, setEntries] = useState<NoListEntryRow[]>([]);
  const [tags, setTags] = useState<ActTagRow[]>([]);
  const [cooldowns, setCooldowns] = useState<VetoCooldownRow[]>([]);
  const [loadingNoList, setLoadingNoList] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acting, setActing] = useState<string | null>(null);
  const [coupleAction, setCoupleAction] = useState<'pause' | 'resume' | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [ceilingDraft, setCeilingDraft] = useState<IntensityTier>('funny');
  const [mode, setMode] = useState<NoListMode>('never');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const coupleId = couple?.id ?? null;
  const profileId = profile?.id ?? null;

  const loadNoList = useCallback(async () => {
    if (!profileId) {
      return;
    }

    const memberIds = coupleId ? memberProfiles.map((member) => member.id) : [profileId];
    const [nextEntries, nextTags, nextCooldowns] = await Promise.all([
      fetchNoListEntries(memberIds),
      fetchActTags(),
      coupleId
        ? fetchVetoCooldowns(coupleId)
        : Promise.resolve<VetoCooldownRow[]>([]),
    ]);
    setEntries(nextEntries);
    setTags(nextTags);
    setCooldowns(nextCooldowns);
  }, [coupleId, memberProfiles, profileId]);

  useEffect(() => {
    if (!profileId) {
      setEntries([]);
      setTags([]);
      setCooldowns([]);
      return;
    }

    let active = true;
    setLoadingNoList(true);
    setError(null);
    loadNoList()
      .catch((caught) => {
        if (active) {
          setError(reportError(caught));
        }
      })
      .finally(() => {
        if (active) {
          setLoadingNoList(false);
        }
      });

    return () => {
      active = false;
    };
  }, [loadNoList, profileId]);

  useEffect(() => {
    if (profile) {
      setCeilingDraft(profile.intensity_max);
    }
  }, [profile?.intensity_max]);

  const tagLabels = useMemo(
    () => new Map(tags.map((tag) => [tag.tag, tag.label])),
    [tags],
  );

  if (!profile) {
    return <Redirect href="/" />;
  }

  const partner = memberProfiles.find((member) => member.id !== profile.id);
  const partnerName = partner?.display_name ?? 'your partner';
  const ownEntries = entries.filter((entry) => entry.user_id === profile.id);
  const partnerEntries = entries.filter((entry) => entry.user_id !== profile.id);
  const ceilingChanged = ceilingDraft !== profile.intensity_max;
  const pausedBy = couple
    ? memberProfiles.find((member) => member.id === couple.paused_by)
    : undefined;
  const pausedByName = pausedBy?.display_name ?? 'your partner';
  const pausedByMe = couple?.paused_by === profile.id;
  const hasStalePrompt = ownEntries.some(
    (entry) => entry.mode === 'notLately' && isOlderThanThirtyDays(entry.created_at),
  );
  const anyBusy = acting !== null || coupleAction !== null || signingOut;

  const describeEntry = (entry: NoListEntryRow) => {
    const pieces: string[] = [];
    if (entry.tag) {
      pieces.push(tagLabels.get(entry.tag) ?? entry.tag);
    }
    if (entry.note) {
      pieces.push(`“${entry.note}”`);
    }
    return pieces.join(' · ');
  };

  const handleSaveCeiling = async () => {
    if (!ceilingChanged) {
      return;
    }

    setError(null);
    setActing('intensity');
    try {
      await setIntensityMax(ceilingDraft);
      await refresh();
      await loadNoList();
    } catch (caught) {
      setError(reportError(caught));
    } finally {
      setActing(null);
    }
  };

  const handleAddEntry = async () => {
    setError(null);
    const note = noteDraft.trim();

    if (!selectedTag && !note) {
      setError('Choose a tag or enter a note.');
      return;
    }

    if (note.length > 80) {
      setError('Keep a note to 80 characters or fewer.');
      return;
    }

    setActing('add');
    try {
      await addNoListEntry(mode, selectedTag, note || null);
      setSelectedTag(null);
      setNoteDraft('');
      setShowAddForm(false);
      await loadNoList();
    } catch (caught) {
      setError(reportError(caught));
    } finally {
      setActing(null);
    }
  };

  const handleRemoveEntry = async (entryId: string) => {
    setError(null);
    setActing(entryId);
    try {
      await removeNoListEntry(entryId);
      await loadNoList();
    } catch (caught) {
      setError(reportError(caught));
    } finally {
      setActing(null);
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
      setError(reportError(caught));
    } finally {
      setCoupleAction(null);
    }
  };

  const handleSignOut = async () => {
    setError(null);
    setSigningOut(true);
    try {
      await signOut();
    } catch (caught) {
      setError(reportError(caught));
      setSigningOut(false);
    }
  };

  const renderNoListChip = (entry: NoListEntryRow, isOwn: boolean) => {
    const base = describeEntry(entry);
    const modeLabel = modeLabels[entry.mode];
    const label = isOwn
      ? `${base} · ${modeLabel} · Yours ×`
      : `${base} · ${modeLabel} · ${partnerName} 🔒`;

    return (
      <Chip
        key={entry.id}
        accessibilityLabel={
          isOwn
            ? `Remove ${base} (${modeLabel}) from your no-list`
            : `${base} (${modeLabel}), listed by ${partnerName}`
        }
        background={isOwn ? colors.canvas.sun : colors.cream}
        disabled={isOwn && acting !== null}
        label={label}
        onPress={isOwn ? () => void handleRemoveEntry(entry.id) : undefined}
      />
    );
  };

  const statusBackground =
    couple?.status === 'active'
      ? colors.canvas.mint
      : couple?.status === 'paused'
        ? colors.canvas.sky
        : colors.canvas.coral;
  const coupleStatusLabel =
    couple?.status === 'active'
      ? 'Active'
      : couple?.status === 'paused'
        ? 'Paused'
        : couple?.status === 'ended'
          ? 'Ended'
          : couple?.status === 'pendingDeletion'
            ? 'Pending deletion'
            : '';
  const hasRhythmPrimary =
    couple?.status === 'active' ||
    (couple?.status === 'paused' && pausedByMe);

  return (
    <Screen canvas="mint" dock contentStyle={styles.screen}>
      <View style={styles.header}>
        <Title style={styles.title}>{couple ? 'Together' : 'Your boundaries.'}</Title>
        <Subtitle style={styles.subtitle}>
          {couple
            ? 'Your boundaries, no-list & daily rhythm.'
            : 'Set your boundaries now. They carry over when you pair.'}
        </Subtitle>
      </View>

      <InlineError message={error} />

      <View style={styles.bodyArea}>
      {isAdmin ? (
        <Card>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>Admin</Text>
            <Badge label="Owner" background={colors.canvas.sun} />
          </View>
          <Text style={styles.infoValue}>
            Manage couples, assign ideas, adjust scores, and review error logs.
          </Text>
          <Button label="Open admin →" onPress={() => router.push('/admin')} small />
        </Card>
      ) : null}
      <Card>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Intensity ceiling</Text>
          <Text style={styles.ceilingValue}>
            {intensityLabel(ceilingDraft)} (Level {intensityLevels[ceilingDraft]})
          </Text>
        </View>
        <View style={[styles.ceilingRow, !ceilingChanged && styles.ceilingRowLast]}>
          {intensityOptions.map((tier) => {
            const selected = ceilingDraft === tier;
            const disabled = acting !== null;
            return (
              <Pressable
                key={tier}
                accessibilityLabel={intensityLabel(tier)}
                accessibilityRole="radio"
                accessibilityState={{ selected, disabled }}
                disabled={disabled}
                onPress={() => setCeilingDraft(tier)}
                style={[
                  styles.ceilingChip,
                  selected && { backgroundColor: intensityBackground(tier) },
                  disabled && styles.disabled,
                ]}
              >
                <Text
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  numberOfLines={1}
                  style={[
                    styles.ceilingChipLabel,
                    !selected && styles.ceilingChipLabelIdle,
                  ]}
                >
                  {intensityLabel(tier)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {ceilingChanged ? (
          <>
            {couple ? (
              <Text style={styles.ceilingNote}>
                Lowering the ceiling can invalidate pending rituals above it.
              </Text>
            ) : null}
            <Button
              label="Save ceiling"
              onPress={() => void handleSaveCeiling()}
              loading={acting === 'intensity'}
              disabled={acting !== null}
            />
          </>
        ) : null}
      </Card>

      <Card>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>{couple ? 'Combined No-List' : 'Your No-List'}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: showAddForm }}
            disabled={acting !== null}
            hitSlop={8}
            onPress={() => setShowAddForm((open) => !open)}
            style={styles.addToggle}
          >
            <Text style={styles.addToggleText}>{showAddForm ? 'Close' : '+ Add entry'}</Text>
          </Pressable>
        </View>

        {loadingNoList ? (
          <Text style={styles.emptyText}>Loading no-list...</Text>
        ) : entries.length === 0 ? (
          <Text style={styles.emptyText}>Nothing listed yet.</Text>
        ) : (
          <View style={styles.chipRow}>
            {couple
              ? entries.map((entry) =>
                  renderNoListChip(entry, entry.user_id === profile.id),
                )
              : ownEntries.map((entry) => renderNoListChip(entry, true))}
          </View>
        )}

        {couple && partnerEntries.length === 0 && ownEntries.length > 0 ? (
          <Text style={styles.smallHint}>
            {partnerName} hasn&apos;t added anything yet.
          </Text>
        ) : null}

        {hasStalePrompt ? (
          <Text style={styles.stalePrompt}>
            Some “Not lately” entries are over 30 days old. Still not for you? Keep them listed,
            or remove them whenever you are ready.
          </Text>
        ) : null}

        {couple && cooldowns.length > 0 ? (
          <View style={styles.cooldownLines}>
            {cooldowns.map((cooldown) => (
              <Text key={cooldown.tag} style={styles.cooldownText}>
                Cooling down: {tagLabels.get(cooldown.tag) ?? cooldown.tag} (
                {cooldown.remaining_generations} of 5 ideas)
              </Text>
            ))}
          </View>
        ) : null}

        {showAddForm ? (
          <View style={styles.addForm}>
            <Text style={styles.fieldLabel}>How long?</Text>
            <View style={styles.chipRow}>
              {modeOptions.map((option) => {
                const selected = mode === option.value;
                return (
                  <Chip
                    key={option.value}
                    background={selected ? colors.canvas.sun : colors.surface}
                    disabled={acting !== null}
                    label={selected ? `✓ ${option.label}` : option.label}
                    onPress={() => setMode(option.value)}
                    selected={selected}
                  />
                );
              })}
            </View>
            <Text style={styles.modeHint}>
              {mode === 'never'
                ? 'Always excluded until you remove it.'
                : 'Excluded until you remove it. After 30 days we will neutrally check in.'}
            </Text>

            <Text style={styles.fieldLabel}>Tag</Text>
            <View style={styles.chipRow}>
              {tags.map((tag) => {
                const selected = selectedTag === tag.tag;
                return (
                  <Chip
                    key={tag.tag}
                    background={selected ? colors.canvas.sun : colors.surface}
                    disabled={acting !== null}
                    label={selected ? `✓ ${tag.label}` : tag.label}
                    onPress={() => setSelectedTag(selected ? null : tag.tag)}
                    selected={selected}
                  />
                );
              })}
            </View>

            <Field
              label="And/or a note"
              value={noteDraft}
              onChangeText={(value) => setNoteDraft(value.slice(0, 80))}
              autoCapitalize="sentences"
              maxLength={80}
              placeholder="A specific activity or word"
            />
            <View style={styles.formActions}>
              <Button
                label="Add entry"
                onPress={() => void handleAddEntry()}
                loading={acting === 'add'}
                disabled={acting !== null}
                style={styles.formButton}
              />
              <Button
                label="Cancel"
                tone="secondary"
                onPress={() => setShowAddForm(false)}
                disabled={acting !== null}
                style={styles.formCancel}
              />
            </View>
          </View>
        ) : null}

        <Text style={styles.footnote}>
          Removing an entry does not undo rituals already invalidated this period.
        </Text>
      </Card>

      {couple ? (
        <Card tone="cream" small>
          <View style={styles.rhythmHeader}>
            <Text style={styles.rhythmTitle}>
              {formatLabel(couple.cadence)} · {couple.push_time} · Freeze 80★
            </Text>
            <Badge
              label={coupleStatusLabel}
              background={statusBackground}
            />
          </View>

          {couple.status === 'paused' ? (
            <Text style={styles.pausedText}>
              {couple.paused_by
                ? `Paused by ${pausedByMe ? 'you' : pausedByName}. `
                : ''}
              {pausedByMe
                ? 'You can resume whenever you are ready.'
                : `Only ${pausedByName} can resume. You can pick things back up together then.`}
            </Text>
          ) : null}

          <View style={styles.rhythmActions}>
            {couple.status === 'active' ? (
              <Button
                label="Pause couple"
                tone="secondary"
                onPress={() => void handleCoupleAction('pause')}
                loading={coupleAction === 'pause'}
                disabled={anyBusy}
                style={styles.pauseButton}
              />
            ) : couple.status === 'paused' && pausedByMe ? (
              <Button
                label="Resume couple"
                onPress={() => void handleCoupleAction('resume')}
                loading={coupleAction === 'resume'}
                disabled={anyBusy}
                style={styles.pauseButton}
              />
            ) : null}
            <Button
              label="Sign out"
              tone="sun"
              onPress={() => void handleSignOut()}
              loading={signingOut}
              disabled={anyBusy}
              style={hasRhythmPrimary ? styles.signOutButton : styles.signOutFull}
            />
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: showDetails }}
            hitSlop={8}
            onPress={() => setShowDetails((open) => !open)}
            style={styles.detailsToggle}
          >
            <Text style={styles.detailsToggleText}>
              {showDetails ? 'Hide details' : 'Details'}
            </Text>
          </Pressable>

          {showDetails ? (
            <>
              <View style={styles.infoTable}>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Plan</Text>
                  <Text style={styles.infoValue}>{formatLabel(couple.plan)}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Cadence</Text>
                  <Text style={styles.infoValue}>{formatLabel(couple.cadence)}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Check-in</Text>
                  <Text style={styles.infoValue}>{couple.push_time}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Time zone</Text>
                  <Text style={styles.infoValue}>{couple.time_zone}</Text>
                </View>
                <View style={[styles.infoRow, styles.infoRowLast]}>
                  <Text style={styles.infoLabel}>Freeze</Text>
                  <Text style={styles.infoValue}>80 pts · max 2/month</Text>
                </View>
              </View>
              <Text style={styles.rhythmHint}>
                On a paid plan, a freeze is used automatically when a period would be missed,
                keeping your streak. Paused time never uses a freeze. Pausing holds rituals,
                reminders, and your streak; only the partner who paused can resume.
              </Text>
            </>
          ) : null}
        </Card>
      ) : (
        <>
          <Card small tone="cream">
            <Badge label="Unpaired" background={colors.canvas.sun} />
            <Text style={styles.pairTitle}>Partner space is waiting.</Text>
            <Text style={styles.pairBody}>
              Pair to unlock rituals, points, and rewards. Your boundaries carry over
              automatically.
            </Text>
            <Button
              label="Pair with a partner"
              onPress={() => router.push('/onboarding/pair')}
            />
          </Card>
          <Button
            label="Sign out"
            tone="sun"
            onPress={() => void handleSignOut()}
            loading={signingOut}
            disabled={anyBusy}
          />
        </>
      )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    justifyContent: 'flex-start',
  },
  header: {
    marginBottom: spacing.sm,
  },
  title: {
    fontSize: 34,
    lineHeight: 36,
    marginBottom: spacing.xs,
  },
  subtitle: {
    marginBottom: spacing.sm,
  },
  bodyArea: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: spacing.xs,
  },
  cardHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  cardTitle: {
    color: colors.ink,
    flex: 1,
    fontFamily: fonts.display,
    fontSize: 19,
    lineHeight: 22,
  },
  ceilingValue: {
    color: colors.rose,
    fontFamily: fonts.bodyExtra,
    fontSize: 12,
  },
  cardBody: {
    color: colors.inkMuted,
    fontFamily: fonts.bodySemi,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: spacing.md,
  },
  ceilingRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: spacing.md,
  },
  ceilingRowLast: {
    marginBottom: 0,
  },
  ceilingNote: {
    color: colors.inkMuted,
    fontFamily: fonts.bodySemi,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: spacing.sm,
  },
  ceilingChip: {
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
  ceilingChipLabel: {
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    fontSize: 11.5,
    lineHeight: 14,
    textAlign: 'center',
  },
  ceilingChipLabelIdle: {
    color: colors.inkMuted,
    opacity: 0.7,
  },
  disabled: {
    opacity: 0.45,
  },
  addToggle: {
    justifyContent: 'center',
    minHeight: 32,
  },
  addToggleText: {
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    fontSize: 12,
    textDecorationLine: 'underline',
  },
  emptyText: {
    color: colors.inkMuted,
    fontFamily: fonts.bodySemi,
    fontSize: 13,
    lineHeight: 19,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  smallHint: {
    color: colors.inkMuted,
    fontFamily: fonts.bodySemi,
    fontSize: 11,
    lineHeight: 16,
    marginTop: spacing.sm,
  },
  stalePrompt: {
    color: colors.rose,
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    lineHeight: 17,
    marginTop: spacing.sm,
  },
  cooldownLines: {
    gap: 3,
    marginTop: spacing.sm,
  },
  cooldownText: {
    color: colors.inkMuted,
    fontFamily: fonts.bodySemi,
    fontSize: 12,
    lineHeight: 17,
  },
  addForm: {
    borderTopColor: 'rgba(26, 22, 21, 0.16)',
    borderTopWidth: 1,
    marginTop: spacing.md,
    paddingTop: spacing.md,
  },
  fieldLabel: {
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    fontSize: 12,
    marginBottom: 6,
    marginTop: spacing.xs,
  },
  modeHint: {
    color: colors.inkMuted,
    fontFamily: fonts.bodySemi,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: spacing.sm,
    marginTop: spacing.xs,
  },
  formActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  formButton: {
    flex: 1,
  },
  formCancel: {
    minWidth: 96,
  },
  footnote: {
    color: colors.inkMuted,
    fontFamily: fonts.bodySemi,
    fontSize: 11,
    lineHeight: 16,
    marginTop: spacing.md,
  },
  rhythmHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
  },
  rhythmTitle: {
    color: colors.ink,
    flex: 1,
    fontFamily: fonts.bodyExtra,
    fontSize: 13,
  },
  infoTable: {
    marginTop: spacing.xs,
  },
  infoRow: {
    alignItems: 'center',
    borderBottomColor: 'rgba(26, 22, 21, 0.14)',
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 7,
  },
  infoRowLast: {
    borderBottomWidth: 0,
  },
  infoLabel: {
    color: colors.inkMuted,
    fontFamily: fonts.bodySemi,
    fontSize: 12,
  },
  infoValue: {
    color: colors.ink,
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    maxWidth: '62%',
    textAlign: 'right',
  },
  rhythmHint: {
    color: colors.inkMuted,
    fontFamily: fonts.bodySemi,
    fontSize: 11,
    lineHeight: 16,
    marginTop: spacing.sm,
  },
  pausedText: {
    color: colors.ink,
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    lineHeight: 17,
    marginTop: spacing.sm,
  },
  rhythmActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: spacing.md,
  },
  pauseButton: {
    flex: 1,
  },
  signOutButton: {
    width: 108,
  },
  signOutFull: {
    flex: 1,
  },
  detailsToggle: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    marginTop: spacing.xs,
  },
  detailsToggleText: {
    color: colors.inkMuted,
    fontFamily: fonts.bodyExtra,
    fontSize: 12,
    textDecorationLine: 'underline',
  },
  pairTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 20,
    marginBottom: spacing.xs,
    marginTop: spacing.sm,
  },
  pairBody: {
    color: colors.inkMuted,
    fontFamily: fonts.bodySemi,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: spacing.md,
  },
});
