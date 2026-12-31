import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FONTS, type AppTheme } from '../theme';
import { ANIMATION_DURATION, triggerLightHaptic, useReducedMotion } from '../utils/motion';

type FontWeightKey = keyof typeof FONTS;

interface AppTextProps extends TextProps {
  weight?: FontWeightKey;
  tabular?: boolean;
}

export function AppText({ weight = 'regular', tabular = false, style, ...rest }: AppTextProps) {
  const baseStyle: TextStyle = {
    fontFamily: FONTS[weight],
    ...(tabular ? { fontVariant: ['tabular-nums'] } : {}),
  };
  return <Text style={[baseStyle, style]} {...rest} />;
}

interface AnimatedProgressBarProps {
  percent: number;
  color: string;
  trackColor: string;
  height?: number;
  style?: StyleProp<ViewStyle>;
}

export function AnimatedProgressBar({
  percent,
  color,
  trackColor,
  height = 5,
  style,
}: AnimatedProgressBarProps) {
  const reducedMotion = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, percent));
  const anim = useRef(new Animated.Value(clamped)).current;

  useEffect(() => {
    if (reducedMotion) {
      anim.setValue(clamped);
      return;
    }
    Animated.timing(anim, {
      toValue: clamped,
      duration: ANIMATION_DURATION,
      useNativeDriver: false,
    }).start();
  }, [anim, clamped, reducedMotion]);

  const widthInterpolated = anim.interpolate({
    inputRange: [0, 100],
    outputRange: ['0%', '100%'],
  });

  return (
    <View
      style={[
        styles.progressTrack,
        { backgroundColor: trackColor, height, borderRadius: height / 2 },
        style,
      ]}
    >
      <Animated.View
        style={[
          styles.progressFill,
          {
            width: widthInterpolated,
            backgroundColor: color,
            borderRadius: height / 2,
          },
        ]}
      />
    </View>
  );
}

interface PressableScaleProps extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle>;
  haptic?: boolean;
  scaleTo?: number;
  children: React.ReactNode;
}

export function PressableScale({
  style,
  haptic = false,
  scaleTo = 0.97,
  onPress,
  onPressIn,
  onPressOut,
  disabled,
  children,
  ...rest
}: PressableScaleProps) {
  const reducedMotion = useReducedMotion();
  const scale = useRef(new Animated.Value(1)).current;

  const animateTo = (val: number) => {
    if (reducedMotion) return;
    Animated.timing(scale, {
      toValue: val,
      duration: 150,
      useNativeDriver: true,
    }).start();
  };

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        {...rest}
        disabled={disabled}
        onPressIn={(e) => {
          animateTo(scaleTo);
          onPressIn?.(e);
        }}
        onPressOut={(e) => {
          animateTo(1);
          onPressOut?.(e);
        }}
        onPress={(e) => {
          if (haptic) triggerLightHaptic(reducedMotion);
          onPress?.(e);
        }}
        style={style}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

const COURSE_ICONS: Array<keyof typeof Ionicons.glyphMap> = [
  'book-outline',
  'code-slash-outline',
  'school-outline',
  'layers-outline',
  'compass-outline',
];

export function getCourseVisual(courseId: string, theme: AppTheme, isDone = false) {
  if (isDone) {
    return {
      icon: 'checkmark-done-outline' as keyof typeof Ionicons.glyphMap,
      color: theme.success,
      bg: theme.successBg,
    };
  }
  let hash = 0;
  for (let i = 0; i < courseId.length; i++) {
    hash = (hash * 31 + courseId.charCodeAt(i)) >>> 0;
  }
  const palette = theme.coursePalette[hash % theme.coursePalette.length];
  const icon = COURSE_ICONS[hash % COURSE_ICONS.length];
  return { icon, color: palette.color, bg: palette.bg };
}

interface CourseBadgeIconProps {
  courseId: string;
  theme: AppTheme;
  isDone?: boolean;
  size?: number;
}

export function CourseBadgeIcon({ courseId, theme, isDone = false, size = 40 }: CourseBadgeIconProps) {
  const { icon, color, bg } = getCourseVisual(courseId, theme, isDone);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.32),
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Ionicons name={icon} size={Math.round(size * 0.5)} color={color} />
    </View>
  );
}

const styles = StyleSheet.create({
  progressTrack: {
    width: '100%',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
  },
});
