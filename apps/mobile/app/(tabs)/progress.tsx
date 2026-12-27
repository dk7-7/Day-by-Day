import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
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
import { useAppStore } from '../../src/store/useAppStore';
import { getTextScaleFactor, useAppTheme } from '../../src/theme';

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
        <Text style={{ fontSize: 14 * scaleFactor, color: theme.textMuted, marginTop: 10 }}>
          Loading dashboard...
        </Text>
      </SafeAreaView>
    );
  }

  const isEmpty = activeHabits.length === 0 && summary.activeCourses.length === 0;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={{ fontSize: 26 * scaleFactor, fontWeight: '800', color: theme.text }}>
          Dashboard
        </Text>

        {isEmpty ? (
          <View style={[styles.emptyCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <View style={[styles.emptyIcon, { backgroundColor: theme.primarySoft }]}>
              <Ionicons name="sparkles-outline" size={28} color={theme.primary} />
            </View>
            <Text style={{ fontSize: 18 * scaleFactor, fontWeight: '800', color: theme.text, textAlign: 'center' }}>
              Your dashboard is ready
            </Text>
            <Text style={{ fontSize: 13 * scaleFactor, color: theme.textMuted, textAlign: 'center', lineHeight: 20 }}>
              Add your first daily habit or create a self-made course to see your streaks, charts, and to-dos here.
            </Text>
            <View style={styles.emptyActions}>
              <Pressable
                onPress={() => router.push('/habit-modal')}
                style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                accessibilityRole="button"
              >
                <Ionicons name="add-circle-outline" size={18} color="#ffffff" />
                <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 14 * scaleFactor }}>
                  Add habit
                </Text>
              </Pressable>
              <Pressable
                onPress={() => router.push('/create-course')}
                style={[styles.secondaryBtn, { backgroundColor: theme.cardMuted, borderColor: theme.border }]}
                accessibilityRole="button"
              >
                <Ionicons name="book-outline" size={18} color={theme.text} />
                <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 * scaleFactor }}>
                  Create course
                </Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <>
            {/* 1. Today */}
            <Text style={[styles.sectionHeader, { color: theme.text, fontSize: 17 * scaleFactor }]}>
              Today
            </Text>
            <View style={styles.statGrid}>
              <View style={[styles.statCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <View style={[styles.statIcon, { backgroundColor: theme.primarySoft }]}>
                  <Ionicons name="checkmark-circle-outline" size={20} color={theme.primary} />
                </View>
                <Text style={{ fontSize: 22 * scaleFactor, fontWeight: '800', color: theme.text }}>
                  {summary.todayHabitsDone}/{summary.todayHabitsTotal}
                </Text>
                <Text style={{ fontSize: 12 * scaleFactor, color: theme.textMuted, fontWeight: '600' }}>
                  Habits done
                </Text>
              </View>
              <View style={[styles.statCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <View style={[styles.statIcon, { backgroundColor: theme.successBg }]}>
                  <Ionicons name="list-outline" size={20} color={theme.success} />
                </View>
                <Text style={{ fontSize: 22 * scaleFactor, fontWeight: '800', color: theme.text }}>
                  {summary.todayTasksDone}/{summary.todayTasksTotal}
                </Text>
                <Text style={{ fontSize: 12 * scaleFactor, color: theme.textMuted, fontWeight: '600' }}>
                  Course to-dos
                </Text>
              </View>
            </View>

            {/* 2. Needs attention */}
            <Text style={[styles.sectionHeader, { color: theme.text, fontSize: 17 * scaleFactor }]}>
              Needs attention
            </Text>
            {summary.overdueTasks.length === 0 ? (
              <View style={[styles.card, styles.inlineNotice, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <Ionicons name="checkmark-done-circle-outline" size={20} color={theme.success} />
                <Text style={{ fontSize: 13 * scaleFactor, color: theme.textMuted, fontWeight: '600', flex: 1 }}>
                  No overdue course to-dos. You are caught up.
                </Text>
              </View>
            ) : (
              <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <View style={styles.cardHeaderRow}>
                  <View style={styles.badgeRow}>
                    <Ionicons name="alert-circle-outline" size={18} color={theme.warning} />
                    <Text style={{ fontSize: 14 * scaleFactor, fontWeight: '700', color: theme.text }}>
                      {summary.overdueTasks.length} overdue {summary.overdueTasks.length === 1 ? 'to-do' : 'to-dos'}
                    </Text>
                  </View>
                </View>
                {summary.overdueTasks.map(({ course, task }) => (
                  <Pressable
                    key={task.id}
                    onPress={() => router.push(`/course/${course.id}`)}
                    style={[styles.overdueRow, { backgroundColor: theme.cardMuted, borderColor: theme.border }]}
                    accessibilityRole="button"
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={{ fontSize: 14 * scaleFactor, fontWeight: '700', color: theme.text }}>
                        {task.title}
                      </Text>
                      <Text style={{ fontSize: 12 * scaleFactor, color: theme.textMuted }}>
                        {course.title} · Due {task.dueDate}
                      </Text>
                    </View>
                    <View style={[styles.statusTag, { backgroundColor: theme.warningBg }]}>
                      <Ionicons name="time-outline" size={13} color={theme.warning} />
                      <Text style={{ fontSize: 11 * scaleFactor, fontWeight: '700', color: theme.warning }}>
                        Overdue
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
                  </Pressable>
                ))}
              </View>
            )}

            {/* 3. Habits */}
            <Text style={[styles.sectionHeader, { color: theme.text, fontSize: 17 * scaleFactor }]}>
              Habits
            </Text>
            {activeHabits.length === 0 ? (
              <View style={[styles.emptyCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <Text style={{ fontSize: 14 * scaleFactor, fontWeight: '700', color: theme.text }}>
                  No active habits yet
                </Text>
                <Pressable
                  onPress={() => router.push('/habit-modal')}
                  style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                  accessibilityRole="button"
                >
                  <Ionicons name="add-circle-outline" size={18} color="#ffffff" />
                  <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 14 * scaleFactor }}>
                    Add habit
                  </Text>
                </Pressable>
              </View>
            ) : (
              <>
                <View style={styles.statGrid}>
                  <View style={[styles.statCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
                    <View style={[styles.statIcon, { backgroundColor: theme.primarySoft }]}>
                      <Ionicons name="flame" size={18} color={theme.primary} />
                    </View>
                    <Text style={{ fontSize: 22 * scaleFactor, fontWeight: '800', color: theme.text }}>
                      {streaks.current}d
                    </Text>
                    <Text style={{ fontSize: 12 * scaleFactor, color: theme.textMuted, fontWeight: '600' }}>
                      Current streak
                    </Text>
                  </View>
                  <View style={[styles.statCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
                    <View style={[styles.statIcon, { backgroundColor: theme.warningBg }]}>
                      <Ionicons name="trophy" size={18} color={theme.warning} />
                    </View>
                    <Text style={{ fontSize: 22 * scaleFactor, fontWeight: '800', color: theme.text }}>
                      {streaks.best}d
                    </Text>
                    <Text style={{ fontSize: 12 * scaleFactor, color: theme.textMuted, fontWeight: '600' }}>
                      Best streak
                    </Text>
                  </View>
                  <View style={[styles.statCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
                    <View style={[styles.statIcon, { backgroundColor: theme.successBg }]}>
                      <Ionicons name="checkmark-done" size={18} color={theme.success} />
                    </View>
                    <Text style={{ fontSize: 22 * scaleFactor, fontWeight: '800', color: theme.text }}>
                      {streaks.weekRate}%
                    </Text>
                    <Text style={{ fontSize: 12 * scaleFactor, color: theme.textMuted, fontWeight: '600' }}>
                      7-day rate
                    </Text>
                  </View>
                </View>

                <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
                  <Text style={[styles.sectionTitle, { color: theme.text }]}>Last 7 days</Text>
                  <View style={styles.barsRow}>
                    {weeklyBars.map((bar) => (
                      <View key={bar.dateKey} style={styles.barCol}>
                        <Text style={{ fontSize: 10, color: theme.textMuted, fontWeight: '600' }}>
                          {bar.percent}%
                        </Text>
                        <View style={[styles.barTrack, { backgroundColor: theme.cardMuted }]}>
                          <View
                            style={[
                              styles.barFill,
                              {
                                height: `${Math.max(6, bar.percent)}%`,
                                backgroundColor: bar.isToday ? theme.primary : theme.success,
                              },
                            ]}
                          />
                        </View>
                        <Text
                          style={{
                            fontSize: 11,
                            color: bar.isToday ? theme.primary : theme.textMuted,
                            fontWeight: '700',
                          }}
                        >
                          {bar.label}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>

                <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
                  <View style={styles.heatHeader}>
                    <Text style={[styles.sectionTitle, { color: theme.text }]}>10-week calendar</Text>
                    <View style={styles.legendRow}>
                      <Text style={{ fontSize: 10, color: theme.textMuted }}>Less</Text>
                      {theme.heatColors.map((c, idx) => (
                        <View key={idx} style={[styles.legendCell, { backgroundColor: c }]} />
                      ))}
                      <Text style={{ fontSize: 10, color: theme.textMuted }}>More</Text>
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
                                borderColor: cell.isToday ? theme.text : 'transparent',
                                borderWidth: cell.isToday ? 1.5 : 0,
                              },
                            ]}
                          />
                        ))}
                      </View>
                    ))}
                  </View>
                </View>

                <Text style={[styles.sectionTitle, { color: theme.text, marginTop: 4 }]}>
                  By habit (14-day rate)
                </Text>
                {activeHabits.map((h) => {
                  const s = computeHabitStreak(h, logsMap, todayKey);
                  const accent = theme.habitAccents[h.type] ?? theme.habitAccents.custom;
                  return (
                    <View
                      key={h.id}
                      style={[styles.habitStatRow, { backgroundColor: theme.card, borderColor: theme.border }]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 15 * scaleFactor, fontWeight: '700', color: theme.text }}>
                          {h.name}
                        </Text>
                        <Text style={{ fontSize: 12 * scaleFactor, color: theme.textMuted, marginTop: 2 }}>
                          Streak: {s.current}d · Best: {s.best}d
                        </Text>
                      </View>
                      <View style={[styles.ratePill, { backgroundColor: accent.bg }]}>
                        <Text style={{ fontSize: 14 * scaleFactor, fontWeight: '800', color: accent.color }}>
                          {s.completionRate14d}%
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </>
            )}

            {/* 4. Courses */}
            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionHeader, { color: theme.text, fontSize: 17 * scaleFactor }]}>
                Courses
              </Text>
              <Text style={{ fontSize: 13 * scaleFactor, fontWeight: '700', color: theme.textMuted }}>
                {summary.activeCourses.length} active
              </Text>
            </View>
            {summary.activeCourses.length === 0 ? (
              <View style={[styles.emptyCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <Text style={{ fontSize: 14 * scaleFactor, fontWeight: '700', color: theme.text }}>
                  No active courses yet
                </Text>
                <Pressable
                  onPress={() => router.push('/create-course')}
                  style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                  accessibilityRole="button"
                >
                  <Ionicons name="book-outline" size={18} color="#ffffff" />
                  <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 14 * scaleFactor }}>
                    Create course
                  </Text>
                </Pressable>
              </View>
            ) : (
              summary.activeCourses.map((row) => {
                const behind = row.overdueCount > 0;
                const statusLabel = behind
                  ? `${row.overdueCount} ${row.overdueCount === 1 ? 'to-do' : 'to-dos'} behind`
                  : 'On track';
                return (
                  <Pressable
                    key={row.course.id}
                    onPress={() => router.push(`/course/${row.course.id}`)}
                    style={[styles.courseCard, { backgroundColor: theme.card, borderColor: theme.border }]}
                    accessibilityRole="button"
                  >
                    <View style={styles.courseTopRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 16 * scaleFactor, fontWeight: '800', color: theme.text }}>
                          {row.course.title}
                        </Text>
                        <Text style={{ fontSize: 12 * scaleFactor, color: theme.textMuted, marginTop: 2 }}>
                          {row.completed}/{row.total} to-dos · {row.percent}% done
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.statusTag,
                          { backgroundColor: behind ? theme.warningBg : theme.successBg },
                        ]}
                      >
                        <Ionicons
                          name={behind ? 'alert-circle-outline' : 'checkmark-circle-outline'}
                          size={14}
                          color={behind ? theme.warning : theme.success}
                        />
                        <Text
                          style={{
                            fontSize: 11 * scaleFactor,
                            fontWeight: '700',
                            color: behind ? theme.warning : theme.success,
                          }}
                        >
                          {statusLabel}
                        </Text>
                      </View>
                    </View>

                    <View style={[styles.progressTrack, { backgroundColor: theme.cardMuted }]}>
                      <View
                        style={[
                          styles.progressFill,
                          { width: `${row.percent}%`, backgroundColor: theme.primary },
                        ]}
                      />
                    </View>

                    <View style={styles.courseBottomRow}>
                      <Text
                        numberOfLines={1}
                        style={{ fontSize: 12 * scaleFactor, color: theme.textMuted, flex: 1 }}
                      >
                        {row.nextTask
                          ? `Next: ${row.nextTask.title} (${row.nextTask.dueDate})`
                          : 'All to-dos completed'}
                      </Text>
                      <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
                    </View>
                  </Pressable>
                );
              })
            )}
          </>
        )}

        <View style={{ height: 120 + insets.bottom }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  container: { padding: 16, gap: 14 },
  sectionHeader: { fontWeight: '800', marginTop: 4 },
  sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  statGrid: { flexDirection: 'row', gap: 10 },
  statCard: {
    flex: 1,
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    alignItems: 'center',
    gap: 6,
  },
  statIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 20, borderWidth: 1, padding: 16, gap: 12 },
  inlineNotice: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  overdueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    minHeight: 52,
  },
  statusTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  sectionTitle: { fontSize: 16, fontWeight: '800' },
  barsRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', height: 136, gap: 8 },
  barCol: { flex: 1, alignItems: 'center', gap: 6, height: '100%' },
  barTrack: { flex: 1, width: '100%', maxWidth: 28, borderRadius: 10, justifyContent: 'flex-end', overflow: 'hidden' },
  barFill: { width: '100%', borderRadius: 10 },
  heatHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendCell: { width: 10, height: 10, borderRadius: 3 },
  heatGrid: { flexDirection: 'row', justifyContent: 'space-between', gap: 5 },
  heatCol: { flex: 1, gap: 5 },
  heatCell: { aspectRatio: 1, borderRadius: 5 },
  habitStatRow: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
  },
  ratePill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  courseCard: { borderRadius: 20, borderWidth: 1, padding: 16, gap: 10, minHeight: 48 },
  courseTopRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  courseBottomRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  progressTrack: { height: 7, borderRadius: 999, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 999 },
  emptyCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    alignItems: 'center',
    gap: 12,
  },
  emptyIcon: { width: 52, height: 52, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  emptyActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center', marginTop: 4 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 14,
    minHeight: 48,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    minHeight: 48,
  },
});
