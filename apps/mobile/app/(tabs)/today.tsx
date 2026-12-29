import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import {
  addDays,
  computeDailyCourseMinutes,
  computeDailyProgress,
  formatReadableDate,
  getCourseTasksDueOnDate,
  getHabitsDueOnDate,
  getMissedYesterdayItems,
  logsArrayToMap,
  toLocalDateKeyInTimezone,
} from '@cadence/shared';
import { HabitRow } from '../../src/components/HabitRow';
import { ProgressRing } from '../../src/components/ProgressRing';
import { UndoToast } from '../../src/components/UndoToast';
import {
  startWalkingStepTracker,
  type StepTrackingSource,
} from '../../src/services/steps';
import { useAppStore } from '../../src/store/useAppStore';
import { getTextScaleFactor, useAppTheme } from '../../src/theme';

export default function TodayScreen() {
  const router = useRouter();
  const {
    profile,
    habits,
    logs,
    courses,
    selectedDate,
    outboxCount,
    isSyncing,
    syncError,
    undo,
    stepTrackingEnabled,
    setStepTrackingEnabled,
    setSelectedDate,
    toggleHabitComplete,
    markHabitPartial,
    skipHabit,
    recordWalkingSteps,
    resetWalkingSteps,
    flushWalkingStepsNow,
    syncNativeDailySteps,
    reconcileDayRollover,
    toggleCourseTask,
    rescheduleCourse,
    clearUndo,
    flushSync,
  } = useAppStore();

  const insets = useSafeAreaInsets();
  const theme = useAppTheme(profile?.theme);
  const scaleFactor = getTextScaleFactor(profile?.textScale);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [activeStepSource, setActiveStepSource] = useState<StepTrackingSource | null>(null);
  const [stepResetToken, setStepResetToken] = useState(0);
  const requestStepPermissionRef = useRef(false);

  const tz = profile?.timezone || 'UTC';
  const todayKey = useMemo(
    () => toLocalDateKeyInTimezone(tz, new Date(nowTick)),
    [tz, nowTick],
  );

  const logsByKey = useMemo(() => logsArrayToMap(logs), [logs]);
  const habitsDue = useMemo(() => getHabitsDueOnDate(habits, selectedDate), [habits, selectedDate]);
  const courseTasksDue = useMemo(
    () => getCourseTasksDueOnDate(courses, selectedDate),
    [courses, selectedDate],
  );
  const progress = useMemo(
    () => computeDailyProgress(habitsDue, courseTasksDue, logsByKey, selectedDate),
    [habitsDue, courseTasksDue, logsByKey, selectedDate],
  );
  const budgetUsage = useMemo(
    () => computeDailyCourseMinutes(courses, selectedDate),
    [courses, selectedDate],
  );
  const missedYesterday = useMemo(
    () => getMissedYesterdayItems(habits, courses, logsByKey, todayKey),
    [habits, courses, logsByKey, todayKey],
  );

  // Refresh Today at local midnight and when the app is reopened; flush buffered steps on background
  useEffect(() => {
    const checkRollover = () => {
      setNowTick(Date.now());
      void reconcileDayRollover();
    };

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') checkRollover();
      else void flushWalkingStepsNow();
    });

    const interval = setInterval(() => {
      const latestKey = toLocalDateKeyInTimezone(tz);
      if (latestKey !== todayKey) {
        checkRollover();
      }
    }, 30_000);

    return () => {
      sub.remove();
      clearInterval(interval);
    };
  }, [tz, todayKey, reconcileDayRollover, flushWalkingStepsNow]);

  const walkingHabit = useMemo(
    () => habitsDue.find((h) => h.type === 'walking'),
    [habitsDue],
  );
  const walkingLog = walkingHabit ? logsByKey.get(`${walkingHabit.id}_${todayKey}`) : undefined;
  const walkingSkipped = walkingLog?.status === 'skipped';

  useEffect(() => {
    if (!stepTrackingEnabled || selectedDate !== todayKey || !walkingHabit || walkingSkipped) {
      setActiveStepSource(null);
      return;
    }

    const askPerm = requestStepPermissionRef.current;
    requestStepPermissionRef.current = false;
    let stopTracker: (() => void) | null = null;
    let cancelled = false;

    void startWalkingStepTracker({
      targetSteps: walkingHabit.target,
      timezone: tz,
      todayKey,
      initialSteps: walkingLog?.value ?? 0,
      initialSource: walkingLog?.source,
      requestPermission: askPerm,
      onSourceChange: (src) => {
        if (!cancelled) setActiveStepSource(src);
      },
      onNativeHistory: (dailySteps) => {
        if (!cancelled) {
          void syncNativeDailySteps(dailySteps);
        }
      },
      onSteps: (steps, source, eventDateKey) => {
        if (!cancelled && (!eventDateKey || eventDateKey === todayKey)) {
          void recordWalkingSteps(walkingHabit, todayKey, steps, source);
        } else if (!cancelled && eventDateKey && eventDateKey < todayKey) {
          void syncNativeDailySteps({ [eventDateKey]: steps });
        }
      },
    }).then((stop) => {
      if (cancelled) stop();
      else stopTracker = stop;
    });

    return () => {
      cancelled = true;
      stopTracker?.();
      void flushWalkingStepsNow();
    };
  }, [
    stepTrackingEnabled,
    selectedDate,
    todayKey,
    walkingHabit?.id,
    walkingSkipped,
    stepResetToken,
    recordWalkingSteps,
    flushWalkingStepsNow,
  ]);

  const handleToggleStepTracking = (enabled: boolean) => {
    requestStepPermissionRef.current = enabled;
    void setStepTrackingEnabled(enabled);
  };

  const handleResetTodaySteps = (habitId: string) => {
    const targetHabit = habits.find((h) => h.id === habitId);
    if (!targetHabit) return;
    Alert.alert(
      "Reset today's steps?",
      "This sets today's step count back to 0 while keeping your sensor baseline.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: () => {
            void resetWalkingSteps(targetHabit, todayKey).then(() => {
              setStepResetToken((n) => n + 1);
            });
          },
        },
      ],
    );
  };

  const handleRescheduleMissed = async () => {
    const courseIds = Array.from(new Set(missedYesterday.tasks.map((t) => t.course.id)));
    for (const cid of courseIds) {
      await rescheduleCourse(cid, todayKey);
    }
    setStatusBanner('Unfinished course tasks shifted forward starting today.');
  };

  const budgetMinutes = profile?.dailyStudyBudgetMinutes ?? 60;
  const overBudget = budgetUsage.totalMinutes > budgetMinutes;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.container}>
        {/* Header & Date Switcher */}
        <View style={styles.headerRow}>
          <View>
            <Text style={{ fontSize: 24 * scaleFactor, fontWeight: '800', color: theme.text }}>
              {formatReadableDate(selectedDate, todayKey)}
            </Text>
            <Text style={{ fontSize: 13 * scaleFactor, color: theme.textMuted }}>{selectedDate}</Text>
          </View>

          <View style={styles.dateControls}>
            <Pressable
              onPress={() => setSelectedDate(addDays(selectedDate, -1))}
              accessibilityLabel="Previous day"
              style={[styles.iconBtn, { backgroundColor: theme.card, borderColor: theme.border }]}
            >
              <Ionicons name="chevron-back" size={20} color={theme.text} />
            </Pressable>
            <Pressable
              onPress={() => setSelectedDate(todayKey)}
              accessibilityLabel="Jump to today"
              style={[styles.todayPill, { backgroundColor: theme.card, borderColor: theme.border }]}
            >
              <Text style={{ color: theme.text, fontWeight: '600', fontSize: 13 }}>Today</Text>
            </Pressable>
            <Pressable
              onPress={() => setSelectedDate(addDays(selectedDate, 1))}
              accessibilityLabel="Next day"
              style={[styles.iconBtn, { backgroundColor: theme.card, borderColor: theme.border }]}
            >
              <Ionicons name="chevron-forward" size={20} color={theme.text} />
            </Pressable>
          </View>
        </View>

        {/* Sync Status Banner */}
        {(outboxCount > 0 || syncError) && (
          <Pressable
            onPress={() => void flushSync()}
            style={[styles.noticeCard, { backgroundColor: theme.warningBg, borderColor: theme.warning }]}
          >
            <Ionicons name="cloud-offline-outline" size={18} color={theme.warning} />
            <Text style={{ flex: 1, color: theme.text, fontSize: 13 }}>
              {isSyncing
                ? 'Syncing changes...'
                : syncError
                  ? `${syncError} (${outboxCount} queued) — tap to retry`
                  : `${outboxCount} change(s) waiting to sync`}
            </Text>
          </Pressable>
        )}

        {statusBanner ? (
          <Pressable
            onPress={() => setStatusBanner(null)}
            style={[styles.noticeCard, { backgroundColor: theme.cardMuted, borderColor: theme.border }]}
          >
            <Text style={{ flex: 1, color: theme.text, fontSize: 13 }}>{statusBanner}</Text>
            <Text style={{ color: theme.textMuted, fontWeight: '700' }}>×</Text>
          </Pressable>
        ) : null}

        {/* Progress Ring Card */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <ProgressRing
            percent={progress.percent}
            completed={progress.completed}
            total={progress.total}
            theme={theme}
            scaleFactor={scaleFactor}
          />
        </View>

        {/* Gentle Missed-Yesterday Reschedule Prompt */}
        {selectedDate === todayKey && missedYesterday.tasks.length > 0 && (
          <View style={[styles.noticeCard, { backgroundColor: theme.card, borderColor: theme.primary }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>
                {missedYesterday.tasks.length} unfinished course task(s) from yesterday
              </Text>
              <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 2 }}>
                Shift them forward to pick up smoothly from today.
              </Text>
            </View>
            <Pressable
              onPress={() => void handleRescheduleMissed()}
              style={[styles.reschedBtn, { backgroundColor: theme.primary }]}
            >
              <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 13 }}>Reschedule</Text>
            </Pressable>
          </View>
        )}

        {/* Habits Section */}
        <Text style={[styles.sectionTitle, { color: theme.text, fontSize: 16 * scaleFactor }]}>
          Daily Habits
        </Text>
        {habitsDue.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={{ color: theme.textMuted, fontSize: 14 }}>
              No habits scheduled for this day. Tap + to add one.
            </Text>
          </View>
        ) : (
          habitsDue.map((habit) => (
            <HabitRow
              key={habit.id}
              habit={habit}
              log={logsByKey.get(`${habit.id}_${selectedDate}`)}
              isPast={selectedDate < todayKey}
              isFuture={selectedDate > todayKey}
              theme={theme}
              scaleFactor={scaleFactor}
              onCompleted={() => void toggleHabitComplete(habit, selectedDate)}
              onPartial={() => void markHabitPartial(habit, selectedDate)}
              onSkip={() => void skipHabit(habit, selectedDate)}
              onEdit={() => router.push({ pathname: '/habit-modal', params: { id: habit.id } })}
              stepTrackingEnabled={habit.type === 'walking' ? stepTrackingEnabled : undefined}
              activeStepSource={habit.type === 'walking' ? activeStepSource : undefined}
              onToggleStepTracking={
                habit.type === 'walking' ? handleToggleStepTracking : undefined
              }
              onResetSteps={
                habit.type === 'walking' ? () => handleResetTodaySteps(habit.id) : undefined
              }
            />
          ))
        )}

        {/* Course Tasks Section */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: theme.text, fontSize: 16 * scaleFactor }]}>
            Course Tasks
          </Text>
          {courseTasksDue.length > 0 && (
            <Text
              style={{
                fontSize: 12 * scaleFactor,
                fontWeight: '600',
                color: overBudget ? theme.warning : theme.textMuted,
              }}
            >
              {budgetUsage.totalMinutes} / {budgetMinutes} min budget
            </Text>
          )}
        </View>

        {overBudget && (
          <View style={[styles.noticeCard, { backgroundColor: theme.warningBg, borderColor: theme.warning }]}>
            <Ionicons name="time-outline" size={18} color={theme.warning} />
            <Text style={{ flex: 1, color: theme.text, fontSize: 12 }}>
              Today's combined courses ({budgetUsage.totalMinutes} min) exceed your {budgetMinutes} min daily study budget.
            </Text>
          </View>
        )}

        {courseTasksDue.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={{ color: theme.textMuted, fontSize: 14 }}>
              No course tasks due on this day.
            </Text>
          </View>
        ) : (
          courseTasksDue.map(({ course, task }) => {
            const done = Boolean(task.doneAt);
            const pastDoneLocked =
              Boolean(task.doneAt) && toLocalDateKeyInTimezone(tz, new Date(task.doneAt!)) < todayKey;
            return (
              <Pressable
                key={task.id}
                onPress={() => {
                  if (!pastDoneLocked) void toggleCourseTask(task.id, !done);
                }}
                disabled={pastDoneLocked}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: done, disabled: pastDoneLocked }}
                style={[
                  styles.taskCard,
                  {
                    backgroundColor: theme.card,
                    borderColor: done ? theme.success : theme.border,
                  },
                ]}
              >
                <View
                  style={[
                    styles.taskCheck,
                    {
                      backgroundColor: done ? theme.success : 'transparent',
                      borderColor: done ? theme.success : theme.border,
                    },
                  ]}
                >
                  {done ? <Ionicons name="checkmark" size={20} color="#FFFFFF" /> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      fontSize: 15 * scaleFactor,
                      fontWeight: '600',
                      color: theme.text,
                      textDecorationLine: done ? 'line-through' : 'none',
                    }}
                  >
                    {task.title}
                  </Text>
                  <Text style={{ fontSize: 12 * scaleFactor, color: theme.textMuted, marginTop: 2 }}>
                    {course.title} · Day {task.dayNumber} · {task.estMinutes} min · {task.kind}
                  </Text>
                </View>
              </Pressable>
            );
          })
        )}

        <View style={{ height: 120 + insets.bottom }} />
      </ScrollView>

      <UndoToast
        undo={undo}
        theme={theme}
        onUndo={() => {
          const action = undo;
          clearUndo();
          if (action) void action.revert();
        }}
        onDismiss={clearUndo}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { padding: 16, gap: 12 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  dateControls: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayPill: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
  },
  card: { borderRadius: 16, borderWidth: 1, padding: 16 },
  noticeCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  reschedBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    justifyContent: 'center',
  },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 },
  sectionTitle: { fontWeight: '700', marginTop: 4 },
  emptyCard: { borderRadius: 14, borderWidth: 1, padding: 16 },
  taskCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  taskCheck: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
