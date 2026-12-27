import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  computeHabitStreak,
  computeHeatMap,
  computeOverallStreaks,
  computeWeeklyBars,
  logsArrayToMap,
  toLocalDateKeyInTimezone,
} from '@cadence/shared';
import { useAppStore } from '../../src/store/useAppStore';
import { getTextScaleFactor, useAppTheme } from '../../src/theme';

export default function ProgressScreen() {
  const { habits, logs, profile } = useAppStore();
  const theme = useAppTheme(profile?.theme);
  const scaleFactor = getTextScaleFactor(profile?.textScale);

  const todayKey = toLocalDateKeyInTimezone(profile?.timezone || 'UTC');
  const logsMap = useMemo(() => logsArrayToMap(logs), [logs]);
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

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={{ fontSize: 24 * scaleFactor, fontWeight: '800', color: theme.text }}>
          Progress
        </Text>

        {/* Summary Cards */}
        <View style={styles.statGrid}>
          <View style={[styles.statCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={{ fontSize: 24 * scaleFactor, fontWeight: '800', color: theme.primary }}>
              {streaks.current}d
            </Text>
            <Text style={{ fontSize: 12 * scaleFactor, color: theme.textMuted }}>Current streak</Text>
          </View>
          <View style={[styles.statCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={{ fontSize: 24 * scaleFactor, fontWeight: '800', color: theme.text }}>
              {streaks.best}d
            </Text>
            <Text style={{ fontSize: 12 * scaleFactor, color: theme.textMuted }}>Best streak</Text>
          </View>
          <View style={[styles.statCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={{ fontSize: 24 * scaleFactor, fontWeight: '800', color: theme.success }}>
              {streaks.weekRate}%
            </Text>
            <Text style={{ fontSize: 12 * scaleFactor, color: theme.textMuted }}>7-day rate</Text>
          </View>
        </View>

        {/* Weekly Bars */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Last 7 days</Text>
          <View style={styles.barsRow}>
            {weeklyBars.map((bar) => (
              <View key={bar.dateKey} style={styles.barCol}>
                <View style={[styles.barTrack, { backgroundColor: theme.cardMuted }]}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        height: `${Math.max(4, bar.percent)}%`,
                        backgroundColor: bar.isToday ? theme.primary : theme.success,
                      },
                    ]}
                  />
                </View>
                <Text style={{ fontSize: 11, color: bar.isToday ? theme.primary : theme.textMuted, fontWeight: '600' }}>
                  {bar.label}
                </Text>
              </View>
            ))}
          </View>
        </View>

        {/* 10-Week Heat Map */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>10-week calendar</Text>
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

        {/* Per-Habit Breakdown */}
        <Text style={[styles.sectionTitle, { color: theme.text }]}>By habit (14-day rate)</Text>
        {activeHabits.map((h) => {
          const s = computeHabitStreak(h, logsMap, todayKey);
          return (
            <View
              key={h.id}
              style={[styles.habitStatRow, { backgroundColor: theme.card, borderColor: theme.border }]}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15 * scaleFactor, fontWeight: '600', color: theme.text }}>
                  {h.name}
                </Text>
                <Text style={{ fontSize: 12 * scaleFactor, color: theme.textMuted }}>
                  Streak: {s.current}d · Best: {s.best}d
                </Text>
              </View>
              <Text style={{ fontSize: 16 * scaleFactor, fontWeight: '700', color: theme.primary }}>
                {s.completionRate14d}%
              </Text>
            </View>
          );
        })}

        <View style={{ height: 96 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { padding: 16, gap: 12 },
  statGrid: { flexDirection: 'row', gap: 10 },
  statCard: { flex: 1, borderRadius: 14, borderWidth: 1, padding: 14, alignItems: 'center', gap: 4 },
  card: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 12 },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  barsRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', height: 120, gap: 8 },
  barCol: { flex: 1, alignItems: 'center', gap: 6, height: '100%' },
  barTrack: { flex: 1, width: '100%', maxWidth: 26, borderRadius: 8, justifyContent: 'flex-end', overflow: 'hidden' },
  barFill: { width: '100%', borderRadius: 8 },
  heatGrid: { flexDirection: 'row', justifyContent: 'space-between', gap: 4 },
  heatCol: { flex: 1, gap: 4 },
  heatCell: { aspectRatio: 1, borderRadius: 4 },
  habitStatRow: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
  },
});
