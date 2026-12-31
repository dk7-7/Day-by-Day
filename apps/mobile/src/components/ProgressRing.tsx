import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import { RADIUS, SPACING, type AppTheme } from '../theme';
import { ANIMATION_DURATION, useReducedMotion } from '../utils/motion';
import { AppText } from './ui';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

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
  const reducedMotion = useReducedMotion();
  const size = 100;
  const strokeWidth = 9;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));

  const animPercent = useRef(new Animated.Value(clamped)).current;

  useEffect(() => {
    if (reducedMotion) {
      animPercent.setValue(clamped);
      return;
    }
    Animated.timing(animPercent, {
      toValue: clamped,
      duration: ANIMATION_DURATION + 20,
      useNativeDriver: false,
    }).start();
  }, [animPercent, clamped, reducedMotion]);

  const animatedOffset = animPercent.interpolate({
    inputRange: [0, 100],
    outputRange: [circumference, 0],
  });

  const isDone = clamped >= 100 && total > 0;
  const badgeText =
    total === 0 ? 'Ready' : isDone ? 'Complete' : clamped >= 50 ? 'On track' : 'In progress';
  const badgeBg = isDone ? theme.successBg : theme.primarySoft;
  const badgeColor = isDone ? theme.success : theme.primary;

  const gradStart = isDone ? theme.success : theme.primary;
  const gradEnd = isDone
    ? theme.isDark
      ? '#6EE7B7'
      : '#34D399'
    : theme.isDark
      ? '#82B1FF'
      : '#60A5FA';

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Daily progress ${clamped} percent, ${completed} of ${total} items completed`}
      style={styles.row}
    >
      <View style={[styles.ringWrap, { width: size, height: size }]}>
        <Svg width={size} height={size}>
          <Defs>
            <LinearGradient id="cadenceRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor={gradStart} />
              <Stop offset="100%" stopColor={gradEnd} />
            </LinearGradient>
          </Defs>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={theme.cardMuted}
            strokeWidth={strokeWidth}
            fill="none"
          />
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="url(#cadenceRingGrad)"
            strokeWidth={strokeWidth}
            strokeDasharray={`${circumference} ${circumference}`}
            strokeDashoffset={animatedOffset}
            strokeLinecap="round"
            rotation="-90"
            origin={`${size / 2}, ${size / 2}`}
            fill="none"
          />
        </Svg>
        <View style={styles.centerText}>
          <AppText
            weight="bold"
            tabular
            style={{ fontSize: 21 * scaleFactor, color: theme.text }}
          >
            {clamped}%
          </AppText>
        </View>
      </View>

      <View style={styles.infoCol}>
        <View style={[styles.pill, { backgroundColor: badgeBg }]}>
          <AppText weight="semibold" style={{ fontSize: 11 * scaleFactor, color: badgeColor }}>
            {badgeText}
          </AppText>
        </View>
        <AppText
          weight="semibold"
          tabular
          style={{ fontSize: 18 * scaleFactor, color: theme.text, marginTop: SPACING.xs + 2 }}
        >
          {total === 0
            ? 'Nothing scheduled'
            : isDone
              ? 'All done for today'
              : `${completed} of ${total} completed`}
        </AppText>
        <AppText
          weight="regular"
          style={{
            fontSize: 13 * scaleFactor,
            color: theme.textMuted,
            marginTop: 2,
            lineHeight: 18 * scaleFactor,
          }}
        >
          {total === 0
            ? 'Tap + to add a habit or course.'
            : `${Math.max(0, total - completed)} remaining today`}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  ringWrap: { alignItems: 'center', justifyContent: 'center' },
  centerText: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  infoCol: { flex: 1 },
  pill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
  },
});
