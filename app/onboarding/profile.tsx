import { Redirect } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Field, InlineError, Screen, Subtitle, Title } from '../../src/components/ui';
import { errorMessage } from '../../src/lib/errors';
import { useApp } from '../../src/providers/AppProvider';
import { completeProfile } from '../../src/services/couple';
import { colors, fontSizes, radii, spacing } from '../../src/theme';
import type { IntensityTier } from '../../src/types/domain';

const intensityOptions: { value: IntensityTier; label: string }[] = [
  { value: 'funny', label: 'Funny' },
  { value: 'cute', label: 'Cute' },
  { value: 'sexy', label: 'Sexy' },
  { value: 'verySexy', label: 'Very sexy' },
];

export default function ProfileSetupScreen() {
  const { session, profile, refresh, signOut } = useApp();
  const [displayName, setDisplayName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [intensityMax, setIntensityMax] = useState<IntensityTier>('funny');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  if (!session) {
    return <Redirect href="/sign-in" />;
  }

  if (profile) {
    return <Redirect href="/onboarding/pair" />;
  }

  const handleSubmit = async () => {
    setError(null);

    const name = displayName.trim();
    const date = birthDate.trim();

    if (!name) {
      setError('Enter a display name.');
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('Enter your date of birth as YYYY-MM-DD.');
      return;
    }

    const parsed = new Date(`${date}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
      setError('Enter a valid date of birth.');
      return;
    }

    setBusy(true);
    try {
      await completeProfile(name, date, intensityMax);
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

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

  return (
    <Screen>
      <Text style={styles.kicker}>YOUR PROFILE</Text>
      <Title>A little about you.</Title>
      <Subtitle>
        Your name is only shared with your partner. Little Rituals is for adults 18 and over.
      </Subtitle>

      <Field
        label="Display name"
        value={displayName}
        onChangeText={setDisplayName}
        autoCapitalize="words"
        autoComplete="name"
        placeholder="What your partner calls you"
        maxLength={80}
        textContentType="givenName"
      />
      <Field
        label="Date of birth"
        value={birthDate}
        onChangeText={setBirthDate}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="YYYY-MM-DD"
        maxLength={10}
        keyboardType="numbers-and-punctuation"
      />

      <View style={styles.intensityBlock}>
        <Text style={styles.intensityLabel}>Intensity ceiling</Text>
        <Text style={styles.intensityHint}>
          Ideas never go above the lower ceiling you and your partner choose. You can change this
          later.
        </Text>
        <View style={styles.intensityRow}>
          {intensityOptions.map((option) => {
            const selected = intensityMax === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                onPress={() => setIntensityMax(option.value)}
                style={[styles.intensityChip, selected && styles.intensityChipSelected]}
              >
                <Text
                  style={[
                    styles.intensityChipLabel,
                    selected && styles.intensityChipLabelSelected,
                  ]}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <InlineError message={error} />
      <Button label="Continue" onPress={() => void handleSubmit()} loading={busy} />

      <View style={styles.footer}>
        <Button
          label="Sign out"
          tone="secondary"
          onPress={() => void handleSignOut()}
          loading={signingOut}
        />
      </View>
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
  footer: {
    marginTop: spacing.lg,
  },
  intensityBlock: {
    marginBottom: spacing.md,
  },
  intensityLabel: {
    color: colors.ink,
    fontSize: fontSizes.sm,
    fontWeight: '600',
    marginBottom: spacing.xs,
  },
  intensityHint: {
    color: colors.inkMuted,
    fontSize: fontSizes.xs,
    lineHeight: 18,
    marginBottom: spacing.sm,
  },
  intensityRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  intensityChip: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  intensityChipSelected: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  intensityChipLabel: {
    color: colors.ink,
    fontSize: fontSizes.sm,
    fontWeight: '600',
  },
  intensityChipLabelSelected: {
    color: colors.surface,
  },
});
