import * as Linking from 'expo-linking';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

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
import {
  clearPendingInvite,
  readPendingInvite,
  savePendingInvite,
} from '../../src/lib/pending-invite';
import { isValidInviteCode, sanitizeInviteCode } from '../../src/lib/validation';
import { useApp } from '../../src/providers/AppProvider';
import {
  createPairingInvite,
  joinCouple,
  type InviteCode,
} from '../../src/services/couple';
import { colors, fontSizes, radii, spacing } from '../../src/theme';

type BusyAction = 'generate' | 'join' | 'signout' | 'skip' | null;

function buildInviteLink(code: string): string {
  return Linking.createURL('/onboarding/pair', { queryParams: { code } });
}

export default function PairSetupScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string | string[] }>();
  const { session, profile, couple, refresh, signOut } = useApp();
  const [invite, setInvite] = useState<InviteCode | null>(null);
  const [enteredCode, setEnteredCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<BusyAction>(null);
  const rawRouteCode = Array.isArray(params.code) ? params.code[0] : params.code;
  const routeCode = rawRouteCode ? sanitizeInviteCode(rawRouteCode) : '';

  useEffect(() => {
    if (isValidInviteCode(routeCode)) {
      setEnteredCode(routeCode);
      void savePendingInvite(routeCode);
    }
  }, [routeCode]);

  useEffect(() => {
    let active = true;

    readPendingInvite()
      .then((code) => {
        if (active && code) {
          setEnteredCode((current) => current || code);
        }
      })
      .catch(() => {
        // A missing pending invite only means there is nothing to prefill.
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (couple) {
      void clearPendingInvite();
    }
  }, [couple]);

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
      const link = buildInviteLink(invite.code);
      await Share.share({
        message: `Join me on Little Rituals with code ${invite.code} or open ${link}. It expires in 24 hours.`,
      });
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  const handleJoin = async () => {
    setError(null);

    const code = sanitizeInviteCode(enteredCode);

    if (!isValidInviteCode(code)) {
      setError('Enter the 8-character code from your partner.');
      return;
    }

    setBusyAction('join');
    try {
      await joinCouple(code);
      await clearPendingInvite();
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusyAction(null);
    }
  };

  const handleContinueWithoutPartner = async () => {
    setError(null);
    setBusyAction('skip');
    await clearPendingInvite();
    router.replace('/home');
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

  const inviteLink = invite ? buildInviteLink(invite.code) : '';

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
            <View
              accessible
              accessibilityLabel={`QR code to join with code ${invite.code}`}
              style={styles.qrWrapper}
            >
              <QRCode
                key={invite.code}
                backgroundColor={colors.surface}
                color={colors.ink}
                quietZone={8}
                size={200}
                value={inviteLink}
              />
            </View>
            <Text style={styles.qrHint}>
              Let your partner scan this with their phone camera, or share the code or link.
            </Text>
            <Text style={styles.cardBody}>
              Expires in 24 hours. Generating another code cancels this one.
            </Text>
            <Button label="Share code and link" onPress={() => void handleShare()} />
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
              Create a one-time code and QR link to send to your partner.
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
          onChangeText={(value) => setEnteredCode(sanitizeInviteCode(value))}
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
        label="Continue without a partner"
        tone="secondary"
        onPress={() => void handleContinueWithoutPartner()}
        loading={busyAction === 'skip'}
      />
      <Text style={styles.skipHint}>
        You can browse and set your own consent and no-list first. Pair later from home.
      </Text>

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
  qrWrapper: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.md,
    borderWidth: 1,
    marginBottom: spacing.sm,
    padding: spacing.sm,
  },
  qrHint: {
    color: colors.inkMuted,
    fontSize: fontSizes.sm,
    lineHeight: 20,
    marginBottom: spacing.md,
  },
  buttonGap: {
    height: spacing.sm,
  },
  skipHint: {
    color: colors.inkMuted,
    fontSize: fontSizes.xs,
    lineHeight: 18,
    marginBottom: spacing.md,
    marginTop: spacing.sm,
  },
});
