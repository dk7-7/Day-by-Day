import React from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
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
import type { AppTheme } from '../theme';

const HABIT_ICONS: Record<HabitType, keyof typeof Ionicons.glyphMap> = {
  walking: 'footsteps',
  workout: 'barbell',
  aptitude: 'bulb',
  leetcode: 'code-slash',
  custom: 'sparkles',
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
  if (source === 'health_connect') return 'Source: Health Connect (includes steps while closed)';
  if (source === 'pedometer') return 'Source: Phone step counter (includes steps while closed)';
  if (source === 'accelerometer') return 'Source: Accelerometer (counts only while app is open)';
  return 'Source: Step tracking off';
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

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.card,
          borderColor: isCompleted ? theme.success : isPartial ? theme.warning : theme.border,
          opacity: isSkipped || isPast ? 0.8 : 1,
          shadowColor: theme.isDark ? '#000' : '#0F172A',
        },
      ]}
    >
      <View style={styles.topRow}>
        <Pressable
          onPress={isEditable && !isWalking ? onCompleted : undefined}
          disabled={!isEditable || isWalking}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: isCompleted, disabled: !isEditable || isWalking }}
          accessibilityLabel={`${habit.name}, target ${habit.target} ${habit.unit}, status ${statusLabel}`}
          style={[
            styles.checkTouch,
            {
              backgroundColor: isCompleted
                ? theme.success
                : isPartial
                  ? theme.warningBg
                  : isSkipped
                    ? theme.cardMuted
                    : accent.bg,
              borderColor: isCompleted
                ? theme.success
                : isPartial
                  ? theme.warning
                  : isSkipped
                    ? theme.border
                    : accent.color,
            },
          ]}
        >
          {isCompleted ? (
            <Ionicons name="checkmark" size={22} color="#FFFFFF" />
          ) : isPartial ? (
            <Ionicons name="pie-chart-outline" size={20} color={theme.warning} />
          ) : isSkipped ? (
            <Ionicons name="remove" size={20} color={theme.textMuted} />
          ) : isMissed ? (
            <Ionicons name="close-outline" size={20} color={theme.textMuted} />
          ) : (
            <Ionicons name={HABIT_ICONS[habit.type]} size={20} color={accent.color} />
          )}
        </Pressable>

        <Pressable onPress={onEdit} style={styles.titleArea} accessibilityLabel={`Edit ${habit.name}`}>
          <Text
            style={{
              fontSize: 16 * scaleFactor,
              fontWeight: '700',
              color: theme.text,
              textDecorationLine: isCompleted ? 'line-through' : 'none',
            }}
          >
            {habit.name}
          </Text>
          <View style={styles.metaRow}>
            <Text style={{ fontSize: 13 * scaleFactor, color: theme.textMuted }}>
              {isWalking
                ? `${formatNumber(currentSteps)} / ${formatNumber(habit.target)} ${habit.unit}`
                : `Target: ${formatNumber(habit.target)} ${habit.unit}`}
            </Text>
            <View style={[styles.badge, { backgroundColor: statusBg }]}>
              <Text style={{ fontSize: 11 * scaleFactor, fontWeight: '700', color: statusColor }}>
                {statusLabel}
              </Text>
            </View>
            {isPast ? (
              <View style={[styles.badge, styles.lockBadge, { backgroundColor: theme.cardMuted }]}>
                <Ionicons name="lock-closed-outline" size={11} color={theme.textMuted} />
                <Text style={{ fontSize: 11 * scaleFactor, fontWeight: '700', color: theme.textMuted }}>
                  Locked
                </Text>
              </View>
            ) : null}
          </View>
          <View style={[styles.progressTrack, { backgroundColor: theme.cardMuted }]}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${progressPercent}%`,
                  backgroundColor: isCompleted ? theme.success : isPartial ? theme.warning : accent.color,
                },
              ]}
            />
          </View>
          {isWalking ? (
            <Text style={{ fontSize: 11 * scaleFactor, color: theme.textMuted, marginTop: 2 }}>
              {formatStepSourceLabel(
                stepTrackingEnabled ? (activeStepSource ?? log?.source) : log?.value ? log.source : null,
              )}
            </Text>
          ) : null}
        </Pressable>
      </View>

      {isEditable && isWalking ? (
        <View style={styles.walkingActions}>
          <View style={styles.walkingFooter}>
            <View style={styles.trackingToggleRow}>
              <Text style={{ fontSize: 13 * scaleFactor, fontWeight: '700', color: theme.text }}>
                Step tracking
              </Text>
              <Switch
                value={Boolean(stepTrackingEnabled) && !isSkipped}
                disabled={isSkipped}
                onValueChange={(val) => onToggleStepTracking?.(val)}
                accessibilityLabel={`Step tracking for ${habit.name}`}
              />
            </View>
            <Pressable
              onPress={onSkip}
              accessibilityRole="button"
              accessibilityState={{ selected: isSkipped }}
              accessibilityLabel={`Skip ${habit.name}`}
              style={[
                styles.skipActionBtn,
                {
                  backgroundColor: isSkipped ? theme.textMuted : theme.cardMuted,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text
                style={{
                  fontSize: 13 * scaleFactor,
                  fontWeight: '700',
                  color: isSkipped ? '#FFFFFF' : theme.textMuted,
                }}
              >
                Skip
              </Text>
            </Pressable>
          </View>
          {onResetSteps ? (
            <Pressable
              onPress={onResetSteps}
              accessibilityRole="button"
              accessibilityLabel="Reset today's steps"
              style={[
                styles.resetStepsBtn,
                { backgroundColor: theme.cardMuted, borderColor: theme.border },
              ]}
            >
              <Ionicons name="refresh-outline" size={15} color={theme.textMuted} />
              <Text style={{ fontSize: 12 * scaleFactor, fontWeight: '700', color: theme.textMuted }}>
                Reset today's steps
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : isEditable ? (
        <View style={styles.actionsRow}>
          <Pressable
            onPress={onCompleted}
            accessibilityRole="button"
            accessibilityState={{ selected: isCompleted }}
            accessibilityLabel={`Mark ${habit.name} completed`}
            style={[
              styles.actionBtn,
              {
                backgroundColor: isCompleted ? theme.success : theme.successBg,
                borderColor: theme.success,
              },
            ]}
          >
            <Ionicons
              name={isCompleted ? 'checkmark-circle' : 'checkmark-circle-outline'}
              size={16}
              color={isCompleted ? '#FFFFFF' : theme.success}
            />
            <Text
              style={{
                fontSize: 13 * scaleFactor,
                fontWeight: '700',
                color: isCompleted ? '#FFFFFF' : theme.success,
              }}
            >
              Completed
            </Text>
          </Pressable>

          <Pressable
            onPress={onPartial}
            accessibilityRole="button"
            accessibilityState={{ selected: isPartial }}
            accessibilityLabel={`Mark ${habit.name} partial`}
            style={[
              styles.actionBtn,
              {
                backgroundColor: isPartial ? theme.warning : theme.warningBg,
                borderColor: theme.warning,
              },
            ]}
          >
            <Ionicons
              name={isPartial ? 'pie-chart' : 'pie-chart-outline'}
              size={16}
              color={isPartial ? '#FFFFFF' : theme.warning}
            />
            <Text
              style={{
                fontSize: 13 * scaleFactor,
                fontWeight: '700',
                color: isPartial ? '#FFFFFF' : theme.warning,
              }}
            >
              Partial
            </Text>
          </Pressable>

          <Pressable
            onPress={onSkip}
            accessibilityRole="button"
            accessibilityState={{ selected: isSkipped }}
            accessibilityLabel={`Skip ${habit.name}`}
            style={[
              styles.skipActionBtn,
              {
                backgroundColor: isSkipped ? theme.textMuted : theme.cardMuted,
                borderColor: theme.border,
              },
            ]}
          >
            <Text
              style={{
                fontSize: 13 * scaleFactor,
                fontWeight: '700',
                color: isSkipped ? '#FFFFFF' : theme.textMuted,
              }}
            >
              Skip
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    gap: 12,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  checkTouch: {
    width: 48,
    height: 48,
    borderRadius: 15,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleArea: {
    flex: 1,
    gap: 5,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  lockBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  progressTrack: {
    height: 7,
    borderRadius: 999,
    overflow: 'hidden',
    marginTop: 2,
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  actionBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  skipActionBtn: {
    minHeight: 44,
    minWidth: 68,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  walkingActions: {
    gap: 8,
  },
  walkingFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  resetStepsBtn: {
    minHeight: 40,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
  },
  trackingToggleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(148, 163, 184, 0.12)',
  },
});
