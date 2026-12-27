import { useColorScheme } from 'react-native';
import type { HabitType, TextScale, ThemePreference } from '@cadence/shared';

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
}

const LIGHT: AppTheme = {
  isDark: false,
  bg: '#F4F6FB',
  card: '#FFFFFF',
  cardMuted: '#EEF2F8',
  border: '#E2E8F0',
  text: '#0F172A',
  textMuted: '#64748B',
  primary: '#2563EB',
  primarySoft: '#DBEAFE',
  primaryText: '#FFFFFF',
  success: '#16A34A',
  successBg: '#DCFCE7',
  warning: '#D97706',
  warningBg: '#FEF3C7',
  danger: '#DC2626',
  dangerBg: '#FEE2E2',
  heatColors: ['#E2E8F0', '#BFDBFE', '#60A5FA', '#2563EB', '#1D4ED8'],
  habitAccents: {
    walking: { color: '#059669', bg: '#D1FAE5' },
    workout: { color: '#EA580C', bg: '#FFEDD5' },
    aptitude: { color: '#7C3AED', bg: '#EDE9FE' },
    leetcode: { color: '#0284C7', bg: '#E0F2FE' },
    custom: { color: '#2563EB', bg: '#DBEAFE' },
  },
};

const DARK: AppTheme = {
  isDark: true,
  bg: '#090E1A',
  card: '#111827',
  cardMuted: '#1E293B',
  border: '#263244',
  text: '#F8FAFC',
  textMuted: '#94A3B8',
  primary: '#3B82F6',
  primarySoft: '#1E3A8A',
  primaryText: '#FFFFFF',
  success: '#22C55E',
  successBg: '#14532D',
  warning: '#F59E0B',
  warningBg: '#451A03',
  danger: '#EF4444',
  dangerBg: '#450A0A',
  heatColors: ['#1E293B', '#1E3A8A', '#1D4ED8', '#3B82F6', '#60A5FA'],
  habitAccents: {
    walking: { color: '#34D399', bg: '#064E3B' },
    workout: { color: '#FB923C', bg: '#431407' },
    aptitude: { color: '#A78BFA', bg: '#2E1065' },
    leetcode: { color: '#38BDF8', bg: '#0C4A6E' },
    custom: { color: '#60A5FA', bg: '#1E3A8A' },
  },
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
