import { Link, Redirect } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Field, InlineError, Screen, Subtitle, Title } from '../src/components/ui';
import { errorMessage } from '../src/lib/errors';
import { isValidEmail } from '../src/lib/validation';
import { useApp } from '../src/providers/AppProvider';
import { signUpWithEmail } from '../src/services/auth';
import { colors, fontSizes, spacing } from '../src/theme';

export default function SignUpScreen() {
  const { session } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (session) {
    return <Redirect href="/" />;
  }

  const handleSubmit = async () => {
    setError(null);
    setNotice(null);

    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      setError('Enter your email.');
      return;
    }

    if (!isValidEmail(trimmedEmail)) {
      setError('Enter a valid email address.');
      return;
    }

    if (password.length < 8) {
      setError('Use a password with at least 8 characters.');
      return;
    }

    setBusy(true);
    try {
      const hasSession = await signUpWithEmail(trimmedEmail, password);

      if (!hasSession) {
        setNotice('Check your email to confirm your account, then sign in.');
      }
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Text style={styles.kicker}>LITTLE RITUALS</Text>
      <Title>Make room for a small ritual.</Title>
      <Subtitle>Private by default. Consent first. Built for two.</Subtitle>

      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        autoCorrect={false}
        keyboardType="email-address"
        placeholder="you@example.com"
        textContentType="emailAddress"
      />
      <Field
        label="Password"
        value={password}
        onChangeText={setPassword}
        autoCapitalize="none"
        autoComplete="new-password"
        placeholder="At least 8 characters"
        secureTextEntry
        textContentType="newPassword"
      />

      <InlineError message={error} />
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      <Button label="Create account" onPress={() => void handleSubmit()} loading={busy} />

      <View style={styles.footer}>
        <Text style={styles.footerText}>
          Already have an account?{' '}
          <Link href="/sign-in" style={styles.link}>
            Sign in
          </Link>
        </Text>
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
  notice: {
    color: colors.success,
    fontSize: fontSizes.sm,
    lineHeight: 20,
    marginBottom: spacing.md,
  },
  footer: {
    alignItems: 'center',
    marginTop: spacing.lg,
  },
  footerText: {
    color: colors.inkMuted,
    fontSize: fontSizes.sm,
  },
  link: {
    color: colors.accent,
    fontWeight: '700',
  },
});
