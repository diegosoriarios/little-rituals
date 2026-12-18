import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type DimensionValue,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  borderWidths,
  canvasColors,
  colors,
  fontSizes,
  fonts,
  lips,
  radii,
  spacing,
  type CanvasName,
} from '../theme';
import type { IntensityTier } from '../types/domain';

type CardTone = 'surface' | 'cream' | keyof typeof canvasColors;

function canvasBackground(canvas: CanvasName): string {
  return canvas === 'cream' ? colors.cream : colors.canvas[canvas];
}

function toneBackground(tone: CardTone): string {
  if (tone === 'surface') {
    return colors.surface;
  }
  if (tone === 'cream') {
    return colors.cream;
  }
  return colors.canvas[tone];
}

interface PopSurfaceProps {
  children?: ReactNode;
  backgroundColor?: string;
  borderColor?: string;
  borderWidth?: number;
  lip?: number;
  lipColor?: string;
  radius?: number;
  pressed?: boolean;
  style?: StyleProp<ViewStyle>;
  innerStyle?: StyleProp<ViewStyle>;
}

export function PopSurface({
  children,
  backgroundColor = colors.surface,
  borderColor = colors.ink,
  borderWidth = borderWidths.control,
  lip = lips.button,
  lipColor = colors.ink,
  radius = radii.lg,
  pressed = false,
  style,
  innerStyle,
}: PopSurfaceProps) {
  const translateY = pressed ? Math.max(lip - 1, 0) : 0;

  return (
    <View style={[{ paddingBottom: lip }, style]}>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: lip,
          bottom: 0,
          borderRadius: radius,
          backgroundColor: lipColor,
        }}
      />
      <View
        style={[
          {
            backgroundColor,
            borderColor,
            borderWidth,
            borderRadius: radius,
            transform: translateY ? [{ translateY }] : undefined,
          },
          innerStyle,
        ]}
      >
        {children}
      </View>
    </View>
  );
}

interface ScreenProps {
  children: ReactNode;
  canvas?: CanvasName;
  contentStyle?: StyleProp<ViewStyle>;
  dock?: boolean;
}

