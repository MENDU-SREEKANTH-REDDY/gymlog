export interface ColorPalette {
  mode: 'dark' | 'light';
  bg: string;
  surface: string;
  surfaceElevated: string;
  surfacePressed: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primaryText: string;
  positive: string;
  positiveBg: string;
  warning: string;
  warningBg: string;
  danger: string;
  dangerBg: string;
  info: string;
  infoBg: string;
  tabBarBg: string;
  overlay: string;
}

export const DARK_PALETTE: ColorPalette = {
  mode: 'dark',
  bg: '#09090B',
  surface: '#121215',
  surfaceElevated: '#1A1A1F',
  surfacePressed: '#222228',
  border: '#25252C',
  borderStrong: '#34343D',
  text: '#F5F5F7',
  textSecondary: '#A8A8B3',
  textMuted: '#6E6E7A',
  primary: '#F5F5F7',
  primaryText: '#09090B',
  positive: '#22C55E',
  positiveBg: 'rgba(34, 197, 94, 0.12)',
  warning: '#F59E0B',
  warningBg: 'rgba(245, 158, 11, 0.12)',
  danger: '#EF4444',
  dangerBg: 'rgba(239, 68, 68, 0.12)',
  info: '#94A3B8',
  infoBg: 'rgba(148, 163, 184, 0.12)',
  tabBarBg: '#0D0D10',
  overlay: 'rgba(0, 0, 0, 0.72)',
};

export const LIGHT_PALETTE: ColorPalette = {
  mode: 'light',
  bg: '#F6F6F8',
  surface: '#FFFFFF',
  surfaceElevated: '#EEEEF1',
  surfacePressed: '#E4E4E8',
  border: '#E4E4E9',
  borderStrong: '#D0D0D8',
  text: '#09090B',
  textSecondary: '#52525B',
  textMuted: '#888894',
  primary: '#111114',
  primaryText: '#FFFFFF',
  positive: '#16A34A',
  positiveBg: 'rgba(22, 163, 74, 0.10)',
  warning: '#D97706',
  warningBg: 'rgba(217, 119, 6, 0.10)',
  danger: '#DC2626',
  dangerBg: 'rgba(220, 38, 38, 0.10)',
  info: '#475569',
  infoBg: 'rgba(71, 85, 105, 0.10)',
  tabBarBg: '#FFFFFF',
  overlay: 'rgba(9, 9, 11, 0.55)',
};

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const RADII = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

export const TYPOGRAPHY = {
  display: { fontSize: 28, fontWeight: '700' as const, letterSpacing: -0.6 },
  title: { fontSize: 22, fontWeight: '700' as const, letterSpacing: -0.4 },
  heading: { fontSize: 17, fontWeight: '600' as const, letterSpacing: -0.2 },
  body: { fontSize: 15, fontWeight: '400' as const },
  bodyMedium: { fontSize: 15, fontWeight: '500' as const },
  bodySemi: { fontSize: 15, fontWeight: '600' as const },
  caption: { fontSize: 13, fontWeight: '400' as const },
  captionMedium: { fontSize: 13, fontWeight: '500' as const },
  micro: { fontSize: 11, fontWeight: '600' as const, letterSpacing: 0.4 },
} as const;
