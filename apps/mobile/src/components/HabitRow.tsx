import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Switch, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  computeWalkingProgressPercent,
  formatNumber,
  getHabitLogProgressPercent,
  type Habit,
  type HabitLog,
  type HabitType,
  type LogSource,
} from '@cadence/shared';
import { RADIUS, SPACING, type AppTheme } from '../theme';
import { triggerLightHaptic, useReducedMotion } from '../utils/motion';
import { AnimatedProgressBar, AppText, PressableScale } from './ui';

const HABIT_ICONS: Record<HabitType, keyof typeof Ionicons.glyphMap> = {
  walking: 'footsteps-outline',
  workout: 'barbell-outline',
  aptitude: 'bulb-outline',
  leetcode: 'code-slash-outline',
  custom: 'sparkles-outline',
};

interface HabitRowProps {
  habit: Habit;
  log?: HabitLog;
  isPast: boolean;
  isFuture: boolean;
  theme: AppTheme;
  scaleFactor: number;
  onCompleted: () => void;
  onPartial: () => void;
  onSkip: () => void;
  onEdit: () => void;
  stepTrackingEnabled?: boolean;
  activeStepSource?: LogSource | null;
  onToggleStepTracking?: (enabled: boolean) => void;
  onResetSteps?: () => void;
}

function formatStepSourceLabel(source?: LogSource | null): string {
  if (source === 'health_connect') return 'Health Connect · counts in background';
  if (source === 'pedometer') return 'Phone step counter · counts in background';
  if (source === 'accelerometer') return 'Accelerometer · active while app is open';
  return 'Step tracking off';
}