export function Screen({ children, canvas = 'cream', contentStyle, dock = false }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const backgroundColor = canvasBackground(canvas);
  const bottomPadding = dock ? 104 + Math.max(insets.bottom, 12) : 22;

  return (
    <SafeAreaView
      edges={dock ? ['top', 'left', 'right'] : ['top', 'bottom', 'left', 'right']}
      style={[styles.safeArea, { backgroundColor }]}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={[
            styles.screenContent,
            { paddingBottom: bottomPadding },
            contentStyle,
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Title({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<TextStyle>;
}) {
  return <Text style={[styles.title, style]}>{children}</Text>;
}

export function Subtitle({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<TextStyle>;
}) {
  return <Text style={[styles.subtitle, style]}>{children}</Text>;
}

interface CardProps {
  children: ReactNode;
  tone?: CardTone;
  small?: boolean;
  tilt?: number;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
}

export function Card({
  children,
  tone = 'surface',
  small = false,
  tilt = 0,
  style,
  contentStyle,
}: CardProps) {
  return (
    <PopSurface
      backgroundColor={toneBackground(tone)}
      borderWidth={small ? borderWidths.control : borderWidths.card}
      lip={small ? lips.cardSmall : lips.card}
      radius={small ? radii.lg : radii.card}
      style={[
        styles.cardOuter,
        tilt ? { transform: [{ rotate: `${tilt}deg` }] } : null,
        style,
      ]}
      innerStyle={[small ? styles.cardSmall : styles.card, contentStyle]}
    >
      {children}
    </PopSurface>
  );
}

type FieldProps = TextInputProps & {
  label?: string;
  hideLabel?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
};

export function Field({
  label,
  hideLabel = false,
  containerStyle,
  style,
  onFocus,
  onBlur,
  accessibilityLabel,
  ...props
}: FieldProps) {
  const [focused, setFocused] = useState(false);

  return (
    <View style={[styles.field, containerStyle]}>
      {label && !hideLabel ? <Text style={styles.fieldLabel}>{label}</Text> : null}
      <PopSurface
        backgroundColor={focused ? colors.cream : colors.surface}
        borderWidth={borderWidths.control}
        lip={lips.input}
        radius={radii.md}
        innerStyle={styles.inputInner}
      >
        <TextInput
          accessibilityLabel={accessibilityLabel ?? label}
          placeholderTextColor={colors.inkMuted}
          underlineColorAndroid="transparent"
          {...props}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          style={[styles.input, style]}
        />
      </PopSurface>
    </View>
  );
}

export type ButtonTone =
  | 'primary'
  | 'secondary'
  | 'coral'
  | 'sun'
  | 'mint'
  | 'sky'
  | 'lilac';

const buttonTones: Record<ButtonTone, { background: string; foreground: string }> = {
  primary: { background: colors.ink, foreground: colors.onDark },
  secondary: { background: colors.surface, foreground: colors.ink },
  coral: { background: colors.canvas.coral, foreground: colors.ink },
  sun: { background: colors.canvas.sun, foreground: colors.ink },
  mint: { background: colors.canvas.mint, foreground: colors.ink },
  sky: { background: colors.canvas.sky, foreground: colors.ink },
  lilac: { background: colors.canvas.lilac, foreground: colors.ink },
};

interface ButtonProps {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  tone?: ButtonTone;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  label,
  onPress,
  loading = false,
  disabled = false,
  tone = 'primary',
  small = false,
  style,
}: ButtonProps) {
  const isDisabled = disabled || loading;
  const palette = buttonTones[tone];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      style={style}
    >
      {({ pressed }) => (
        <PopSurface
          backgroundColor={palette.background}
          lip={lips.button}
          pressed={pressed && !isDisabled}
          radius={radii.pill}
          innerStyle={[
            styles.buttonInner,
            small && styles.buttonInnerSmall,
            isDisabled && styles.disabled,
          ]}
        >
          {loading ? (
            <ActivityIndicator color={palette.foreground} size="small" />
          ) : (
            <Text
              style={[
                styles.buttonLabel,
                small && styles.buttonLabelSmall,
                { color: palette.foreground },
              ]}
            >
              {label}
            </Text>
          )}
        </PopSurface>
      )}
    </Pressable>
  );
}

export function InlineError({ message }: { message: string | null }) {
  if (!message) {
    return null;
  }

  return (
    <View style={styles.errorBox}>
      <Text style={styles.errorText}>{message}</Text>
    </View>
  );
}

export function Banner({
  message,
  tone = 'success',
}: {
  message: string | null;
  tone?: 'success' | 'warning' | 'danger';
}) {
  if (!message) {
    return null;
  }

  const soft = {
    success: colors.successSoft,
    warning: colors.warningSoft,
    danger: colors.dangerSoft,
  }[tone];

  return (
    <View style={[styles.banner, { backgroundColor: soft }]}>
      <Text style={styles.bannerText}>{message}</Text>
    </View>
  );
}

export function Badge({
  label,
  background = colors.surface,
  color = colors.ink,
  style,
}: {
  label: string;
  background?: string;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.badge, { backgroundColor: background }, style]}>
      <Text style={[styles.badgeLabel, { color }]}>{label}</Text>
    </View>
  );
}

export function HudPill({
  label,
  background = colors.surface,
  style,
}: {
  label: string;
  background?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <PopSurface
      backgroundColor={background}
      lip={lips.hud}
      radius={radii.pill}
      style={style}
      innerStyle={styles.hudInner}
    >
      <Text style={styles.hudLabel}>{label}</Text>
    </PopSurface>
  );
}

const intensityMeta: Record<
  IntensityTier,
  { label: string; icon: string; background: string }
> = {
  funny: { label: 'Funny', icon: '☺', background: colors.canvas.mint },
  cute: { label: 'Cute', icon: '💌', background: colors.canvas.coral },
  sexy: { label: 'Sexy', icon: '💋', background: colors.canvas.sky },
  verySexy: { label: 'Very sexy', icon: '🔥', background: colors.canvas.lilac },
};

export function intensityLabel(tier: IntensityTier): string {
  return intensityMeta[tier].label;
}

export function intensityBackground(tier: IntensityTier): string {
  return intensityMeta[tier].background;
}

const intensitySoftBadge: Record<IntensityTier, { background: string; color: string }> = {
  funny: { background: colors.successSoft, color: colors.success },
  cute: { background: colors.roseSoft, color: colors.rose },
  sexy: { background: '#DFF4FC', color: '#0E5A78' },
  verySexy: { background: '#F0E7FC', color: '#4B2380' },
};

export function intensityBadgeColors(tier: IntensityTier): {
  background: string;
  color: string;
} {
  return intensitySoftBadge[tier];
}

