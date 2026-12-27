import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import type { AppTheme } from '../theme';

interface ProgressRingProps {
  percent: number;
  completed: number;
  total: number;
  theme: AppTheme;
  scaleFactor?: number;
}

export function ProgressRing({
  percent,
  completed,
  total,
  theme,
  scaleFactor = 1,
}: ProgressRingProps) {
  const size = 104;
  const strokeWidth = 10;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  const badgeText =
    total === 0 ? 'Ready' : clamped >= 100 ? 'Complete' : clamped >= 50 ? 'Halfway+' : 'In progress';
  const badgeBg = clamped >= 100 && total > 0 ? theme.successBg : theme.primarySoft;
  const badgeColor = clamped >= 100 && total > 0 ? theme.success : theme.primary;

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Daily progress ${clamped} percent, ${completed} of ${total} items completed`}
      style={styles.row}
    >
      <View style={[styles.ringWrap, { width: size, height: size }]}>
        <Svg width={size} height={size}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={theme.cardMuted}
            strokeWidth={strokeWidth}
            fill="none"
          />
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={clamped >= 100 && total > 0 ? theme.success : theme.primary}
            strokeWidth={strokeWidth}
            strokeDasharray={`${circumference} ${circumference}`}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            rotation="-90"
            origin={`${size / 2}, ${size / 2}`}
            fill="none"
          />
        </Svg>
        <View style={styles.centerText}>
          <Text style={{ fontSize: 21 * scaleFactor, fontWeight: '800', color: theme.text }}>
            {clamped}%
          </Text>
        </View>
      </View>

      <View style={styles.infoCol}>
        <View style={[styles.pill, { backgroundColor: badgeBg }]}>
          <Text style={{ fontSize: 11 * scaleFactor, fontWeight: '700', color: badgeColor }}>
            {badgeText}
          </Text>
        </View>
        <Text style={{ fontSize: 18 * scaleFactor, fontWeight: '800', color: theme.text, marginTop: 6 }}>
          {total === 0
            ? 'Nothing scheduled'
            : clamped >= 100
              ? 'All done for today!'
              : `${completed} of ${total} completed`}
        </Text>
        <Text style={{ fontSize: 13 * scaleFactor, color: theme.textMuted, marginTop: 4, lineHeight: 18 }}>
          {total === 0
            ? 'Tap + below to add a habit or create a course.'
            : 'Tap to tick off, or skip without breaking your streak.'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  ringWrap: { alignItems: 'center', justifyContent: 'center' },
  centerText: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  infoCol: { flex: 1 },
  pill: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
});
