import React from 'react';
import { Text, View } from 'react-native';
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
  const size = 92;
  const strokeWidth = 9;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Daily progress ${clamped} percent, ${completed} of ${total} items completed`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}
    >
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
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
            stroke={clamped >= 100 ? theme.success : theme.primary}
            strokeWidth={strokeWidth}
            strokeDasharray={`${circumference} ${circumference}`}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            rotation="-90"
            origin={`${size / 2}, ${size / 2}`}
            fill="none"
          />
        </Svg>
        <Text
          style={{
            position: 'absolute',
            fontSize: 18 * scaleFactor,
            fontWeight: '700',
            color: theme.text,
          }}
        >
          {clamped}%
        </Text>
      </View>

      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 17 * scaleFactor, fontWeight: '700', color: theme.text }}>
          {total === 0
            ? 'Nothing scheduled'
            : clamped >= 100
              ? 'All done for today'
              : `${completed} of ${total} completed`}
        </Text>
        <Text style={{ fontSize: 13 * scaleFactor, color: theme.textMuted, marginTop: 4 }}>
          {total === 0
            ? 'Tap + below to add a habit or plan a course.'
            : 'Tap a habit to tick it off, or skip without losing your streak.'}
        </Text>
      </View>
    </View>
  );
}
