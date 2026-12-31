import React, { useMemo } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  computeDashboardSummary,
  computeHabitStreak,
  computeHeatMap,
  computeOverallStreaks,
  computeWeeklyBars,
  logsArrayToMap,
  toLocalDateKeyInTimezone,
} from '@cadence/shared';
import {
  AnimatedProgressBar,
  AppText,
  CourseBadgeIcon,
  PressableScale,
} from '../../src/components/ui';
import { useAppStore } from '../../src/store/useAppStore';
import { getTextScaleFactor, RADIUS, SPACING, useAppTheme } from '../../src/theme';

export default function DashboardScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { hydrated, habits, courses, logs, profile } = useAppStore();
  const theme = useAppTheme(profile?.theme);
  const scaleFactor = getTextScaleFactor(profile?.textScale);

  const todayKey = toLocalDateKeyInTimezone(profile?.timezone || 'UTC');
  const logsMap = useMemo(() => logsArrayToMap(logs), [logs]);
  const summary = useMemo(
    () => computeDashboardSummary(habits, courses, logsMap, todayKey),
    [habits, courses, logsMap, todayKey],
  );
  const streaks = useMemo(
    () => computeOverallStreaks(habits, logsMap, todayKey),
    [habits, logsMap, todayKey],
  );
  const weeklyBars = useMemo(
    () => computeWeeklyBars(habits, logsMap, todayKey),
    [habits, logsMap, todayKey],
  );
  const heatMap = useMemo(
    () => computeHeatMap(habits, logsMap, todayKey, 10),
    [habits, logsMap, todayKey],
  );
  const activeHabits = useMemo(() => habits.filter((h) => !h.archived), [habits]);

  if (!hydrated) {
    return (
      <SafeAreaView style={[styles.safe, styles.center, { backgroundColor: theme.bg }]} edges={['top', 'left', 'right']}>
        <ActivityIndicator size="large" color={theme.primary} />
        <AppText weight="medium" style={{ fontSize: 14 * scaleFactor, color: theme.textMuted, marginTop: 10 }}>
          Loading dashboard...
        </AppText>
      </SafeAreaView>
    );
  }

  const isEmpty = activeHabits.length === 0 && summary.activeCourses.length === 0;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={[styles.container, { paddingBottom: 108 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
      >
        <AppText weight="bold" style={{ fontSize: 27 * scaleFactor, color: theme.text }}>
          Dashboard
        </AppText>

        {isEmpty ? (
          <View style={[styles.emptyCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <View style={[styles.emptyIcon, { backgroundColor: theme.primarySoft }]}>
              <Ionicons name="stats-chart-outline" size={26} color={theme.primary} />
            </View>
            <AppText
              weight="semibold"
              style={{ fontSize: 18 * scaleFactor, color: theme.text, textAlign: 'center' }}
            >
              Your dashboard is ready
            </AppText>
            <AppText
              weight="regular"
              style={{
                fontSize: 14 * scaleFactor,
                color: theme.textMuted,
                textAlign: 'center',
                lineHeight: 20 * scaleFactor,
              }}
            >
              Add your first daily habit or create a course to see your streaks, charts, and to-dos here.
            </AppText>
            <View style={styles.emptyActions}>
              <PressableScale
                haptic
                onPress={() => router.push('/habit-modal')}
                style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                accessibilityRole="button"
              >
                <Ionicons name="add" size={18} color="#ffffff" />
                <AppText weight="semibold" style={{ color: '#ffffff', fontSize: 14 * scaleFactor }}>
                  Add habit
                </AppText>
              </PressableScale>
              <PressableScale
                haptic
                onPress={() => router.push('/create-course')}
                style={[styles.secondaryBtn, { backgroundColor: theme.cardMuted, borderColor: theme.border }]}
                accessibilityRole="button"
              >
                <Ionicons name="book-outline" size={18} color={theme.text} />
                <AppText weight="semibold" style={{ color: theme.text, fontSize: 14 * scaleFactor }}>
                  Create course
                </AppText>
              </PressableScale>
            </View>
          </View>
        ) : (
          <>
            {/* Grouped Overview Metrics */}
            <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <View style={styles.metricsRow}>
                <View style={styles.metricCell}>
                  <AppText weight="bold" tabular style={{ fontSize: 24 * scaleFactor, color: theme.text }}>
                    {summary.todayHabitsDone}
                    <AppText weight="medium" style={{ fontSize: 15 * scaleFactor, color: theme.textMuted }}>
                      /{summary.todayHabitsTotal}
                    </AppText>
                  </AppText>
                  <AppText weight="medium" style={{ fontSize: 12 * scaleFactor, color: theme.textMuted }}>
                    Habits today
                  </AppText>
                </View>

                <View style={[styles.metricDivider, { backgroundColor: theme.border }]} />

                <View style={styles.metricCell}>
                  <AppText weight="bold" tabular style={{ fontSize: 24 * scaleFactor, color: theme.text }}>
                    {summary.todayTasksDone}
                    <AppText weight="medium" style={{ fontSize: 15 * scaleFactor, color: theme.textMuted }}>
                      /{summary.todayTasksTotal}
                    </AppText>
                  </AppText>
                  <AppText weight="medium" style={{ fontSize: 12 * scaleFactor, color: theme.textMuted }}>
                    Course to-dos
                  </AppText>
                </View>
              </View>

              {activeHabits.length > 0 && (
                <>
                  <View style={[styles.horizontalDivider, { backgroundColor: theme.border }]} />
                  <View style={styles.metricsRow}>
                    <View style={styles.metricCell}>
                      <AppText weight="bold" tabular style={{ fontSize: 20 * scaleFactor, color: theme.primary }}>
                        {streaks.current}d
                      </AppText>
                      <AppText weight="medium" style={{ fontSize: 12 * scaleFactor, color: theme.textMuted }}>
                        Current streak
                      </AppText>
                    </View>

                    <View style={[styles.metricDivider, { backgroundColor: theme.border }]} />

                    <View style={styles.metricCell}>
                      <AppText weight="bold" tabular style={{ fontSize: 20 * scaleFactor, color: theme.text }}>
                        {streaks.best}d
                      </AppText>
                      <AppText weight="medium" style={{ fontSize: 12 * scaleFactor, color: theme.textMuted }}>
                        Best streak
                      </AppText>
                    </View>

                    <View style={[styles.metricDivider, { backgroundColor: theme.border }]} />

                    <View style={styles.metricCell}>
                      <AppText weight="bold" tabular style={{ fontSize: 20 * scaleFactor, color: theme.success }}>
                        {streaks.weekRate}%
                      </AppText>
                      <AppText weight="medium" style={{ fontSize: 12 * scaleFactor, color: theme.textMuted }}>
                        7-day rate
                      </AppText>
                    </View>
                  </View>
                </>
              )}
            </View>

            {/* Needs attention (only prominent when overdue exists) */}
            {summary.overdueTasks.length > 0 ? (
              <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <View style={styles.cardHeaderRow}>
                  <View style={styles.badgeRow}>
                    <Ionicons name="alert-circle-outline" size={18} color={theme.warning} />
                    <AppText weight="semibold" style={{ fontSize: 15 * scaleFactor, color: theme.text }}>
                      {summary.overdueTasks.length} overdue {summary.overdueTasks.length === 1 ? 'to-do' : 'to-dos'}
                    </AppText>
                  </View>
                </View>
                {summary.overdueTasks.map(({ course, task }) => (
                  <PressableScale
                    key={task.id}
                    onPress={() => router.push(`/course/${course.id}`)}
                    style={[styles.overdueRow, { backgroundColor: theme.cardMuted }]}
                    accessibilityRole="button"
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <AppText weight="semibold" numberOfLines={1} style={{ fontSize: 14 * scaleFactor, color: theme.text }}>
                        {task.title}
                      </AppText>
                      <AppText weight="regular" style={{ fontSize: 12 * scaleFactor, color: theme.textMuted }}>
                        {course.title} · Due {task.dueDate}
                      </AppText>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
                  </PressableScale>
                ))}
              </View>
            ) : summary.activeCourses.length > 0 ? (
              <View style={[styles.inlineNotice, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <Ionicons name="checkmark-done-circle-outline" size={18} color={theme.success} />
                <AppText weight="medium" style={{ fontSize: 13 * scaleFactor, color: theme.textMuted, flex: 1 }}>
                  No overdue course to-dos. You are caught up.
                </AppText>
              </View>
            ) : null}

            {/* Habits Analytics */}
            {activeHabits.length > 0 && (
              <>
                <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
                  <AppText weight="semibold" style={{ fontSize: 16 * scaleFactor, color: theme.text }}>
                    Last 7 days
                  </AppText>
                  <View style={styles.barsRow}>
                    {weeklyBars.map((bar) => (
                      <View key={bar.dateKey} style={styles.barCol}>
                        <AppText
                          weight="medium"
                          tabular
                          style={{
                            fontSize: 10 * scaleFactor,
                            color: bar.isToday ? theme.primary : theme.textMuted,
                          }}
                        >
                          {bar.percent}%
                        </AppText>
                        <View style={[styles.barTrack, { backgroundColor: theme.cardMuted }]}>
                          <View
                            style={[
                              styles.barFill,
                              {
                                height: `${Math.max(8, bar.percent)}%`,
                                backgroundColor: bar.isToday
                                  ? theme.primary
                                  : theme.isDark
                                    ? '#2E4C7D'
                                    : '#93C5FD',
                              },
                            ]}
                          />
                        </View>
                        <AppText
                          weight={bar.isToday ? 'bold' : 'medium'}
                          style={{
                            fontSize: 11 * scaleFactor,
                            color: bar.isToday ? theme.primary : theme.textMuted,
                          }}
                        >
                          {bar.label}
                        </AppText>
                      </View>
                    ))}
                  </View>
                </View>

                <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
                  <View style={styles.heatHeader}>
                    <AppText weight="semibold" style={{ fontSize: 16 * scaleFactor, color: theme.text }}>
                      10-week activity
                    </AppText>
                    <View style={styles.legendRow}>
                      <AppText weight="regular" style={{ fontSize: 10, color: theme.textMuted }}>
                        Less
                      </AppText>
                      {theme.heatColors.map((c, idx) => (
                        <View key={idx} style={[styles.legendCell, { backgroundColor: c }]} />
                      ))}
                      <AppText weight="regular" style={{ fontSize: 10, color: theme.textMuted }}>
                        More
                      </AppText>
                    </View>
                  </View>
                  <View style={styles.heatGrid}>
                    {heatMap.map((col, colIdx) => (
                      <View key={colIdx} style={styles.heatCol}>
                        {col.map((cell) => (
                          <View
                            key={cell.dateKey}
                            accessibilityLabel={`${cell.dateKey}: ${cell.completed} of ${cell.total} completed`}
                            style={[
                              styles.heatCell,
                              {
                                backgroundColor: cell.isFuture
                                  ? 'transparent'
                                  : theme.heatColors[cell.level],
                                borderColor: cell.isToday ? theme.primary : 'transparent',
                                borderWidth: cell.isToday ? 1.5 : 0,
                              },
                            ]}
                          />
                        ))}
                      </View>
                    ))}
                  </View>
                </View>

                <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border, gap: 0 }]}>
                  <AppText
                    weight="semibold"
                    style={{ fontSize: 16 * scaleFactor, color: theme.text, marginBottom: 8 }}
                  >
                    Habit consistency (14-day)
                  </AppText>
                  {activeHabits.map((h, idx) => {
                    const s = computeHabitStreak(h, logsMap, todayKey);
                    const accent = theme.habitAccents[h.type] ?? theme.habitAccents.custom;
                    return (
                      <View
                        key={h.id}
                        style={[
                          styles.habitStatRow,
                          idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <AppText weight="semibold" style={{ fontSize: 14 * scaleFactor, color: theme.text }}>
                            {h.name}
                          </AppText>
                          <AppText
                            weight="regular"
                            tabular
                            style={{ fontSize: 12 * scaleFactor, color: theme.textMuted, marginTop: 1 }}
                          >
                            {s.current}d streak · Best {s.best}d
                          </AppText>
                        </View>
                        <View style={[styles.ratePill, { backgroundColor: accent.bg }]}>
                          <AppText
                            weight="bold"
                            tabular
                            style={{ fontSize: 13 * scaleFactor, color: accent.color }}
                          >
                            {s.completionRate14d}%
                          </AppText>
                        </View>
                      </View>
                    );
                  })}
                </View>
              </>
            )}

            {/* Courses Section (consistent with Courses screen) */}
            <View style={styles.sectionHeaderRow}>
              <AppText weight="semibold" style={{ fontSize: 18 * scaleFactor, color: theme.text }}>
                Courses
              </AppText>
              <AppText weight="medium" tabular style={{ fontSize: 13 * scaleFactor, color: theme.textMuted }}>
                {summary.activeCourses.length} active
              </AppText>
            </View>
            {summary.activeCourses.length === 0 ? (
              <View style={[styles.inlineNotice, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <AppText weight="regular" style={{ fontSize: 13 * scaleFactor, color: theme.textMuted, flex: 1 }}>
                  No active courses yet.
                </AppText>
                <PressableScale
                  haptic
                  onPress={() => router.push('/create-course')}
                  style={[styles.inlineCreateBtn, { backgroundColor: theme.primarySoft }]}
                >
                  <AppText weight="semibold" style={{ color: theme.primary, fontSize: 12 * scaleFactor }}>
                    Create course
                  </AppText>
                </PressableScale>
              </View>
            ) : (
              summary.activeCourses.map((row) => {
                const isDone = row.percent >= 100;
                const behind = row.overdueCount > 0;
                return (
                  <PressableScale
                    key={row.course.id}
                    onPress={() => router.push(`/course/${row.course.id}`)}
                    style={[styles.courseCard, { backgroundColor: theme.card, borderColor: theme.border }]}
                    accessibilityRole="button"
                  >
                    <View style={styles.courseTopRow}>
                      <CourseBadgeIcon courseId={row.course.id} theme={theme} isDone={isDone} size={38} />
                      <View style={{ flex: 1 }}>
                        <AppText
                          weight="semibold"
                          numberOfLines={1}
                          style={{ fontSize: 15 * scaleFactor, color: theme.text }}
                        >
                          {row.course.title}
                        </AppText>
                        <AppText
                          weight="regular"
                          tabular
                          style={{ fontSize: 12 * scaleFactor, color: theme.textMuted, marginTop: 1 }}
                        >
                          {row.completed}/{row.total} to-dos ·{' '}
                          <AppText style={{ color: behind ? theme.warning : theme.success }}>
                            {behind ? `${row.overdueCount} behind` : 'On track'}
                          </AppText>
                        </AppText>
                      </View>
                      <AppText
                        weight="bold"
                        tabular
                        style={{
                          fontSize: 15 * scaleFactor,
                          color: isDone ? theme.success : theme.text,
                        }}
                      >
                        {row.percent}%
                      </AppText>
                    </View>

                    <AnimatedProgressBar
                      percent={row.percent}
                      color={isDone ? theme.success : theme.primary}
                      trackColor={theme.cardMuted}
                      height={5}
                    />

                    <View style={styles.courseBottomRow}>
                      <AppText
                        weight="regular"
                        numberOfLines={1}
                        style={{ fontSize: 12 * scaleFactor, color: theme.textMuted, flex: 1 }}
                      >
                        {row.nextTask
                          ? `Next: ${row.nextTask.title} (${row.nextTask.dueDate})`
                          : 'All to-dos completed'}
                      </AppText>
                      <Ionicons name="chevron-forward" size={15} color={theme.textMuted} />
                    </View>
                  </PressableScale>
                );
              })
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  container: { paddingHorizontal: SPACING.md, paddingTop: SPACING.md, gap: 12 },
  card: {
    borderRadius: RADIUS.lg + 2,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.md,
    gap: 12,
  },
  metricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  metricCell: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  metricDivider: {
    width: StyleSheet.hairlineWidth,
    height: 32,
  },
  horizontalDivider: {
    height: StyleSheet.hairlineWidth,
    width: '100%',
  },
  inlineNotice: {
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  inlineCreateBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.sm + 2,
  },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  overdueRow: {
    borderRadius: RADIUS.md,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  barsRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 8, paddingTop: 4 },
  barCol: { flex: 1, alignItems: 'center', gap: 6 },
  barTrack: {
    width: '100%',
    maxWidth: 28,
    height: 88,
    borderRadius: 6,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barFill: { width: '100%', borderRadius: 6 },
  heatHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendCell: { width: 10, height: 10, borderRadius: 3 },
  heatGrid: { flexDirection: 'row', justifyContent: 'space-between', gap: 4 },
  heatCol: { flex: 1, gap: 4 },
  heatCell: { aspectRatio: 1, borderRadius: 3 },
  habitStatRow: {
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  ratePill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.xs,
  },
  courseCard: {
    borderRadius: RADIUS.lg + 2,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.md,
    gap: 10,
  },
  courseTopRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  courseBottomRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  emptyCard: {
    borderRadius: RADIUS.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 24,
    alignItems: 'center',
    gap: 10,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyActions: { flexDirection: 'row', gap: 10, marginTop: 6, flexWrap: 'wrap', justifyContent: 'center' },
  primaryBtn: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: RADIUS.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  secondaryBtn: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: RADIUS.md,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
});
