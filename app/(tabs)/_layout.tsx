import { Tabs } from 'expo-router/js-tabs';

import { BottomDock } from '../../src/components/BottomDock';
import { colors } from '../../src/theme';

export default function TabsLayout() {
  return (
    <Tabs
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.cream },
      }}
      tabBar={(props) => <BottomDock {...props} />}
    >
      <Tabs.Screen name="home" options={{ title: 'Rituals' }} />
      <Tabs.Screen name="rewards" options={{ title: 'Rewards' }} />
      <Tabs.Screen name="settings" options={{ title: 'Together' }} />
    </Tabs>
  );
}
