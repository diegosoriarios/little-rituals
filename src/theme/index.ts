export const canvasColors = {
  coral: '#FF6E6C',
  sun: '#FFE066',
  mint: '#7ED97D',
  sky: '#5BC0EB',
  lilac: '#B388EB',
} as const;

export type CanvasName = keyof typeof canvasColors | 'cream';

export const colors = {
  canvas: canvasColors,
  canvasCoral: canvasColors.coral,
  canvasSun: canvasColors.sun,
  canvasMint: canvasColors.mint,
  canvasSky: canvasColors.sky,
  canvasLilac: canvasColors.lilac,
  surface: '#FFFFFF',
  cream: '#FFF8EE',
  ink: '#1A1615',
  inkMuted: '#6B5E58',
  onDark: '#FFFFFF',
  rose: '#D6336C',
  roseSoft: '#FCE4EC',
  success: '#25603B',
  successSoft: '#E6F4EA',
  warning: '#9A5B00',
  warningSoft: '#FFF1D6',
  danger: '#B22B3A',
  dangerSoft: '#FDE8EA',
  // Shared aliases used across the app.
  background: '#FFF8EE',
  surfaceMuted: '#FFF8EE',
  accent: '#D6336C',
  accentSoft: '#FCE4EC',
  border: '#1A1615',
  inkOnDark: '#FFFFFF',
} as const;

export const fonts = {
  display: 'Fredoka_700Bold',
  body: 'PlusJakartaSans_500Medium',
  bodySemi: 'PlusJakartaSans_600SemiBold',
  bodyBold: 'PlusJakartaSans_700Bold',
  bodyExtra: 'PlusJakartaSans_800ExtraBold',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

export const radii = {
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  card: 28,
  pill: 999,
} as const;

export const borderWidths = {
  control: 2,
  card: 2.5,
} as const;

export const lips = {
  input: 3,
  hud: 3,
  button: 4,
  cardSmall: 4,
  card: 6,
  pill: 6,
} as const;

export const fontSizes = {
  xs: 11,
  sm: 13,
  md: 15,
  lg: 18,
  xl: 22,
  xxl: 30,
  display: 32,
} as const;
