import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  formatNumber,
  getHabitLogProgressPercent,
  type Habit,
  type HabitLog,
  type HabitType,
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
}: HabitRowProps) {
  const status = log?.status ?? (isPast ? 'missed' : 'pending');
  const isCompleted = status === 'completed';
  const isPartial = status === 'partial';
  const isSkipped = status === 'skipped';
  const isMissed = status === 'missed';
  const isEditable = !isPast && !isFuture;
  const progressPercent = getHabitLogProgressPercent(status);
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
          onPress={isEditable ? onCompleted : undefined}
          disabled={!isEditable}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: isCompleted, disabled: !isEditable }}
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
              Target: {formatNumber(habit.target)} {habit.unit}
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
        </Pressable>
      </View>

      {isEditable ? (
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
});
