import { Link, Redirect } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import {
  Badge,
  Banner,
  Button,
  FannedCards,
  Field,
  InlineError,
  Screen,
  Subtitle,
  Title,
} from '../src/components/ui';
import { errorMessage } from '../src/lib/errors';
import { isValidEmail } from '../src/lib/validation';
import { useApp } from '../src/providers/AppProvider';
import { signUpWithEmail } from '../src/services/auth';
import { colors, fonts, spacing } from '../src/theme';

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
    <Screen canvas="coral" contentStyle={styles.screen}>
      <View style={styles.top}>
        <FannedCards />
      </View>

      <View style={styles.form}>
        <Badge label="Little Rituals" style={styles.badge} />
        <Title style={styles.title}>Make room for a{'\n'}small ritual.</Title>
        <Subtitle style={styles.subtitle}>Private by default. Consent first. Built for two.</Subtitle>

        <Field
          hideLabel
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          keyboardType="email-address"
          placeholder="you@example.com"
          textContentType="emailAddress"
          containerStyle={styles.field}
        />
        <Field
          hideLabel
          label="Password"
          value={password}
          onChangeText={setPassword}
          autoCapitalize="none"
          autoComplete="new-password"
          placeholder="At least 8 characters"
          secureTextEntry
          textContentType="newPassword"
          containerStyle={styles.field}
        />

        <InlineError message={error} />
        <Banner message={notice} tone="success" />
        <Button label="Create account →" onPress={() => void handleSubmit()} loading={busy} />

        <View style={styles.footer}>
          <Text style={styles.footerText}>
            Already have an account?{' '}
            <Link href="/sign-in" style={styles.link}>
              Sign in
            </Link>
          </Text>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    justifyContent: 'space-between',
  },
  top: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: spacing.sm,
  },
  form: {
    paddingBottom: spacing.xs,
  },
  badge: {
    marginBottom: spacing.sm,
  },
  title: {
    fontSize: 34,
    lineHeight: 35,
  },
  subtitle: {
    marginBottom: spacing.md,
  },
  field: {
    marginBottom: 12,
  },
  footer: {
    alignItems: 'center',
    marginTop: spacing.lg,
  },
  footerText: {
    color: colors.ink,
    fontFamily: fonts.bodyBold,
    fontSize: 13,
    textAlign: 'center',
  },
  link: {
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    textDecorationLine: 'underline',
  },
});
