import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  formatNumber,
  formatTimerSeconds,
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
  theme: AppTheme;
  scaleFactor: number;
  onToggleComplete: () => void;
  onSkip: () => void;
  onLogValue: (value: number) => void;
  onEdit: () => void;
  onSyncLeetCode?: () => void;
  onSyncSteps?: () => void;
}

export function HabitRow({
  habit,
  log,
  theme,
  scaleFactor,
  onToggleComplete,
  onSkip,
  onLogValue,
  onEdit,
  onSyncLeetCode,
  onSyncSteps,
}: HabitRowProps) {
  const status = log?.status ?? 'pending';
  const isCompleted = status === 'completed';
  const isSkipped = status === 'skipped';
  const currentValue = log?.value ?? 0;
  const ratio = Math.max(0, Math.min(1, habit.target > 0 ? currentValue / habit.target : 0));
  const accent = theme.habitAccents[habit.type] ?? theme.habitAccents.custom;

  const [manualInput, setManualInput] = useState(String(currentValue || ''));
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(0);

  useEffect(() => {
    setManualInput(currentValue > 0 ? String(currentValue) : '');
  }, [currentValue]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setTimerSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  const stopAndSaveTimer = () => {
    setTimerRunning(false);
    const addedMinutes = Math.max(1, Math.round(timerSeconds / 60));
    setTimerSeconds(0);
    onLogValue(currentValue + addedMinutes);
  };

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.card,
          borderColor: isCompleted ? theme.success : theme.border,
          opacity: isSkipped ? 0.68 : 1,
          shadowColor: theme.isDark ? '#000' : '#0F172A',
        },
      ]}
    >
      <View style={styles.topRow}>
        <Pressable
          onPress={onToggleComplete}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: isCompleted }}
          accessibilityLabel={`${habit.name}, target ${habit.target} ${habit.unit}, status ${status}`}
          style={[
            styles.checkTouch,
            {
              backgroundColor: isCompleted
                ? theme.success
                : isSkipped
                  ? theme.cardMuted
                  : accent.bg,
              borderColor: isCompleted ? theme.success : isSkipped ? theme.border : accent.color,
            },
          ]}
        >
          {isCompleted ? (
            <Ionicons name="checkmark" size={22} color="#FFFFFF" />
          ) : isSkipped ? (
            <Ionicons name="remove" size={20} color={theme.textMuted} />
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
              {formatNumber(currentValue)} / {formatNumber(habit.target)} {habit.unit}
            </Text>
            <View
              style={[
                styles.badge,
                {
                  backgroundColor: isCompleted ? theme.successBg : theme.cardMuted,
                },
              ]}
            >
              <Text
                style={{
                  fontSize: 11 * scaleFactor,
                  fontWeight: '700',
                  color: isCompleted ? theme.success : theme.textMuted,
                }}
              >
                {isCompleted ? 'Done' : isSkipped ? 'Skipped' : status === 'partial' ? 'In progress' : 'Pending'}
              </Text>
            </View>
          </View>
          <View style={[styles.progressTrack, { backgroundColor: theme.cardMuted }]}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.round(ratio * 100)}%`,
                  backgroundColor: isCompleted ? theme.success : accent.color,
                },
              ]}
            />
          </View>
        </Pressable>

        {!isCompleted && !isSkipped ? (
          <Pressable
            onPress={onSkip}
            accessibilityRole="button"
            accessibilityLabel={`Skip ${habit.name} today`}
            style={[styles.skipBtn, { backgroundColor: theme.cardMuted }]}
          >
            <Text style={{ fontSize: 12 * scaleFactor, fontWeight: '700', color: theme.textMuted }}>
              Skip
            </Text>
          </Pressable>
        ) : null}
      </View>

      {!isSkipped && habit.type === 'walking' ? (
        <View style={styles.inlineControls}>
          <TextInput
            value={manualInput}
            onChangeText={setManualInput}
            keyboardType="number-pad"
            placeholder="Enter steps"
            placeholderTextColor={theme.textMuted}
            accessibilityLabel={`Manual steps for ${habit.name}`}
            style={[
              styles.input,
              { color: theme.text, borderColor: theme.border, backgroundColor: theme.bg },
            ]}
          />
          <Pressable
            onPress={() => onLogValue(Number(manualInput) || 0)}
            accessibilityRole="button"
            accessibilityLabel="Save steps"
            style={[styles.actionChip, { backgroundColor: theme.primary }]}
          >
            <Text style={{ color: theme.primaryText, fontWeight: '700', fontSize: 13 }}>Save</Text>
          </Pressable>
          {onSyncSteps ? (
            <Pressable
              onPress={onSyncSteps}
              accessibilityRole="button"
              accessibilityLabel="Sync steps from phone"
              style={[styles.actionChip, { backgroundColor: theme.cardMuted }]}
            >
              <Ionicons name="footsteps-outline" size={14} color={accent.color} />
              <Text style={{ color: accent.color, fontWeight: '700', fontSize: 13 }}>Sync</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {!isSkipped && habit.type === 'workout' ? (
        <View style={styles.inlineControls}>
          <Pressable
            onPress={() => (timerRunning ? stopAndSaveTimer() : setTimerRunning(true))}
            accessibilityRole="button"
            accessibilityLabel={timerRunning ? 'Stop and save workout timer' : 'Start workout timer'}
            style={[
              styles.actionChip,
              { backgroundColor: timerRunning ? theme.warning : accent.bg },
            ]}
          >
            <Ionicons
              name={timerRunning ? 'stop' : 'play'}
              size={16}
              color={timerRunning ? '#FFFFFF' : accent.color}
            />
            <Text
              style={{
                color: timerRunning ? '#FFFFFF' : accent.color,
                fontWeight: '700',
                fontSize: 13,
              }}
            >
              {timerRunning ? `Stop (${formatTimerSeconds(timerSeconds)})` : 'Start timer'}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => onLogValue(currentValue + 10)}
            accessibilityRole="button"
            accessibilityLabel="Add 10 minutes"
            style={[styles.actionChip, { backgroundColor: theme.cardMuted }]}
          >
            <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13 }}>+10 min</Text>
          </Pressable>
        </View>
      ) : null}

      {!isSkipped && habit.type === 'aptitude' ? (
        <View style={styles.inlineControls}>
          <Pressable
            onPress={() => onLogValue(currentValue + 1)}
            accessibilityRole="button"
            accessibilityLabel="Add 1 question"
            style={[styles.actionChip, { backgroundColor: accent.bg }]}
          >
            <Text style={{ color: accent.color, fontWeight: '700', fontSize: 13 }}>+1</Text>
          </Pressable>
          <Pressable
            onPress={() => onLogValue(currentValue + 5)}
            accessibilityRole="button"
            accessibilityLabel="Add 5 questions"
            style={[styles.actionChip, { backgroundColor: theme.cardMuted }]}
          >
            <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13 }}>+5</Text>
          </Pressable>
        </View>
      ) : null}

      {!isSkipped && habit.type === 'leetcode' ? (
        <View style={styles.inlineControls}>
          <Pressable
            onPress={() => onLogValue(currentValue + 1)}
            accessibilityRole="button"
            accessibilityLabel="Log 1 LeetCode problem"
            style={[styles.actionChip, { backgroundColor: accent.bg }]}
          >
            <Text style={{ color: accent.color, fontWeight: '700', fontSize: 13 }}>+1 problem</Text>
          </Pressable>
          {onSyncLeetCode ? (
            <Pressable
              onPress={onSyncLeetCode}
              accessibilityRole="button"
              accessibilityLabel="Check LeetCode submissions"
              style={[styles.actionChip, { backgroundColor: theme.cardMuted }]}
            >
              <Ionicons name="refresh" size={14} color={theme.primary} />
              <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 13 }}>Check LC</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 15,
    marginBottom: 12,
    elevation: 2,
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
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
    minHeight: 48,
    justifyContent: 'center',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    marginTop: 8,
    overflow: 'hidden',
  },
  progressFill: {
    height: 4,
    borderRadius: 2,
  },
  skipBtn: {
    minWidth: 48,
    minHeight: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  inlineControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    paddingLeft: 60,
  },
  input: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  actionChip: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    justifyContent: 'center',
  },
});
