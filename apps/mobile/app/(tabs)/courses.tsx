import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  computeCourseProgress,
  computeDailyCourseMinutes,
  toLocalDateKeyInTimezone,
} from '@cadence/shared';
import { localDb } from '../../src/db/sqlite';
import { useAppStore } from '../../src/store/useAppStore';
import { getTextScaleFactor, useAppTheme } from '../../src/theme';

export default function CoursesScreen() {
  const router = useRouter();
  const { courses, profile } = useAppStore();
  const theme = useAppTheme(profile?.theme);
  const scaleFactor = getTextScaleFactor(profile?.textScale);
  const [hasDraft, setHasDraft] = useState(false);

  useFocusEffect(
    useCallback(() => {
      localDb.loadCourseDraft().then((d) => {
        setHasDraft(Boolean(d && (d.title.trim() || d.tasks.length > 0)));
      });
    }, []),
  );

  const todayKey = toLocalDateKeyInTimezone(profile?.timezone || 'UTC');
  const budgetUsage = useMemo(() => computeDailyCourseMinutes(courses, todayKey), [courses, todayKey]);
  const budget = profile?.dailyStudyBudgetMinutes ?? 60;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 24 * scaleFactor, fontWeight: '800', color: theme.text }}>
              Courses
            </Text>
            <Text style={{ fontSize: 13 * scaleFactor, color: theme.textMuted }}>
              {budgetUsage.totalMinutes} / {budget} min daily study budget used today
            </Text>
          </View>
          <Pressable
            onPress={() => router.push('/create-course')}
            accessibilityRole="button"
            style={[styles.createBtn, { backgroundColor: theme.primary }]}
          >
            <Ionicons name="add" size={18} color="#FFFFFF" />
            <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 14 }}>
              {hasDraft ? 'Resume draft' : 'Create course'}
            </Text>
          </Pressable>
        </View>

        {courses.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={{ fontSize: 16 * scaleFactor, fontWeight: '700', color: theme.text }}>
              No courses yet
            </Text>
            <Text style={{ fontSize: 14 * scaleFactor, color: theme.textMuted, marginTop: 6 }}>
              Build your own study plan with daily to-dos and track your progress day by day.
            </Text>
            <Pressable
              onPress={() => router.push('/create-course')}
              style={[styles.primaryBtn, { backgroundColor: theme.primary, marginTop: 14 }]}
            >
              <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Create course</Text>
            </Pressable>
          </View>
        ) : (
          courses.map((course) => {
            const stats = computeCourseProgress(course);
            return (
              <Pressable
                key={course.id}
                onPress={() => router.push({ pathname: '/course/[id]', params: { id: course.id } })}
                style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}
              >
                <View style={styles.cardTop}>
                  <Text style={{ flex: 1, fontSize: 17 * scaleFactor, fontWeight: '700', color: theme.text }}>
                    {course.title}
                  </Text>
                  <Text style={{ fontSize: 14 * scaleFactor, fontWeight: '700', color: theme.primary }}>
                    {stats.percent}%
                  </Text>
                </View>

                <View style={[styles.barTrack, { backgroundColor: theme.cardMuted }]}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        width: `${stats.percent}%`,
                        backgroundColor: stats.percent >= 100 ? theme.success : theme.primary,
                      },
                    ]}
                  />
                </View>

                <Text style={{ fontSize: 13 * scaleFactor, color: theme.textMuted }}>
                  {stats.completed} / {stats.total} tasks · {course.minutesPerDay} min/day · {course.level}
                </Text>

                {stats.nextTask ? (
                  <Text style={{ fontSize: 13 * scaleFactor, color: theme.text, marginTop: 4 }} numberOfLines={1}>
                    Next: Day {stats.nextTask.dayNumber} — {stats.nextTask.title}
                  </Text>
                ) : (
                  <Text style={{ fontSize: 13 * scaleFactor, color: theme.success, fontWeight: '600', marginTop: 4 }}>
                    Course completed
                  </Text>
                )}
              </Pressable>
            );
          })
        )}

        <View style={{ height: 96 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { padding: 16, gap: 12 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  createBtn: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  emptyCard: { borderRadius: 16, borderWidth: 1, padding: 20 },
  primaryBtn: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 8 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  barTrack: { height: 8, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
});
