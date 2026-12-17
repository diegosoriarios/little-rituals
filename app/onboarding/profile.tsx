import { Redirect } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { DateField } from '../../src/components/date-field';
import {
  Badge,
  Button,
  Field,
  InlineError,
  IntensityPill,
  Screen,
  Subtitle,
  Title,
} from '../../src/components/ui';
import { formatDateValue, isAdultBirthDate } from '../../src/lib/dates';
import { errorMessage } from '../../src/lib/errors';
import { useApp } from '../../src/providers/AppProvider';
import { completeProfile } from '../../src/services/couple';
import { colors, fonts, spacing } from '../../src/theme';
import type { IntensityTier } from '../../src/types/domain';

const intensityOptions: IntensityTier[] = ['funny', 'cute', 'sexy', 'verySexy'];

const pillOffsets = [
  { transform: [{ translateX: -18 }, { rotate: '-3deg' }] },
  { transform: [{ translateX: 18 }, { rotate: '2deg' }] },
  { transform: [{ translateX: -10 }, { rotate: '-2deg' }] },
  { transform: [{ translateX: 12 }, { rotate: '2deg' }] },
];

export default function ProfileSetupScreen() {
  const { session, profile, refresh, signOut } = useApp();
  const [displayName, setDisplayName] = useState('');
  const [birthDate, setBirthDate] = useState<Date | null>(null);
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

    if (!name) {
      setError('Enter a display name.');
      return;
    }

    if (name.length > 80) {
      setError('Keep your display name to 80 characters or fewer.');
      return;
    }

    if (!birthDate) {
      setError('Enter a valid date of birth.');
      return;
    }

    if (!isAdultBirthDate(birthDate)) {
      setError('You must be 18 or older to use Little Rituals.');
      return;
    }

    const date = formatDateValue(birthDate);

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
    <Screen canvas="sun">
      <Badge label="Step 1 of 2" />
      <Title style={styles.title}>Who&apos;s playing?</Title>
      <Subtitle>
        Your name is only shared with your partner. Little Rituals is for adults 18 and over.
      </Subtitle>

      <Field
        label="Display name"
        value={displayName}
        onChangeText={(value) => setDisplayName(value.slice(0, 80))}
        autoCapitalize="words"
        autoComplete="name"
        placeholder="What your partner calls you"
        maxLength={80}
        textContentType="givenName"
      />
      <DateField label="Date of birth" value={birthDate} onChange={setBirthDate} />

      <View style={styles.intensityBlock}>
        <Text style={styles.intensityLabel}>Pick your max spice ceiling:</Text>
        <View style={styles.intensityList}>
          {intensityOptions.map((tier, index) => (
            <IntensityPill
              key={tier}
              tier={tier}
              selected={intensityMax === tier}
              onPress={() => setIntensityMax(tier)}
              style={[styles.pill, pillOffsets[index]]}
            />
          ))}
        </View>
        <Text style={styles.intensityHint}>
          Dares never go above the lower partner&apos;s ceiling. You can change this later.
        </Text>
      </View>

      <InlineError message={error} />
      <Button label="Continue to pairing →" onPress={() => void handleSubmit()} loading={busy} />

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: signingOut, busy: signingOut }}
        disabled={signingOut}
        onPress={() => void handleSignOut()}
        style={styles.signOutButton}
      >
        {signingOut ? (
          <ActivityIndicator color={colors.ink} />
        ) : (
          <Text style={styles.signOutText}>Sign out</Text>
        )}
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: 32,
  },
  intensityBlock: {
    alignItems: 'center',
    marginBottom: spacing.lg,
    marginTop: spacing.xs,
  },
  intensityLabel: {
    alignSelf: 'flex-start',
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    fontSize: 13,
    marginBottom: spacing.sm,
  },
  intensityList: {
    alignItems: 'center',
    gap: 6,
    marginBottom: spacing.md,
    width: '100%',
  },
  pill: {
    alignSelf: 'center',
  },
  intensityHint: {
    color: colors.ink,
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    lineHeight: 17,
    opacity: 0.85,
    textAlign: 'center',
  },
  signOutButton: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.md,
    minHeight: 44,
  },
  signOutText: {
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    fontSize: 13,
    textDecorationLine: 'underline',
  },
});
