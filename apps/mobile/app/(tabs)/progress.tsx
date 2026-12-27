import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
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
        <Text style={{ fontSize: 26 * scaleFactor, fontWeight: '800', color: theme.text }}>
          Progress
        </Text>

        <View style={styles.statGrid}>
          <View style={[styles.statCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <View style={[styles.statIcon, { backgroundColor: theme.primarySoft }]}>
              <Ionicons name="flame" size={18} color={theme.primary} />
            </View>
            <Text style={{ fontSize: 22 * scaleFactor, fontWeight: '800', color: theme.text }}>
              {streaks.current}d
            </Text>
            <Text style={{ fontSize: 12 * scaleFactor, color: theme.textMuted, fontWeight: '600' }}>
              Current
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
              Best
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

        <View style={{ height: 96 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { padding: 16, gap: 14 },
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
  card: { borderRadius: 20, borderWidth: 1, padding: 16, gap: 14 },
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
});
