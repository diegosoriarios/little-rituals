import * as Linking from 'expo-linking';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import {
  Badge,
  Button,
  Card,
  Field,
  InlineError,
  Screen,
  SegmentedControl,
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
import { colors, fonts, radii, spacing } from '../../src/theme';

type BusyAction = 'generate' | 'join' | 'signout' | 'skip' | null;
type PairMode = 'invite' | 'code';

const modeOptions = [
  { value: 'invite' as const, label: 'Invite Partner' },
  { value: 'code' as const, label: 'Enter Code' },
];

function buildInviteLink(code: string): string {
  return Linking.createURL('/onboarding/pair', { queryParams: { code } });
}

function expiryLabel(value: string): string {
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) {
    return 'Expires in 24 hours';
  }
  const hours = Math.max(1, Math.ceil((time - Date.now()) / (60 * 60 * 1000)));
  return `Expires in ${hours}h`;
}

export default function PairSetupScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string | string[] }>();
  const { session, profile, couple, refresh, signOut } = useApp();
  const [invite, setInvite] = useState<InviteCode | null>(null);
  const [enteredCode, setEnteredCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<BusyAction>(null);
  const [mode, setMode] = useState<PairMode>('invite');
  const rawRouteCode = Array.isArray(params.code) ? params.code[0] : params.code;
  const routeCode = rawRouteCode ? sanitizeInviteCode(rawRouteCode) : '';

  useEffect(() => {
    if (isValidInviteCode(routeCode)) {
      setEnteredCode(routeCode);
      setMode('code');
      void savePendingInvite(routeCode);
    }
  }, [routeCode]);

  useEffect(() => {
    let active = true;

    readPendingInvite()
      .then((code) => {
        if (active && code) {
          setEnteredCode((current) => current || code);
          setMode((current) => (current === 'invite' ? 'code' : current));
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
  const busy = busyAction !== null;

  return (
    <Screen canvas="sky">
      <Badge label="Step 2 of 2" background={colors.canvas.sun} />
      <Title style={styles.title}>Link your decks.</Title>
      <Subtitle>Sitting together? Scan the QR or share your 8-character code.</Subtitle>

      <SegmentedControl
        disabled={busy}
        onChange={setMode}
        options={modeOptions}
        value={mode}
      />

      <InlineError message={error} />

      {mode === 'invite' ? (
        <Card contentStyle={styles.inviteCard}>
          {invite ? (
            <>
              <View
                accessible
                accessibilityLabel={`QR code to join with code ${invite.code}`}
                style={styles.qrFrame}
              >
                <QRCode
                  key={invite.code}
                  backgroundColor={colors.cream}
                  color={colors.ink}
                  quietZone={8}
                  size={190}
                  value={inviteLink}
                />
              </View>
              <Text style={styles.expiry}>{expiryLabel(invite.expires_at)}</Text>
              <Text style={styles.code}>{invite.code}</Text>
              <Text style={styles.inviteHint}>
                Let your partner scan this with their phone camera, or share the code or link.
                Generating another code cancels this one.
              </Text>
              <Button
                label="Share invite link"
                onPress={() => void handleShare()}
                disabled={busy}
                style={styles.fullWidth}
                tone="coral"
              />
              <Button
                label="Generate a new code"
                onPress={() => void handleGenerate()}
                loading={busyAction === 'generate'}
                disabled={busy}
                style={styles.fullWidth}
                tone="secondary"
              />
            </>
          ) : (
            <>
              <Text style={styles.emptyTitle}>No code yet</Text>
              <Text style={styles.inviteHint}>
                Create a one-time code and QR link to send to your partner. It works once and
                expires in 24 hours.
              </Text>
              <Button
                label="Create pairing code"
                onPress={() => void handleGenerate()}
                loading={busyAction === 'generate'}
                disabled={busy && busyAction !== 'generate'}
                style={styles.fullWidth}
              />
            </>
          )}
        </Card>
      ) : (
        <Card>
          <Text style={styles.cardTitle}>Join your partner</Text>
          <Text style={styles.inviteHint}>
            Already have a code? Enter the 8 characters your partner sent you.
          </Text>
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
            disabled={busy && busyAction !== 'join'}
          />
        </Card>
      )}

      <Button
        label="Continue without a partner"
        tone="secondary"
        onPress={() => void handleContinueWithoutPartner()}
        loading={busyAction === 'skip'}
        disabled={busy && busyAction !== 'skip'}
      />
      <Text style={styles.skipHint}>
        You can browse and set your own consent and no-list first. Pair later from home or
        Together.
      </Text>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: busyAction === 'signout', busy: busyAction === 'signout' }}
        disabled={busyAction === 'signout'}
        onPress={() => void handleSignOut()}
        style={styles.signOutButton}
      >
        {busyAction === 'signout' ? (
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
  inviteCard: {
    alignItems: 'center',
    paddingVertical: 22,
  },
  qrFrame: {
    alignItems: 'center',
    backgroundColor: colors.cream,
    borderColor: colors.ink,
    borderRadius: radii.lg,
    borderWidth: 2,
    justifyContent: 'center',
    marginBottom: spacing.md,
    padding: 12,
  },
  expiry: {
    color: colors.inkMuted,
    fontFamily: fonts.bodyExtra,
    fontSize: 11,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  code: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 28,
    letterSpacing: 4,
    marginBottom: spacing.sm,
    marginTop: 2,
    textAlign: 'center',
  },
  inviteHint: {
    color: colors.inkMuted,
    fontFamily: fonts.bodySemi,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: spacing.md,
    textAlign: 'center',
  },
  cardTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 22,
    marginBottom: spacing.xs,
  },
  emptyTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 22,
    marginBottom: spacing.xs,
  },
  fullWidth: {
    alignSelf: 'stretch',
    marginTop: spacing.sm,
    width: '100%',
  },
  skipHint: {
    color: colors.ink,
    fontFamily: fonts.bodySemi,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: spacing.md,
    marginTop: spacing.sm,
    opacity: 0.85,
    textAlign: 'center',
  },
  signOutButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    marginTop: spacing.xs,
  },
  signOutText: {
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    fontSize: 13,
    textDecorationLine: 'underline',
  },
});
