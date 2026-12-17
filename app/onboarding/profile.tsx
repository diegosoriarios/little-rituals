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
  { transform: [{ translateX: -24 }, { rotate: '-3deg' }] },
  { transform: [{ translateX: 26 }, { rotate: '2deg' }] },
  { transform: [{ translateX: -14 }, { rotate: '-2deg' }] },
  { transform: [{ translateX: 16 }, { rotate: '2deg' }] },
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
    <Screen canvas="sun" contentStyle={styles.screen}>
      <View style={styles.header}>
        <Badge label="Step 1 of 2" />
        <Title style={styles.title}>Who&apos;s playing?</Title>
        <View style={styles.fieldRow}>
          <Field
            hideLabel
            label="Display name"
            value={displayName}
            onChangeText={(value) => setDisplayName(value.slice(0, 80))}
            autoCapitalize="words"
            autoComplete="name"
            placeholder="Name"
            maxLength={80}
            textContentType="givenName"
            containerStyle={styles.halfField}
          />
          <DateField
            hideLabel
            label="Date of birth"
            value={birthDate}
            onChange={setBirthDate}
            placeholder="YYYY-MM-DD"
            containerStyle={styles.halfField}
          />
        </View>
      </View>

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
          Dares never go above the lower partner&apos;s ceiling.
        </Text>
      </View>

      <View style={styles.footer}>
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
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    justifyContent: 'space-between',
  },
  header: {
    marginTop: spacing.sm,
  },
  title: {
    fontSize: 34,
    lineHeight: 36,
    marginBottom: spacing.md,
  },
  fieldRow: {
    flexDirection: 'row',
    gap: 10,
  },
  halfField: {
    flex: 1,
    marginBottom: 0,
    minWidth: 0,
  },
  intensityBlock: {
    alignItems: 'center',
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: spacing.lg,
  },
  intensityLabel: {
    alignSelf: 'flex-start',
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    fontSize: 13,
    marginBottom: spacing.md,
  },
  intensityList: {
    alignItems: 'center',
    gap: 12,
    marginBottom: spacing.md,
    width: '100%',
  },
  pill: {
    alignSelf: 'center',
  },
  intensityHint: {
    color: colors.ink,
    fontFamily: fonts.bodyBold,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  footer: {
    paddingTop: spacing.xs,
  },
  signOutButton: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.sm,
    minHeight: 44,
  },
  signOutText: {
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    fontSize: 13,
    textDecorationLine: 'underline',
  },
});