export function IntensityPill({
  tier,
  selected,
  onPress,
  disabled = false,
  style,
}: {
  tier: IntensityTier;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const meta = intensityMeta[tier];

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={meta.label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={style}
    >
      {({ pressed }) => (
        <PopSurface
          backgroundColor={meta.background}
          borderWidth={borderWidths.card}
          lip={lips.pill}
          pressed={pressed && !disabled}
          radius={radii.pill}
          innerStyle={[styles.intensityPill, disabled && styles.disabled]}
        >
          <Text style={styles.intensityPillText}>
            {meta.icon} {meta.label}
            {selected ? ' ✓' : ''}
          </Text>
        </PopSurface>
      )}
    </Pressable>
  );
}

interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  disabled = false,
}: {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <PopSurface
      backgroundColor={colors.surface}
      lip={lips.hud}
      radius={radii.pill}
      style={styles.segmentOuter}
      innerStyle={styles.segmentInner}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected, disabled }}
            disabled={disabled}
            onPress={() => onChange(option.value)}
            style={[styles.segmentItem, selected && styles.segmentItemActive]}
          >
            <Text style={[styles.segmentLabel, selected && styles.segmentLabelActive]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </PopSurface>
  );
}

export function Chip({
  label,
  background = colors.surface,
  color = colors.ink,
  onPress,
  disabled = false,
  selected,
  accessibilityLabel,
  style,
}: {
  label: string;
  background?: string;
  color?: string;
  onPress?: () => void;
  disabled?: boolean;
  selected?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const chipStyle = [
    styles.chip,
    { backgroundColor: background },
    selected && styles.chipSelected,
    disabled && styles.disabled,
    style,
  ];
  const labelNode = (
    <Text style={[styles.chipLabel, { color }]} numberOfLines={2}>
      {label}
    </Text>
  );

  if (!onPress) {
    return <View style={chipStyle}>{labelNode}</View>;
  }

  return (
    <Pressable
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [chipStyle, pressed && !disabled && styles.chipPressed]}
    >
      {labelNode}
    </Pressable>
  );
}

export function ProgressBar({ value, max }: { value: number; max: number }) {
  const percent = max <= 0 ? 0 : Math.min(100, Math.max(0, (value / max) * 100));
  const width = `${percent}%` as DimensionValue;

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max, now: Math.min(value, max) }}
      style={styles.progressTrack}
    >
      <View style={[styles.progressFill, { width }]} />
    </View>
  );
}

export function FannedCards() {
  return (
    <View style={styles.fan}>
      <PopSurface
        backgroundColor={colors.canvas.sun}
        borderWidth={borderWidths.card}
        lip={5}
        radius={radii.lg}
        style={[styles.fanCard, styles.fanCardLeft]}
        innerStyle={styles.fanCardInner}
      >
        <Text style={styles.fanKicker}>☺ Funny</Text>
        <Text style={styles.fanText}>2-min kitchen dance</Text>
      </PopSurface>
      <PopSurface
        backgroundColor={colors.surface}
        borderWidth={borderWidths.card}
        lip={5}
        radius={radii.lg}
        style={[styles.fanCard, styles.fanCardRight]}
        innerStyle={styles.fanCardInner}
      >
        <View style={styles.fanRow}>
          <Text style={[styles.fanKicker, { color: colors.rose }]}>♥ Cute</Text>
          <Text style={styles.fanEmoji}>💌</Text>
        </View>
        <Text style={styles.fanText}>Leave a sweet note</Text>
      </PopSurface>
    </View>
  );
}

