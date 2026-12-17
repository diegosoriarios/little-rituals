import { Stack, useRouter } from 'expo-router';
import { StyleSheet } from 'react-native';

import { Badge, Button, Screen, Subtitle, Title } from '../src/components/ui';
import { spacing } from '../src/theme';

export default function NotFoundScreen() {
  const router = useRouter();

  return (
    <Screen canvas="cream">
      <Stack.Screen options={{ title: 'Not found' }} />
      <Badge label="Lost card" />
      <Title style={styles.title}>This screen does not exist.</Title>
      <Subtitle>Let&apos;s get you back to your rituals.</Subtitle>
      <Button label="Go home" onPress={() => router.replace('/home')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    marginTop: spacing.md,
  },
});
