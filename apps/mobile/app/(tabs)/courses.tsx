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
  const overBudget = budgetUsage.totalMinutes > budget;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 26 * scaleFactor, fontWeight: '800', color: theme.text }}>
              Courses
            </Text>
            <View style={styles.budgetRow}>
              <Ionicons
                name="time-outline"
                size={14}
                color={overBudget ? theme.warning : theme.textMuted}
              />
              <Text
                style={{
                  fontSize: 13 * scaleFactor,
                  color: overBudget ? theme.warning : theme.textMuted,
                  fontWeight: '600',
                }}
              >
                {budgetUsage.totalMinutes} / {budget} min daily budget today
              </Text>
            </View>
          </View>
          <Pressable
            onPress={() => router.push('/create-course')}
            accessibilityRole="button"
            style={[styles.createBtn, { backgroundColor: theme.primary }]}
          >
            <Ionicons name={hasDraft ? 'document-text-outline' : 'add'} size={18} color="#FFFFFF" />
            <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 14 }}>
              {hasDraft ? 'Resume draft' : 'Create course'}
            </Text>
          </Pressable>
        </View>

        {courses.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <View style={[styles.emptyIcon, { backgroundColor: theme.primarySoft }]}>
              <Ionicons name="book-outline" size={28} color={theme.primary} />
            </View>
            <Text style={{ fontSize: 18 * scaleFactor, fontWeight: '800', color: theme.text }}>
              No courses yet
            </Text>
            <Text
              style={{
                fontSize: 14 * scaleFactor,
                color: theme.textMuted,
                textAlign: 'center',
                lineHeight: 20,
              }}
            >
              Build your own study plan with daily to-dos and track your progress day by day.
            </Text>
            <Pressable
              onPress={() => router.push('/create-course')}
              style={[styles.primaryBtn, { backgroundColor: theme.primary, marginTop: 8 }]}
            >
              <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 15 }}>Create course</Text>
            </Pressable>
          </View>
        ) : (
          courses.map((course) => {
            const stats = computeCourseProgress(course);
            const isDone = stats.percent >= 100;
            return (
              <Pressable
                key={course.id}
                onPress={() => router.push({ pathname: '/course/[id]', params: { id: course.id } })}
                style={[
                  styles.card,
                  {
                    backgroundColor: theme.card,
                    borderColor: isDone ? theme.success : theme.border,
                    shadowColor: theme.isDark ? '#000' : '#0F172A',
                  },
                ]}
              >
                <View style={styles.cardTop}>
                  <View style={[styles.courseIcon, { backgroundColor: isDone ? theme.successBg : theme.primarySoft }]}>
                    <Ionicons
                      name={isDone ? 'checkmark-done' : 'book'}
                      size={20}
                      color={isDone ? theme.success : theme.primary}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 17 * scaleFactor, fontWeight: '800', color: theme.text }}>
                      {course.title}
                    </Text>
                    <Text style={{ fontSize: 12 * scaleFactor, color: theme.textMuted, marginTop: 2 }}>
                      {course.days} days · {course.minutesPerDay} min/day ·{' '}
                      <Text style={{ textTransform: 'capitalize' }}>{course.level}</Text>
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.pctBadge,
                      { backgroundColor: isDone ? theme.successBg : theme.primarySoft },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 13 * scaleFactor,
                        fontWeight: '800',
                        color: isDone ? theme.success : theme.primary,
                      }}
                    >
                      {stats.percent}%
                    </Text>
                  </View>
                </View>

                <View style={[styles.barTrack, { backgroundColor: theme.cardMuted }]}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        width: `${stats.percent}%`,
                        backgroundColor: isDone ? theme.success : theme.primary,
                      },
                    ]}
                  />
                </View>

                <View style={styles.cardFooter}>
                  <Text style={{ fontSize: 12 * scaleFactor, color: theme.textMuted }}>
                    {stats.completed} / {stats.total} tasks
                  </Text>
                  {stats.nextTask ? (
                    <Text
                      style={{ flex: 1, textAlign: 'right', fontSize: 12 * scaleFactor, color: theme.text, fontWeight: '600' }}
                      numberOfLines={1}
                    >
                      Next: D{stats.nextTask.dayNumber} · {stats.nextTask.title}
                    </Text>
                  ) : (
                    <Text style={{ fontSize: 12 * scaleFactor, color: theme.success, fontWeight: '700' }}>
                      Completed
                    </Text>
                  )}
                </View>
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
  container: { padding: 16, gap: 14 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  budgetRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  createBtn: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  emptyCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 28,
    alignItems: 'center',
    gap: 10,
  },
  emptyIcon: {
    width: 60,
    height: 60,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  primaryBtn: { minHeight: 48, paddingHorizontal: 24, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 12,
    elevation: 2,
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  courseIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  pctBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  barTrack: { height: 8, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
  cardFooter: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
