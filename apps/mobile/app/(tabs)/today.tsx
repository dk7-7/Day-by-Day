import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import {
  addDays,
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
import { AppText, PressableScale } from '../../src/components/ui';
import {
  startWalkingStepTracker,
  type StepTrackingSource,
} from '../../src/services/steps';
import { useAppStore } from '../../src/store/useAppStore';
import { getTextScaleFactor, RADIUS, SPACING, useAppTheme } from '../../src/theme';
import { triggerLightHaptic, useReducedMotion } from '../../src/utils/motion';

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
  const reducedMotion = useReducedMotion();
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [activeStepSource, setActiveStepSource] = useState<StepTrackingSource | null>(null);
  const [stepResetToken, setStepResetToken] = useState(0);
  const [expandedTasks, setExpandedTasks] = useState<Record<string, boolean>>({});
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
      const latest = toLocalDateKeyInTimezone(tz);
      if (latest !== todayKey) {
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

  const isViewingToday = selectedDate === todayKey;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={[styles.container, { paddingBottom: 108 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Clean Header & Compact Date Switcher */}
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <AppText weight="bold" style={{ fontSize: 27 * scaleFactor, color: theme.text }}>
              {formatReadableDate(selectedDate, todayKey)}
            </AppText>
            <AppText
              weight="medium"
              tabular
              style={{ fontSize: 13 * scaleFactor, color: theme.textMuted, marginTop: 2 }}
            >
              {selectedDate}
            </AppText>
          </View>

          <View style={[styles.dateControls, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Pressable
              onPress={() => setSelectedDate(addDays(selectedDate, -1))}
              accessibilityLabel="Previous day"
              style={styles.dateIconBtn}
            >
              <Ionicons name="chevron-back" size={18} color={theme.text} />
            </Pressable>
            <Pressable
              onPress={() => setSelectedDate(todayKey)}
              accessibilityLabel="Jump to today"
              style={[
                styles.todayPill,
                isViewingToday && { backgroundColor: theme.primarySoft },
              ]}
            >
              <AppText
                weight="semibold"
                style={{
                  color: isViewingToday ? theme.primary : theme.textMuted,
                  fontSize: 12 * scaleFactor,
                }}
              >
                Today
              </AppText>
            </Pressable>
            <Pressable
              onPress={() => setSelectedDate(addDays(selectedDate, 1))}
              accessibilityLabel="Next day"
              style={styles.dateIconBtn}
            >
              <Ionicons name="chevron-forward" size={18} color={theme.text} />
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
            <AppText weight="medium" style={{ flex: 1, color: theme.text, fontSize: 13 * scaleFactor }}>
              {isSyncing
                ? 'Syncing changes...'
                : syncError
                  ? `${syncError} (${outboxCount} queued) — tap to retry`
                  : `${outboxCount} change(s) waiting to sync`}
            </AppText>
          </Pressable>
        )}

        {statusBanner ? (
          <Pressable
            onPress={() => setStatusBanner(null)}
            style={[styles.noticeCard, { backgroundColor: theme.cardMuted, borderColor: theme.border }]}
          >
            <AppText weight="regular" style={{ flex: 1, color: theme.text, fontSize: 13 * scaleFactor }}>
              {statusBanner}
            </AppText>
            <Ionicons name="close" size={16} color={theme.textMuted} />
          </Pressable>
        ) : null}

        {/* Daily Progress Highlight */}
        <View style={[styles.heroCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <ProgressRing
            percent={progress.percent}
            completed={progress.completed}
            total={progress.total}
            theme={theme}
            scaleFactor={scaleFactor}
          />
        </View>

        {/* Gentle Missed-Yesterday Reschedule Prompt */}
        {isViewingToday && missedYesterday.tasks.length > 0 && (
          <View style={[styles.noticeCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <View style={{ flex: 1 }}>
              <AppText weight="semibold" style={{ color: theme.text, fontSize: 14 * scaleFactor }}>
                {missedYesterday.tasks.length} unfinished course task(s) from yesterday
              </AppText>
              <AppText weight="regular" style={{ color: theme.textMuted, fontSize: 12 * scaleFactor, marginTop: 2 }}>
                Shift them forward to pick up smoothly from today.
              </AppText>
            </View>
            <PressableScale
              haptic
              onPress={() => void handleRescheduleMissed()}
              style={[styles.reschedBtn, { backgroundColor: theme.primarySoft }]}
            >
              <AppText weight="semibold" style={{ color: theme.primary, fontSize: 13 * scaleFactor }}>
                Reschedule
              </AppText>
            </PressableScale>
          </View>
        )}

        {/* Habits Section */}
        <AppText
          weight="semibold"
          style={[styles.sectionTitle, { color: theme.text, fontSize: 18 * scaleFactor }]}
        >
          Daily Habits
        </AppText>
        {habitsDue.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <AppText weight="regular" style={{ color: theme.textMuted, fontSize: 14 * scaleFactor }}>
              No habits scheduled for this day. Tap + to add one.
            </AppText>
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
          <AppText
            weight="semibold"
            style={[styles.sectionTitle, { color: theme.text, fontSize: 18 * scaleFactor }]}
          >
            Course Tasks
          </AppText>
        </View>

        {courseTasksDue.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <AppText weight="regular" style={{ color: theme.textMuted, fontSize: 14 * scaleFactor }}>
              No course tasks due on this day.
            </AppText>
          </View>
        ) : (
          courseTasksDue.map(({ course, task }) => {
            const done = Boolean(task.doneAt);
            const pastDoneLocked =
              Boolean(task.doneAt) && toLocalDateKeyInTimezone(tz, new Date(task.doneAt!)) < todayKey;
            const hasDetails = Boolean(task.details && task.details.trim().length > 0);
            const isExpanded = Boolean(expandedTasks[task.id]);

            return (
              <View
                key={task.id}
                style={[
                  styles.taskCard,
                  {
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                    opacity: done ? 0.78 : 1,
                  },
                ]}
              >
                <Pressable
                  onPress={() => {
                    if (pastDoneLocked) {
                      setStatusBanner('Completed tasks from past days are locked.');
                      return;
                    }
                    triggerLightHaptic(reducedMotion);
                    void toggleCourseTask(task.id, !done);
                  }}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: done }}
                  accessibilityLabel={`${task.title}, ${course.title}`}
                  style={styles.taskCheckHit}
                >
                  <View
                    style={[
                      styles.taskCheckBox,
                      {
                        backgroundColor: done ? theme.primary : 'transparent',
                        borderColor: done ? theme.primary : theme.textMuted,
                      },
                    ]}
                  >
                    {done ? <Ionicons name="checkmark" size={15} color="#FFFFFF" /> : null}
                  </View>
                </Pressable>

                <Pressable
                  onPress={() => {
                    if (hasDetails) {
                      setExpandedTasks((prev) => ({ ...prev, [task.id]: !prev[task.id] }));
                    } else {
                      router.push({ pathname: '/course/[id]', params: { id: course.id } });
                    }
                  }}
                  style={styles.taskBody}
                >
                  <AppText
                    weight="semibold"
                    style={{
                      fontSize: 15 * scaleFactor,
                      lineHeight: 21 * scaleFactor,
                      color: theme.text,
                      textDecorationLine: done ? 'line-through' : 'none',
                    }}
                  >
                    {task.title}
                  </AppText>

                  {hasDetails ? (
                    <AppText
                      weight="regular"
                      numberOfLines={isExpanded ? undefined : 2}
                      style={{
                        fontSize: 13 * scaleFactor,
                        lineHeight: 18 * scaleFactor,
                        color: theme.textMuted,
                        marginTop: 3,
                      }}
                    >
                      {task.details}
                    </AppText>
                  ) : null}

                  <View style={styles.taskMetaRow}>
                    <AppText
                      weight="medium"
                      style={{ fontSize: 12 * scaleFactor, color: theme.textMuted }}
                    >
                      {course.title} · Day {task.dayNumber} · {task.estMinutes} min · {task.kind}
                    </AppText>
                    {hasDetails ? (
                      <AppText
                        weight="medium"
                        style={{ fontSize: 11 * scaleFactor, color: theme.primary }}
                      >
                        {isExpanded ? 'Less' : 'Details'}
                      </AppText>
                    ) : null}
                  </View>
                </Pressable>
              </View>
            );
          })
        )}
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
  container: { paddingHorizontal: SPACING.md, paddingTop: SPACING.md, gap: 12 },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  dateControls: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADIUS.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 3,
  },
  dateIconBtn: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayPill: {
    minHeight: 38,
    paddingHorizontal: 10,
    borderRadius: RADIUS.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroCard: {
    borderRadius: RADIUS.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.md,
  },
  noticeCard: {
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  reschedBtn: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: RADIUS.sm + 2,
    justifyContent: 'center',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.sm,
  },
  sectionTitle: {
    marginTop: SPACING.xs,
  },
  emptyCard: {
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.md,
  },
  taskCard: {
    borderRadius: RADIUS.lg + 2,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 12,
    paddingRight: 14,
    paddingLeft: 6,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 4,
  },
  taskCheckHit: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  taskCheckBox: {
    width: 24,
    height: 24,
    borderRadius: 8,
    borderWidth: 1.75,
    alignItems: 'center',
    justifyContent: 'center',
  },
  taskBody: {
    flex: 1,
    paddingTop: 4,
  },
  taskMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    marginTop: 6,
  },
});
