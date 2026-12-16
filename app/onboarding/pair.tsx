import { Redirect } from 'expo-router';
import { useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';

import {
  Button,
  Card,
  Field,
  InlineError,
  Screen,
  Subtitle,
  Title,
} from '../../src/components/ui';
import { errorMessage } from '../../src/lib/errors';
import { useApp } from '../../src/providers/AppProvider';
import {
  createPairingInvite,
  joinCouple,
  type InviteCode,
} from '../../src/services/couple';
import { colors, fontSizes, spacing } from '../../src/theme';

type BusyAction = 'generate' | 'join' | 'signout' | null;

export default function PairSetupScreen() {
  const { session, profile, couple, refresh, signOut } = useApp();
  const [invite, setInvite] = useState<InviteCode | null>(null);
  const [enteredCode, setEnteredCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<BusyAction>(null);

  if (!session) {
    return <Redirect href="/sign-in" />;
  }

  if (!profile) {
    return <Redirect href="/onboarding/profile" />;
  }

  if (couple) {
    return <Redirect href="/home" />;
  }

  const handleGenerate = async () => {
    setError(null);
    setBusyAction('generate');
    try {
      const nextInvite = await createPairingInvite();
      setInvite(nextInvite);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusyAction(null);
    }
  };

  const handleShare = async () => {
    if (!invite) {
      return;
    }

    setError(null);
    try {
      await Share.share({
        message: `Join me on Little Rituals with code ${invite.code}. It expires in 24 hours.`,
      });
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  const handleJoin = async () => {
    setError(null);

    const code = enteredCode.trim().toUpperCase();

    if (!/^[0-9A-F]{8}$/.test(code)) {
      setError('Enter the 8-character code from your partner.');
      return;
    }

    setBusyAction('join');
    try {
      await joinCouple(code);
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusyAction(null);
    }
  };

  const handleSignOut = async () => {
    setError(null);
    setBusyAction('signout');
    try {
      await signOut();
    } catch (caught) {
      setError(errorMessage(caught));
      setBusyAction(null);
    }
  };

  return (
    <Screen>
      <Text style={styles.kicker}>PAIR UP</Text>
      <Title>Make it just for two.</Title>
      <Subtitle>
        Pair with one person. You both need an account, and a code only works once.
      </Subtitle>

      <InlineError message={error} />

      <Card>
        <Text style={styles.cardTitle}>Invite your partner</Text>
        {invite ? (
          <>
            <Text style={styles.codeLabel}>Share this code</Text>
            <Text style={styles.code}>{invite.code}</Text>
            <Text style={styles.cardBody}>
              Expires in 24 hours. Generating another code cancels this one.
            </Text>
            <Button label="Share code" onPress={() => void handleShare()} />
            <View style={styles.buttonGap} />
            <Button
              label="Generate a new code"
              tone="secondary"
              onPress={() => void handleGenerate()}
              loading={busyAction === 'generate'}
            />
          </>
        ) : (
          <>
            <Text style={styles.cardBody}>
              Create a one-time code and send it to your partner.
            </Text>
            <Button
              label="Create pairing code"
              onPress={() => void handleGenerate()}
              loading={busyAction === 'generate'}
            />
          </>
        )}
      </Card>

      <Card>
        <Text style={styles.cardTitle}>Join your partner</Text>
        <Text style={styles.cardBody}>Already have a code? Enter it here.</Text>
        <Field
          label="Partner's code"
          value={enteredCode}
          onChangeText={setEnteredCode}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={8}
          placeholder="8-character code"
        />
        <Button
          label="Join couple"
          onPress={() => void handleJoin()}
          loading={busyAction === 'join'}
        />
      </Card>

      <Button
        label="Sign out"
        tone="secondary"
        onPress={() => void handleSignOut()}
        loading={busyAction === 'signout'}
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
  codeLabel: {
    color: colors.inkMuted,
    fontSize: fontSizes.xs,
    fontWeight: '600',
    letterSpacing: 1,
    marginTop: spacing.sm,
    textTransform: 'uppercase',
  },
  code: {
    color: colors.accent,
    fontSize: fontSizes.xxl,
    fontWeight: '700',
    letterSpacing: 4,
    marginBottom: spacing.sm,
  },
  buttonGap: {
    height: spacing.sm,
  },
});
