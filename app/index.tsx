import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';

import {
  Badge,
  Button,
  InlineError,
  LoadingScreen,
  Screen,
  Subtitle,
  Title,
} from '../src/components/ui';
import { clearPendingInvite, readPendingInvite } from '../src/lib/pending-invite';
import { useApp } from '../src/providers/AppProvider';

export default function IndexScreen() {
  const { initializing, session, profile, couple, error, refresh } = useApp();
  const [pendingInvite, setPendingInvite] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let active = true;

    readPendingInvite()
      .then((code) => {
        if (active) {
          setPendingInvite(code);
        }
      })
      .catch(() => {
        if (active) {
          setPendingInvite(null);
        }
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

  if (initializing) {
    return <LoadingScreen label="Opening Little Rituals" />;
  }

  if (error) {
    return (
      <Screen canvas="coral">
        <Badge label="Little Rituals" />
        <Title>We couldn&apos;t load your space.</Title>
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

  if (!couple && pendingInvite === undefined) {
    return <LoadingScreen label="Opening Little Rituals" />;
  }

  if (!couple && pendingInvite) {
    return (
      <Redirect
        href={{ pathname: '/onboarding/pair', params: { code: pendingInvite } }}
      />
    );
  }

  return <Redirect href="/home" />;
}
