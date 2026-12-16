import { Redirect } from 'expo-router';

import { Button, InlineError, LoadingScreen, Screen, Subtitle, Title } from '../src/components/ui';
import { useApp } from '../src/providers/AppProvider';

export default function IndexScreen() {
  const { initializing, session, profile, couple, error, refresh } = useApp();

  if (initializing) {
    return <LoadingScreen label="Opening Little Rituals" />;
  }

  if (error) {
    return (
      <Screen>
        <Title>{"We couldn't load your space."}</Title>
        <Subtitle>Check your connection and try again.</Subtitle>
        <InlineError message={error} />
        <Button label="Try again" onPress={() => void refresh()} />
      </Screen>
    );
  }

  if (!session) {
    return <Redirect href="/sign-in" />;
  }

  if (!profile) {
    return <Redirect href="/onboarding/profile" />;
  }

  if (!couple) {
    return <Redirect href="/onboarding/pair" />;
  }

  return <Redirect href="/home" />;
}
