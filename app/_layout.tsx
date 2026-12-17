import { Stack } from 'expo-router';
import * as Linking from 'expo-linking';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { savePendingInvite } from '../src/lib/pending-invite';
import { isValidInviteCode, sanitizeInviteCode } from '../src/lib/validation';
import { AppProvider } from '../src/providers/AppProvider';
import { colors } from '../src/theme';

function PendingInviteListener() {
  useEffect(() => {
    let active = true;

    const handleUrl = (url: string | null) => {
      if (!url) {
        return;
      }

      try {
        const parsed = Linking.parse(url);
        const rawCode = parsed.queryParams?.code;
        const value = Array.isArray(rawCode) ? rawCode[0] : rawCode;

        if (typeof value !== 'string') {
          return;
        }

        const code = sanitizeInviteCode(value);
        if (isValidInviteCode(code)) {
          void savePendingInvite(code);
        }
      } catch {
        // Ignore malformed URLs; manual code entry still works.
      }
    };

    void Linking.getInitialURL()
      .then((url) => {
        if (active) {
          handleUrl(url);
        }
      })
      .catch(() => {
        // No initial URL, or URL lookup failed; manual entry still works.
      });

    const subscription = Linking.addEventListener('url', ({ url }) => {
      handleUrl(url);
    });

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  return null;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <PendingInviteListener />
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.background },
          }}
        />
      </AppProvider>
    </SafeAreaProvider>
  );
}
