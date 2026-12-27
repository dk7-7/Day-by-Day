import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  computeCourseProgress,
  groupTasksByWeek,
  toLocalDateKeyInTimezone,
} from '@cadence/shared';
import { useAppStore } from '../../src/store/useAppStore';
import { useAppTheme } from '../../src/theme';

export default function CourseDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { courses, profile, toggleCourseTask, rescheduleCourse, removeCourse } = useAppStore();
  const theme = useAppTheme(profile?.theme);

  const course = courses.find((c) => c.id === id);
  const [expandedWeek, setExpandedWeek] = useState<number>(1);
  const [banner, setBanner] = useState<string | null>(null);

  const weeks = useMemo(() => (course ? groupTasksByWeek(course.tasks) : []), [course]);
  const stats = useMemo(() => (course ? computeCourseProgress(course) : null), [course]);

  if (!course || !stats) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]}>
        <View style={{ padding: 20 }}>
          <Text style={{ color: theme.text, fontSize: 16 }}>Course not found.</Text>
          <Pressable onPress={() => router.back()} style={{ marginTop: 12 }}>
            <Text style={{ color: theme.primary, fontWeight: '600' }}>Go back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const todayKey = toLocalDateKeyInTimezone(profile?.timezone || 'UTC');
  const hasOverdue = course.tasks.some((t) => !t.doneAt && t.dueDate < todayKey);

  const handleReschedule = async () => {
    const count = await rescheduleCourse(course.id, todayKey);
    setBanner(count > 0 ? `Shifted ${count} unfinished task(s) starting today.` : 'No overdue tasks to shift.');
  };

  const handleDelete = async () => {
    await removeCourse(course.id);
    router.replace('/(tabs)/courses');
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top', 'bottom', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} accessibilityLabel="Go back" style={styles.backBtn}>
            <Ionicons name="arrow-back" size={22} color={theme.text} />
          </Pressable>
          <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
            {course.title}
          </Text>
          <Pressable
            onPress={() => router.push({ pathname: '/create-course', params: { id: course.id } })}
            accessibilityLabel="Edit course"
            style={styles.backBtn}
          >
            <Ionicons name="create-outline" size={20} color={theme.primary} />
          </Pressable>
          <Pressable onPress={() => void handleDelete()} accessibilityLabel="Delete course" style={styles.backBtn}>
            <Ionicons name="trash-outline" size={20} color={theme.danger} />
          </Pressable>
        </View>

        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <Text style={{ color: theme.text, fontWeight: '700', fontSize: 16 }}>
            {stats.percent}% complete ({stats.completed} / {stats.total} tasks)
          </Text>
          <Text style={{ color: theme.textMuted, fontSize: 13 }}>
            {course.days} days · {course.minutesPerDay} min/day · {course.level}
          </Text>
          {hasOverdue && (
            <Pressable
              onPress={() => void handleReschedule()}
              style={[styles.reschedBtn, { backgroundColor: theme.primary }]}
            >
              <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>
                Reschedule unfinished tasks from today
              </Text>
            </Pressable>
          )}
        </View>

        {banner ? (
          <Text style={{ color: theme.primary, fontWeight: '600', fontSize: 13 }}>{banner}</Text>
        ) : null}

        {weeks.map(({ week, tasks }) => {
          const open = expandedWeek === week;
          const doneCount = tasks.filter((t) => Boolean(t.doneAt)).length;
          return (
            <View
              key={week}
              style={[styles.weekCard, { backgroundColor: theme.card, borderColor: theme.border }]}
            >
              <Pressable onPress={() => setExpandedWeek(open ? 0 : week)} style={styles.weekHeader}>
                <Text style={{ color: theme.text, fontWeight: '700', fontSize: 15 }}>
                  Week {week} ({doneCount}/{tasks.length})
                </Text>
                <Ionicons
                  name={open ? 'chevron-up' : 'chevron-down'}
                  size={20}
                  color={theme.textMuted}
                />
              </Pressable>

              {open &&
                tasks.map((task) => {
                  const done = Boolean(task.doneAt);
                  return (
                    <Pressable
                      key={task.id}
                      onPress={() => void toggleCourseTask(task.id, !done)}
                      style={[styles.taskRow, { borderTopColor: theme.border }]}
                    >
                      <View
                        style={[
                          styles.checkBox,
                          {
                            backgroundColor: done ? theme.success : 'transparent',
                            borderColor: done ? theme.success : theme.border,
                          },
                        ]}
                      >
                        {done ? <Ionicons name="checkmark" size={18} color="#FFFFFF" /> : null}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text
                          style={{
                            color: theme.text,
                            fontWeight: '600',
                            textDecorationLine: done ? 'line-through' : 'none',
                          }}
                        >
                          {task.title}
                        </Text>
                        <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                          Day {task.dayNumber} · {task.dueDate} · {task.estMinutes} min
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { padding: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  backBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 20, fontWeight: '800' },
  card: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 8 },
  reschedBtn: { minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  weekCard: { borderRadius: 14, borderWidth: 1, overflow: 'hidden' },
  weekHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 14,
    minHeight: 50,
  },
  taskRow: { borderTopWidth: 1, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  checkBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
