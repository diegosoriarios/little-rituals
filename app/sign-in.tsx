import { Link, Redirect } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Field, InlineError, Screen, Subtitle, Title } from '../src/components/ui';
import { errorMessage } from '../src/lib/errors';
import { useApp } from '../src/providers/AppProvider';
import { signInWithEmail } from '../src/services/auth';
import { colors, fontSizes, spacing } from '../src/theme';

export default function SignInScreen() {
  const { session } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (session) {
    return <Redirect href="/" />;
  }

  const handleSubmit = async () => {
    setError(null);

    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }

    setBusy(true);
    try {
      await signInWithEmail(email.trim(), password);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Text style={styles.kicker}>LITTLE RITUALS</Text>
      <Title>Welcome back.</Title>
      <Subtitle>A small ritual, just for two.</Subtitle>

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
        autoComplete="current-password"
        placeholder="Your password"
        secureTextEntry
        textContentType="password"
      />

      <InlineError message={error} />
      <Button label="Sign in" onPress={() => void handleSubmit()} loading={busy} />

      <View style={styles.footer}>
        <Text style={styles.footerText}>
          New here?{' '}
          <Link href="/sign-up" style={styles.link}>
            Create an account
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
