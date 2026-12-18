import { Fredoka_700Bold } from '@expo-google-fonts/fredoka/700Bold';
import { PlusJakartaSans_500Medium } from '@expo-google-fonts/plus-jakarta-sans/500Medium';
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans/800ExtraBold';
import { useFonts } from 'expo-font';
import * as Linking from 'expo-linking';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { extractInviteCodeFromUrl } from '../src/lib/invite-links';
import { savePendingInvite } from '../src/lib/pending-invite';
import { AppProvider } from '../src/providers/AppProvider';
import { colors } from '../src/theme';

void SplashScreen.preventAutoHideAsync().catch(() => {
  // The splash may already be hidden in some environments.
});

function PendingInviteListener() {
  useEffect(() => {
    let active = true;

    const handleUrl = (url: string | null) => {
      const code = extractInviteCodeFromUrl(url);

      if (code) {
        void savePendingInvite(code);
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
  const [fontsLoaded, fontError] = useFonts({
    Fredoka_700Bold,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      void SplashScreen.hideAsync().catch(() => {
        // Ignore if the splash screen is already hidden.
      });
    }
  }, [fontError, fontsLoaded]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <AppProvider>
        <PendingInviteListener />
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.cream },
          }}
        />
      </AppProvider>
    </SafeAreaProvider>
  );
}