export function LoadingScreen({
  label = 'Loading',
  canvas = 'cream',
}: {
  label?: string;
  canvas?: CanvasName;
}) {
  return (
    <SafeAreaView style={[styles.loadingContainer, { backgroundColor: canvasBackground(canvas) }]}>
      <ActivityIndicator color={colors.ink} size="large" />
      <Text style={styles.loadingLabel}>{label}</Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  screenContent: {
    alignSelf: 'center',
    flexGrow: 1,
    maxWidth: 520,
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 22,
    width: '100%',
  },
  title: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: fontSizes.display,
    letterSpacing: -0.6,
    lineHeight: 34,
    marginBottom: spacing.sm,
    maxWidth: 360,
  },
  subtitle: {
    color: colors.ink,
    fontFamily: fonts.bodySemi,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 18,
    maxWidth: 360,
    opacity: 0.88,
  },
  cardOuter: {
    marginBottom: 14,
  },
  card: {
    padding: 20,
  },
  cardSmall: {
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  field: {
    marginBottom: 14,
  },
  fieldLabel: {
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    fontSize: 12,
    letterSpacing: 0.1,
    marginBottom: 6,
    marginLeft: 2,
  },
  inputInner: {
    minHeight: 50,
  },
  input: {
    color: colors.ink,
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    minHeight: 50,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  buttonInner: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  buttonInnerSmall: {
    minHeight: 44,
    paddingHorizontal: 14,
  },
  buttonLabel: {
    fontFamily: fonts.bodyExtra,
    fontSize: 14,
    letterSpacing: -0.1,
    textAlign: 'center',
  },
  buttonLabelSmall: {
    fontSize: 12,
  },
  disabled: {
    opacity: 0.45,
  },
  errorBox: {
    backgroundColor: colors.surface,
    borderColor: colors.danger,
    borderRadius: 14,
    borderWidth: borderWidths.control,
    marginBottom: spacing.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorText: {
    color: colors.danger,
    fontFamily: fonts.bodyBold,
    fontSize: 12.5,
    lineHeight: 18,
  },
  banner: {
    borderColor: colors.ink,
    borderRadius: 16,
    borderWidth: borderWidths.control,
    marginBottom: spacing.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  bannerText: {
    color: colors.ink,
    fontFamily: fonts.bodyBold,
    fontSize: 12.5,
    lineHeight: 18,
  },
  badge: {
    alignSelf: 'flex-start',
    borderColor: colors.ink,
    borderRadius: radii.pill,
    borderWidth: borderWidths.control,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeLabel: {
    fontFamily: fonts.bodyExtra,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  hudInner: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  hudLabel: {
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    fontSize: 13,
  },
  intensityPill: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 58,
    paddingHorizontal: 26,
    paddingVertical: 13,
  },
  intensityPillText: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 20,
    letterSpacing: -0.3,
  },
  segmentOuter: {
    marginBottom: spacing.md,
  },
  segmentInner: {
    flexDirection: 'row',
    gap: 4,
    padding: 4,
  },
  segmentItem: {
    alignItems: 'center',
    borderColor: 'transparent',
    borderRadius: radii.pill,
    borderWidth: 1.5,
    flex: 1,
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 6,
    paddingVertical: 8,
  },
  segmentItemActive: {
    backgroundColor: colors.canvas.sun,
    borderColor: colors.ink,
  },
  segmentLabel: {
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    fontSize: 12,
    opacity: 0.65,
  },
  segmentLabelActive: {
    opacity: 1,
  },
  chip: {
    alignSelf: 'flex-start',
    borderColor: colors.ink,
    borderRadius: radii.pill,
    borderWidth: borderWidths.control,
    maxWidth: '100%',
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  chipSelected: {
    borderWidth: borderWidths.card,
  },
  chipPressed: {
    opacity: 0.75,
  },
  chipLabel: {
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    lineHeight: 16,
  },
  progressTrack: {
    backgroundColor: colors.surface,
    borderColor: colors.ink,
    borderRadius: radii.pill,
    borderWidth: borderWidths.control,
    height: 12,
    overflow: 'hidden',
    width: '100%',
  },
  progressFill: {
    backgroundColor: colors.canvas.coral,
    borderRadius: radii.pill,
    height: '100%',
  },
  fan: {
    alignItems: 'center',
    height: 194,
    justifyContent: 'center',
    marginBottom: spacing.sm,
    position: 'relative',
  },
  fanCard: {
    left: '50%',
    marginLeft: -95,
    position: 'absolute',
    top: 30,
    width: 190,
  },
  fanCardLeft: {
    transform: [{ translateX: -42 }, { rotate: '-9deg' }],
    zIndex: 1,
  },
  fanCardRight: {
    transform: [{ translateX: 42 }, { translateY: 14 }, { rotate: '6deg' }],
    zIndex: 2,
  },
  fanCardInner: {
    height: 120,
    justifyContent: 'space-between',
    padding: 14,
    width: 190,
  },
  fanRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  fanKicker: {
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    fontSize: 11,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  fanEmoji: {
    fontSize: 16,
  },
  fanText: {
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    fontSize: 17,
    lineHeight: 19,
  },
  loadingContainer: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  loadingLabel: {
    color: colors.ink,
    fontFamily: fonts.bodyBold,
    fontSize: 13,
    marginTop: spacing.md,
  },
});
