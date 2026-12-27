import { useColorScheme } from 'react-native';
import type { TextScale, ThemePreference } from '@cadence/shared';

export interface AppTheme {
  isDark: boolean;
  bg: string;
  card: string;
  cardMuted: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  primaryText: string;
  success: string;
  successBg: string;
  warning: string;
  warningBg: string;
  danger: string;
  dangerBg: string;
  heatColors: [string, string, string, string, string];
}

const LIGHT: AppTheme = {
  isDark: false,
  bg: '#F8FAFC',
  card: '#FFFFFF',
  cardMuted: '#F1F5F9',
  border: '#E2E8F0',
  text: '#0F172A',
  textMuted: '#475569',
  primary: '#2563EB',
  primaryText: '#FFFFFF',
  success: '#16A34A',
  successBg: '#DCFCE7',
  warning: '#D97706',
  warningBg: '#FEF3C7',
  danger: '#DC2626',
  dangerBg: '#FEE2E2',
  heatColors: ['#E2E8F0', '#BFDBFE', '#60A5FA', '#2563EB', '#1D4ED8'],
};

const DARK: AppTheme = {
  isDark: true,
  bg: '#0B1120',
  card: '#111827',
  cardMuted: '#1E293B',
  border: '#334155',
  text: '#F8FAFC',
  textMuted: '#94A3B8',
  primary: '#3B82F6',
  primaryText: '#FFFFFF',
  success: '#22C55E',
  successBg: '#14532D',
  warning: '#F59E0B',
  warningBg: '#451A03',
  danger: '#EF4444',
  dangerBg: '#450A0A',
  heatColors: ['#1E293B', '#1E3A8A', '#1D4ED8', '#3B82F6', '#60A5FA'],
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
