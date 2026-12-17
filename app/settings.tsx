import { Redirect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Card, Field, InlineError, Screen, Subtitle, Title } from '../src/components/ui';
import { errorMessage } from '../src/lib/errors';
import { useApp } from '../src/providers/AppProvider';
import { fetchVetoCooldowns } from '../src/services/cooldowns';
import {
  addNoListEntry,
  fetchActTags,
  fetchNoListEntries,
  removeNoListEntry,
  setIntensityMax,
} from '../src/services/no-list';
import { colors, fontSizes, radii, spacing } from '../src/theme';
import type { ActTagRow, NoListEntryRow, VetoCooldownRow } from '../src/types/database';
import type { IntensityTier, NoListMode } from '../src/types/domain';

const intensityOptions: { value: IntensityTier; label: string }[] = [
  { value: 'funny', label: 'Funny' },
  { value: 'cute', label: 'Cute' },
  { value: 'sexy', label: 'Sexy' },
  { value: 'verySexy', label: 'Very sexy' },
];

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

export default function SettingsScreen() {
  const router = useRouter();
  const { profile, couple, memberProfiles, refresh } = useApp();
  const [entries, setEntries] = useState<NoListEntryRow[]>([]);
  const [tags, setTags] = useState<ActTagRow[]>([]);
  const [cooldowns, setCooldowns] = useState<VetoCooldownRow[]>([]);
  const [loadingNoList, setLoadingNoList] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acting, setActing] = useState<string | null>(null);
  const [ceilingDraft, setCeilingDraft] = useState<IntensityTier>('funny');
  const [mode, setMode] = useState<NoListMode>('never');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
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
          setError(errorMessage(caught));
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
  const ownEntries = entries.filter((entry) => entry.user_id === profile.id);
  const partnerEntries = entries.filter((entry) => entry.user_id !== profile.id);
  const ceilingChanged = ceilingDraft !== profile.intensity_max;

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
      setError(errorMessage(caught));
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
      await loadNoList();
    } catch (caught) {
      setError(errorMessage(caught));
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
      setError(errorMessage(caught));
    } finally {
      setActing(null);
    }
  };

  return (
    <Screen>
      <Text style={styles.kicker}>CONSENT</Text>
      <Title>{couple ? 'Your boundaries, together.' : 'Your boundaries.'}</Title>
      <Subtitle>
        {couple
          ? 'Set your own intensity ceiling and no-list. The lower ceiling and the combined list apply to every ritual for both of you.'
          : 'Set your own intensity ceiling and no-list now. Once you pair, your boundaries apply to every ritual for both of you.'}
      </Subtitle>

      <InlineError message={error} />

      <Card>
        <Text style={styles.cardTitle}>Your intensity ceiling</Text>
        <Text style={styles.cardBody}>
          {couple
            ? 'Rituals never go above the lower ceiling you and your partner choose. Lowering it can invalidate pending rituals above the new ceiling.'
            : 'Rituals will never go above your ceiling. You can change this any time, and your partner will see your ceiling once you pair.'}
        </Text>
        <View style={styles.chipRow}>
          {intensityOptions.map((option) => {
            const selected = ceilingDraft === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="radio"
                accessibilityState={{ selected, disabled: acting !== null }}
                disabled={acting !== null}
                onPress={() => setCeilingDraft(option.value)}
                style={[styles.chip, selected && styles.chipSelected]}
              >
                <Text style={[styles.chipLabel, selected && styles.chipLabelSelected]}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Button
          label="Save ceiling"
          onPress={() => void handleSaveCeiling()}
          loading={acting === 'intensity'}
          disabled={!ceilingChanged || acting !== null}
        />
      </Card>

      <Card>
        <Text style={styles.cardTitle}>Add to your no-list</Text>
        <Text style={styles.cardBody}>
          {couple
            ? 'Both of you can see the combined no-list. An entry from either partner is excluded for both of you.'
            : 'Your no-list will be shared with your partner and excluded for both of you once you pair.'}
        </Text>
        <Text style={styles.fieldLabel}>How long?</Text>
        <View style={styles.chipRow}>
          {modeOptions.map((option) => {
            const selected = mode === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="radio"
                accessibilityState={{ selected, disabled: acting !== null }}
                disabled={acting !== null}
                onPress={() => setMode(option.value)}
                style={[styles.chip, selected && styles.chipSelected]}
              >
                <Text style={[styles.chipLabel, selected && styles.chipLabelSelected]}>
                  {option.label}
                </Text>
              </Pressable>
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
              <Pressable
                key={tag.tag}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected, disabled: acting !== null }}
                disabled={acting !== null}
                onPress={() => setSelectedTag(selected ? null : tag.tag)}
                style={[styles.chip, selected && styles.chipSelected]}
              >
                <Text style={[styles.chipLabel, selected && styles.chipLabelSelected]}>
                  {tag.label}
                </Text>
              </Pressable>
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
        <Button
          label="Add entry"
          onPress={() => void handleAddEntry()}
          loading={acting === 'add'}
          disabled={acting !== null}
        />
      </Card>

      <Card>
        <Text style={styles.cardTitle}>Your no-list</Text>
        {loadingNoList ? (
          <Text style={styles.cardBody}>Loading your no-list...</Text>
        ) : ownEntries.length === 0 ? (
          <Text style={styles.cardBody}>Nothing listed yet.</Text>
        ) : (
          ownEntries.map((entry) => (
            <View key={entry.id} style={styles.entry}>
              <Text style={styles.entryTitle}>{describeEntry(entry)}</Text>
              <Text style={styles.entryMeta}>{modeLabels[entry.mode]}</Text>
              {entry.mode === 'notLately' && isOlderThanThirtyDays(entry.created_at) ? (
                <Text style={styles.entryPrompt}>
                  Added over 30 days ago. Still not for you? Keep it listed, or remove it
                  whenever you are ready.
                </Text>
              ) : null}
              <Button
                label="Remove"
                tone="secondary"
                onPress={() => void handleRemoveEntry(entry.id)}
                loading={acting === entry.id}
                disabled={acting !== null}
              />
            </View>
          ))
        )}
        <Text style={styles.footnote}>
          Removing an entry does not undo rituals already invalidated this period.
        </Text>
      </Card>

      {couple ? (
        <Card>
          <Text style={styles.cardTitle}>
            {partner ? `${partner.display_name}'s no-list` : "Partner's no-list"}
          </Text>
          <Text style={styles.cardBody}>
            Shared with you. Only your partner can edit their entries.
          </Text>
          {loadingNoList ? (
            <Text style={styles.cardBody}>Loading shared no-list...</Text>
          ) : partnerEntries.length === 0 ? (
            <Text style={styles.cardBody}>Nothing listed right now.</Text>
          ) : (
            partnerEntries.map((entry) => (
              <View key={entry.id} style={styles.entry}>
                <Text style={styles.entryTitle}>{describeEntry(entry)}</Text>
                <Text style={styles.entryMeta}>{modeLabels[entry.mode]}</Text>
              </View>
            ))
          )}
        </Card>
      ) : null}

      {couple && cooldowns.length > 0 ? (
        <Card>
          <Text style={styles.cardTitle}>Cooling down</Text>
          <Text style={styles.cardBody}>
            After three vetoes on the same kind of idea, it rests for the next five ideas and
            then returns on its own. No action is needed.
          </Text>
          {cooldowns.map((cooldown) => (
            <View key={cooldown.tag} style={styles.entry}>
              <Text style={styles.entryTitle}>
                {tagLabels.get(cooldown.tag) ?? cooldown.tag} is cooling down —{' '}
                {cooldown.remaining_generations} of 5 ideas
              </Text>
            </View>
          ))}
        </Card>
      ) : null}

      <Button
        label="Back to home"
        tone="secondary"
        onPress={() => router.replace('/home')}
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
    marginBottom: spacing.md,
  },
  fieldLabel: {
    color: colors.ink,
    fontSize: fontSizes.sm,
    fontWeight: '600',
    marginBottom: spacing.xs,
    marginTop: spacing.sm,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  chip: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  chipSelected: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  chipLabel: {
    color: colors.ink,
    fontSize: fontSizes.sm,
    fontWeight: '600',
  },
  chipLabelSelected: {
    color: colors.surface,
  },
  modeHint: {
    color: colors.inkMuted,
    fontSize: fontSizes.sm,
    lineHeight: 20,
    marginBottom: spacing.sm,
  },
  entry: {
    borderTopColor: colors.border,
    borderTopWidth: 1,
    paddingTop: spacing.md,
    marginTop: spacing.md,
  },
  entryTitle: {
    color: colors.ink,
    fontSize: fontSizes.md,
    fontWeight: '600',
    lineHeight: 22,
    marginBottom: spacing.xs,
  },
  entryMeta: {
    color: colors.inkMuted,
    fontSize: fontSizes.sm,
    fontWeight: '600',
    marginBottom: spacing.sm,
  },
  entryPrompt: {
    color: colors.accent,
    fontSize: fontSizes.sm,
    lineHeight: 20,
    marginBottom: spacing.sm,
  },
  footnote: {
    color: colors.inkMuted,
    fontSize: fontSizes.xs,
    lineHeight: 18,
    marginTop: spacing.md,
  },
});
