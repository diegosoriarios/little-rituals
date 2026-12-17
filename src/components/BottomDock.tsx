import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { BottomTabBarProps } from 'expo-router/js-tabs';

import { colors, fonts, lips, radii } from '../theme';
import { PopSurface } from './ui';

const tabMeta: Record<string, { icon: string; label: string }> = {
  home: { icon: '♥', label: 'Rituals' },
  rewards: { icon: '★', label: 'Rewards' },
  settings: { icon: '◎', label: 'Together' },
};

export function BottomDock({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 12) }]}
    >
      <PopSurface
        backgroundColor={colors.surface}
        lip={lips.cardSmall}
        radius={radii.pill}
        style={styles.dockOuter}
        innerStyle={styles.dockInner}
      >
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const meta = tabMeta[route.name] ?? { icon: '●', label: route.name };
          const options = descriptors[route.key].options;

          const onPress = () => {
            const event = emitter.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });

            if (!focused && !event.defaultPrevented) {
              navigateToTab(route.key);
            }
          };

          const onLongPress = () => {
            emitter.emit({
              type: 'tabLongPress',
              target: route.key,
            });
          };

          return (
            <Pressable
              key={route.key}
              accessibilityLabel={options.tabBarAccessibilityLabel ?? meta.label}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              onLongPress={onLongPress}
              onPress={onPress}
              style={styles.item}
            >
              <View style={[styles.itemInner, focused && styles.itemInnerActive]}>
                <Text
                  numberOfLines={1}
                  style={[styles.label, focused && styles.labelActive]}
                >
                  {meta.icon} {meta.label}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </PopSurface>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    bottom: 0,
    left: 0,
    paddingHorizontal: 20,
    paddingTop: 8,
    position: 'absolute',
    right: 0,
    zIndex: 10,
  },
  dockOuter: {
    maxWidth: 520,
    width: '100%',
  },
  dockInner: {
    flexDirection: 'row',
    gap: 4,
    padding: 4,
  },
  item: {
    flex: 1,
  },
  itemInner: {
    alignItems: 'center',
    borderRadius: radii.pill,
    justifyContent: 'center',
    minHeight: 42,
    paddingHorizontal: 4,
    paddingVertical: 9,
  },
  itemInnerActive: {
    backgroundColor: colors.ink,
  },
  label: {
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    fontSize: 12,
    opacity: 0.72,
    textAlign: 'center',
  },
  labelActive: {
    color: colors.onDark,
    opacity: 1,
  },
});