export function HabitRow({
  habit,
  log,
  isPast,
  isFuture,
  theme,
  scaleFactor,
  onCompleted,
  onPartial,
  onSkip,
  onEdit,
  stepTrackingEnabled,
  activeStepSource,
  onToggleStepTracking,
  onResetSteps,
}: HabitRowProps) {
  const reducedMotion = useReducedMotion();
  const isWalking = habit.type === 'walking';
  const status = log?.status ?? (isPast ? 'missed' : 'pending');
  const isCompleted = status === 'completed';
  const isPartial = status === 'partial';
  const isSkipped = status === 'skipped';
  const isMissed = status === 'missed';
  const isEditable = !isPast && !isFuture;
  const currentSteps = log?.value ?? 0;
  const progressPercent = isWalking
    ? computeWalkingProgressPercent(currentSteps, habit.target)
    : getHabitLogProgressPercent(status);
  const accent = theme.habitAccents[habit.type] ?? theme.habitAccents.custom;

  const checkScale = useRef(new Animated.Value(1)).current;
  const prevCompleted = useRef(isCompleted);

  useEffect(() => {
    if (isCompleted && !prevCompleted.current && !reducedMotion) {
      checkScale.setValue(0.82);
      Animated.spring(checkScale, {
        toValue: 1,
        friction: 6,
        tension: 140,
        useNativeDriver: true,
      }).start();
    }
    prevCompleted.current = isCompleted;
  }, [checkScale, isCompleted, reducedMotion]);

  const statusLabel = isCompleted
    ? 'Completed'
    : isPartial
      ? 'Partial'
      : isSkipped
        ? 'Skipped'
        : isMissed
          ? 'Missed'
          : isFuture
            ? 'Scheduled'
            : 'Pending';

  const statusBg = isCompleted
    ? theme.successBg
    : isPartial
      ? theme.warningBg
      : theme.cardMuted;

  const statusColor = isCompleted
    ? theme.success
    : isPartial
      ? theme.warning
      : theme.textMuted;

  const progressColor = isCompleted
    ? theme.success
    : isPartial
      ? theme.warning
      : isWalking
        ? theme.primary
        : accent.color;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.card,
          borderColor: theme.border,
          opacity: isSkipped || isPast ? 0.78 : 1,
        },
      ]}
    >
      <View style={styles.topRow}>
        <Pressable
          onPress={
            isEditable && !isWalking
              ? () => {
                  triggerLightHaptic(reducedMotion);
                  onCompleted();
                }
              : undefined
          }
          disabled={!isEditable || isWalking}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: isCompleted, disabled: !isEditable || isWalking }}
          accessibilityLabel={`${habit.name}, target ${habit.target} ${habit.unit}, status ${statusLabel}`}
          style={[
            styles.iconTouch,
            {
              backgroundColor: isCompleted
                ? theme.successBg
                : isPartial
                  ? theme.warningBg
                  : isSkipped
                    ? theme.cardMuted
                    : accent.bg,
            },
          ]}
        >
          <Animated.View style={{ transform: [{ scale: checkScale }] }}>
            {isCompleted ? (
              <Ionicons name="checkmark" size={22} color={theme.success} />
            ) : isPartial ? (
              <Ionicons name="pie-chart-outline" size={20} color={theme.warning} />
            ) : isSkipped ? (
              <Ionicons name="remove" size={20} color={theme.textMuted} />
            ) : isMissed ? (
              <Ionicons name="close-outline" size={20} color={theme.textMuted} />
            ) : (
              <Ionicons name={HABIT_ICONS[habit.type]} size={20} color={accent.color} />
            )}
          </Animated.View>
        </Pressable>

        <Pressable onPress={onEdit} style={styles.titleArea} accessibilityLabel={`Edit ${habit.name}`}>
          <View style={styles.headerLine}>
            <AppText
              weight="semibold"
              numberOfLines={1}
              style={{
                flex: 1,
                fontSize: 16 * scaleFactor,
                color: theme.text,
                textDecorationLine: isCompleted ? 'line-through' : 'none',
              }}
            >
              {habit.name}
            </AppText>
            <View style={[styles.badge, { backgroundColor: statusBg }]}>
              <AppText weight="semibold" style={{ fontSize: 11 * scaleFactor, color: statusColor }}>
                {statusLabel}
              </AppText>
            </View>
            {isPast ? (
              <View style={[styles.badge, styles.lockBadge, { backgroundColor: theme.cardMuted }]}>
                <Ionicons name="lock-closed-outline" size={11} color={theme.textMuted} />
              </View>
            ) : null}
          </View>

          {isWalking ? (
            <View style={styles.walkingStatRow}>
              <AppText weight="bold" tabular style={{ fontSize: 22 * scaleFactor, color: theme.text }}>
                {formatNumber(currentSteps)}
              </AppText>
              <AppText
                weight="regular"
                tabular
                style={{ fontSize: 13 * scaleFactor, color: theme.textMuted }}
              >
                / {formatNumber(habit.target)} {habit.unit}
              </AppText>
            </View>
          ) : (
            <AppText
              weight="regular"
              tabular
              style={{ fontSize: 13 * scaleFactor, color: theme.textMuted }}
            >
              Target: {formatNumber(habit.target)} {habit.unit}
            </AppText>
          )}

          <AnimatedProgressBar
            percent={progressPercent}
            color={progressColor}
            trackColor={theme.cardMuted}
            height={isWalking ? 6 : 4}
            style={{ marginTop: 4 }}
          />

          {isWalking ? (
            <AppText
              weight="regular"
              style={{ fontSize: 12 * scaleFactor, color: theme.textMuted, marginTop: 2 }}
            >
              {formatStepSourceLabel(
                stepTrackingEnabled ? (activeStepSource ?? log?.source) : log?.value ? log.source : null,
              )}
            </AppText>
          ) : null}
        </Pressable>
      </View>

      {isEditable && isWalking ? (
        <View style={styles.walkingControls}>
          <View style={[styles.trackingToggleRow, { backgroundColor: theme.cardMuted }]}>
            <AppText weight="medium" style={{ fontSize: 13 * scaleFactor, color: theme.text }}>
              Step tracking
            </AppText>
            <Switch
              value={Boolean(stepTrackingEnabled) && !isSkipped}
              disabled={isSkipped}
              onValueChange={(val) => onToggleStepTracking?.(val)}
              trackColor={{ false: theme.border, true: theme.primarySoft }}
              thumbColor={Boolean(stepTrackingEnabled) && !isSkipped ? theme.primary : theme.textMuted}
              accessibilityLabel={`Step tracking for ${habit.name}`}
            />
          </View>
          <View style={styles.walkingSecondaryActions}>
            {onResetSteps ? (
              <PressableScale
                haptic
                onPress={onResetSteps}
                accessibilityRole="button"
                accessibilityLabel="Reset today's steps"
                style={[styles.subtleActionBtn, { backgroundColor: theme.cardMuted }]}
              >
                <Ionicons name="refresh-outline" size={15} color={theme.textMuted} />
                <AppText weight="medium" style={{ fontSize: 12 * scaleFactor, color: theme.textMuted }}>
                  Reset steps
                </AppText>
              </PressableScale>
            ) : null}
            <PressableScale
              haptic
              onPress={onSkip}
              accessibilityRole="button"
              accessibilityState={{ selected: isSkipped }}
              accessibilityLabel={`Skip ${habit.name}`}
              style={[
                styles.subtleActionBtn,
                { backgroundColor: isSkipped ? theme.primarySoft : theme.cardMuted },
              ]}
            >
              <AppText
                weight="semibold"
                style={{
                  fontSize: 12 * scaleFactor,
                  color: isSkipped ? theme.primary : theme.textMuted,
                }}
              >
                {isSkipped ? 'Skipped' : 'Skip'}
              </AppText>
            </PressableScale>
          </View>
        </View>
      ) : isEditable ? (
        <View style={styles.actionsRow}>
          <View style={{ flex: 1 }}>
            <PressableScale
              haptic
              onPress={onCompleted}
              accessibilityRole="button"
              accessibilityState={{ selected: isCompleted }}
              accessibilityLabel={`Mark ${habit.name} completed`}
              style={[
                styles.actionBtn,
                {
                  backgroundColor: isCompleted ? theme.successBg : theme.cardMuted,
                  borderColor: isCompleted ? theme.success : 'transparent',
                },
              ]}
            >
              <Ionicons
                name={isCompleted ? 'checkmark-circle' : 'checkmark-circle-outline'}
                size={16}
                color={isCompleted ? theme.success : theme.textMuted}
              />
              <AppText
                weight="semibold"
                style={{
                  fontSize: 13 * scaleFactor,
                  color: isCompleted ? theme.success : theme.text,
                }}
              >
                Completed
              </AppText>
            </PressableScale>
          </View>

          <View style={{ flex: 1 }}>
            <PressableScale
              haptic
              onPress={onPartial}
              accessibilityRole="button"
              accessibilityState={{ selected: isPartial }}
              accessibilityLabel={`Mark ${habit.name} partial`}
              style={[
                styles.actionBtn,
                {
                  backgroundColor: isPartial ? theme.warningBg : theme.cardMuted,
                  borderColor: isPartial ? theme.warning : 'transparent',
                },
              ]}
            >
              <Ionicons
                name={isPartial ? 'pie-chart' : 'pie-chart-outline'}
                size={16}
                color={isPartial ? theme.warning : theme.textMuted}
              />
              <AppText
                weight="semibold"
                style={{
                  fontSize: 13 * scaleFactor,
                  color: isPartial ? theme.warning : theme.text,
                }}
              >
                Partial
              </AppText>
            </PressableScale>
          </View>

          <PressableScale
            haptic
            onPress={onSkip}
            accessibilityRole="button"
            accessibilityState={{ selected: isSkipped }}
            accessibilityLabel={`Skip ${habit.name}`}
            style={[
              styles.skipActionBtn,
              {
                backgroundColor: isSkipped ? theme.primarySoft : theme.cardMuted,
                borderColor: isSkipped ? theme.primary : 'transparent',
              },
            ]}
          >
            <AppText
              weight="semibold"
              style={{
                fontSize: 13 * scaleFactor,
                color: isSkipped ? theme.primary : theme.textMuted,
              }}
            >
              Skip
            </AppText>
          </PressableScale>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: RADIUS.lg + 2,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    gap: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconTouch: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleArea: {
    flex: 1,
    gap: 4,
  },
  headerLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  walkingStatRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  lockBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  actionBtn: {
    minHeight: 48,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  skipActionBtn: {
    minHeight: 48,
    minWidth: 68,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  walkingControls: {
    gap: SPACING.sm,
  },
  trackingToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    minHeight: 48,
    borderRadius: RADIUS.md,
  },
  walkingSecondaryActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  subtleActionBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: RADIUS.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
  },
});
