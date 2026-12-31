import { useColorScheme } from 'react-native';
import type { HabitType, TextScale, ThemePreference } from '@cadence/shared';

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const RADIUS = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

export const FONTS = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

export interface AppTheme {
  isDark: boolean;
  bg: string;
  card: string;
  cardMuted: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  primarySoft: string;
  primaryText: string;
  success: string;
  successBg: string;
  warning: string;
  warningBg: string;
  danger: string;
  dangerBg: string;
  heatColors: [string, string, string, string, string];
  habitAccents: Record<HabitType, { color: string; bg: string }>;
  coursePalette: Array<{ color: string; bg: string }>;
}

const LIGHT: AppTheme = {
  isDark: false,
  bg: '#F8FAFC',
  card: '#FFFFFF',
  cardMuted: '#F1F5F9',
  border: '#E2E8F0',
  text: '#0F172A',
  textMuted: '#64748B',
  primary: '#2563EB',
  primarySoft: 'rgba(37, 99, 235, 0.10)',
  primaryText: '#FFFFFF',
  success: '#10B981',
  successBg: 'rgba(16, 185, 129, 0.12)',
  warning: '#D97706',
  warningBg: 'rgba(217, 119, 6, 0.12)',
  danger: '#DC2626',
  dangerBg: 'rgba(220, 38, 38, 0.10)',
  heatColors: ['#E2E8F0', '#DBEAFE', '#93C5FD', '#3B82F6', '#1D4ED8'],
  habitAccents: {
    walking: { color: '#059669', bg: 'rgba(5, 150, 105, 0.12)' },
    workout: { color: '#EA580C', bg: 'rgba(234, 88, 12, 0.12)' },
    aptitude: { color: '#7C3AED', bg: 'rgba(124, 58, 237, 0.12)' },
    leetcode: { color: '#0284C7', bg: 'rgba(2, 132, 199, 0.12)' },
    custom: { color: '#2563EB', bg: 'rgba(37, 99, 235, 0.12)' },
  },
  coursePalette: [
    { color: '#2563EB', bg: 'rgba(37, 99, 235, 0.12)' },
    { color: '#7C3AED', bg: 'rgba(124, 58, 237, 0.12)' },
    { color: '#059669', bg: 'rgba(5, 150, 105, 0.12)' },
    { color: '#0284C7', bg: 'rgba(2, 132, 199, 0.12)' },
    { color: '#D97706', bg: 'rgba(217, 119, 6, 0.12)' },
  ],
};

const DARK: AppTheme = {
  isDark: true,
  bg: '#0B101B',
  card: '#131C2B',
  cardMuted: '#1B2738',
  border: '#243044',
  text: '#F1F5F9',
  textMuted: '#94A3B8',
  primary: '#4D91FF',
  primarySoft: 'rgba(77, 145, 255, 0.14)',
  primaryText: '#FFFFFF',
  success: '#34D399',
  successBg: 'rgba(52, 211, 153, 0.14)',
  warning: '#FBBF24',
  warningBg: 'rgba(251, 191, 36, 0.14)',
  danger: '#F87171',
  dangerBg: 'rgba(248, 113, 113, 0.14)',
  heatColors: ['#1B2738', '#1E3A5F', '#25589E', '#3B7DE8', '#4D91FF'],
  habitAccents: {
    walking: { color: '#34D399', bg: 'rgba(52, 211, 153, 0.14)' },
    workout: { color: '#FB923C', bg: 'rgba(251, 146, 60, 0.14)' },
    aptitude: { color: '#A78BFA', bg: 'rgba(167, 139, 250, 0.14)' },
    leetcode: { color: '#38BDF8', bg: 'rgba(56, 189, 248, 0.14)' },
    custom: { color: '#4D91FF', bg: 'rgba(77, 145, 255, 0.14)' },
  },
  coursePalette: [
    { color: '#4D91FF', bg: 'rgba(77, 145, 255, 0.14)' },
    { color: '#A78BFA', bg: 'rgba(167, 139, 250, 0.14)' },
    { color: '#34D399', bg: 'rgba(52, 211, 153, 0.14)' },
    { color: '#38BDF8', bg: 'rgba(56, 189, 248, 0.14)' },
    { color: '#FBBF24', bg: 'rgba(251, 191, 36, 0.14)' },
  ],
};

export function useAppTheme(preference: ThemePreference = 'system'): AppTheme {
  const system = useColorScheme();
  const useDark = preference === 'dark' || (preference === 'system' && system === 'dark');
  return useDark ? DARK : LIGHT;
}

export function getTextScaleFactor(scale: TextScale = 'standard'): number {
  if (scale === 'large') return 1.15;
  if (scale === 'xlarge') return 1.3;
  return 1;
}
