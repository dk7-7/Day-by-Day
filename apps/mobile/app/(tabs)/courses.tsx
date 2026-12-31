import React, { useCallback, useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { computeCourseProgress, type Course } from '@cadence/shared';
import {
  AnimatedProgressBar,
  AppText,
  CourseBadgeIcon,
  PressableScale,
} from '../../src/components/ui';
import { localDb } from '../../src/db/sqlite';
import { useAppStore } from '../../src/store/useAppStore';
import { getTextScaleFactor, RADIUS, SPACING, useAppTheme } from '../../src/theme';

export default function CoursesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { courses, profile, removeCourse } = useAppStore();
  const theme = useAppTheme(profile?.theme);
  const scaleFactor = getTextScaleFactor(profile?.textScale);
  const [hasDraft, setHasDraft] = useState(false);
  const [menuCourse, setMenuCourse] = useState<Course | null>(null);

  useFocusEffect(
    useCallback(() => {
      localDb.loadCourseDraft().then((d) => {
        setHasDraft(Boolean(d && (d.title.trim() || d.tasks.length > 0)));
      });
    }, []),
  );

  const activeCourses = useMemo(
    () => courses.filter((c) => c.status !== 'archived'),
    [courses],
  );

  const confirmDelete = (course: Course) => {
    setMenuCourse(null);
    Alert.alert(
      'Delete course',
      `Delete "${course.title}"? This removes all its to-dos and cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => void removeCourse(course.id),
        },
      ],
    );
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={[styles.container, { paddingBottom: 108 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <AppText weight="bold" style={{ fontSize: 27 * scaleFactor, color: theme.text }}>
            Courses
          </AppText>
          <PressableScale
            haptic
            onPress={() => router.push('/create-course')}
            accessibilityRole="button"
            style={[styles.createBtn, { backgroundColor: theme.primary }]}
          >
            <Ionicons name={hasDraft ? 'document-text-outline' : 'add'} size={18} color="#FFFFFF" />
            <AppText weight="semibold" style={{ color: '#FFFFFF', fontSize: 13 * scaleFactor }}>
              {hasDraft ? 'Resume draft' : 'Create course'}
            </AppText>
          </PressableScale>
        </View>

        {activeCourses.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <View style={[styles.emptyIcon, { backgroundColor: theme.primarySoft }]}>
              <Ionicons name="book-outline" size={26} color={theme.primary} />
            </View>
            <AppText weight="semibold" style={{ fontSize: 18 * scaleFactor, color: theme.text }}>
              Build your own course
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
              Turn any learning plan into daily to-dos with flexible pacing and automatic rescheduling.
            </AppText>
            <PressableScale
              haptic
              onPress={() => router.push('/create-course')}
              style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
            >
              <AppText weight="semibold" style={{ color: '#FFFFFF', fontSize: 14 * scaleFactor }}>
                Create course
              </AppText>
            </PressableScale>
          </View>
        ) : (
          activeCourses.map((course) => {
            const stats = computeCourseProgress(course);
            const isDone = stats.percent >= 100;
            return (
              <PressableScale
                key={course.id}
                onPress={() => router.push({ pathname: '/course/[id]', params: { id: course.id } })}
                style={[
                  styles.card,
                  {
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                  },
                ]}
              >
                <View style={styles.cardTop}>
                  <CourseBadgeIcon courseId={course.id} theme={theme} isDone={isDone} size={42} />

                  <View style={{ flex: 1 }}>
                    <AppText
                      weight="semibold"
                      numberOfLines={1}
                      style={{ fontSize: 16 * scaleFactor, color: theme.text }}
                    >
                      {course.title}
                    </AppText>
                    <AppText
                      weight="regular"
                      style={{ fontSize: 12 * scaleFactor, color: theme.textMuted, marginTop: 2 }}
                    >
                      {course.days} days · {course.minutesPerDay} min/day ·{' '}
                      <AppText style={{ textTransform: 'capitalize' }}>{course.level}</AppText>
                    </AppText>
                  </View>

                  <View style={styles.rightStats}>
                    <AppText
                      weight="bold"
                      tabular
                      style={{
                        fontSize: 15 * scaleFactor,
                        color: isDone ? theme.success : theme.text,
                      }}
                    >
                      {stats.percent}%
                    </AppText>
                    <AppText
                      weight="regular"
                      tabular
                      style={{ fontSize: 11 * scaleFactor, color: theme.textMuted }}
                    >
                      {stats.completed}/{stats.total}
                    </AppText>
                  </View>

                  <Pressable
                    onPress={() => setMenuCourse(course)}
                    accessibilityRole="button"
                    accessibilityLabel={`More options for ${course.title}`}
                    style={styles.menuBtn}
                  >
                    <Ionicons name="ellipsis-vertical" size={18} color={theme.textMuted} />
                  </Pressable>
                </View>

                <AnimatedProgressBar
                  percent={stats.percent}
                  color={isDone ? theme.success : theme.primary}
                  trackColor={theme.cardMuted}
                  height={5}
                />

                <View style={[styles.nextRow, { borderTopColor: theme.border }]}>
                  <Ionicons
                    name={stats.nextTask ? 'arrow-forward-circle-outline' : 'checkmark-circle-outline'}
                    size={15}
                    color={stats.nextTask ? theme.textMuted : theme.success}
                  />
                  <AppText
                    weight="medium"
                    numberOfLines={1}
                    style={{
                      flex: 1,
                      fontSize: 12 * scaleFactor,
                      color: stats.nextTask ? theme.textMuted : theme.success,
                    }}
                  >
                    {stats.nextTask
                      ? `Next: Day ${stats.nextTask.dayNumber} · ${stats.nextTask.title}`
                      : 'All to-dos completed'}
                  </AppText>
                </View>
              </PressableScale>
            );
          })
        )}
      </ScrollView>

      <Modal
        visible={Boolean(menuCourse)}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuCourse(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setMenuCourse(null)}>
          <View style={[styles.menuSheet, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <AppText
              weight="semibold"
              style={{ fontSize: 16 * scaleFactor, color: theme.text, marginBottom: 4 }}
            >
              {menuCourse?.title}
            </AppText>
            <Pressable
              onPress={() => {
                const c = menuCourse;
                setMenuCourse(null);
                if (c) router.push({ pathname: '/create-course', params: { id: c.id } });
              }}
              style={[styles.menuRow, { borderBottomColor: theme.border }]}
            >
              <Ionicons name="create-outline" size={20} color={theme.primary} />
              <AppText weight="medium" style={{ fontSize: 15 * scaleFactor, color: theme.text }}>
                Edit course
              </AppText>
            </Pressable>
            <Pressable
              onPress={() => {
                if (menuCourse) confirmDelete(menuCourse);
              }}
              style={styles.menuRow}
            >
              <Ionicons name="trash-outline" size={20} color={theme.danger} />
              <AppText weight="medium" style={{ fontSize: 15 * scaleFactor, color: theme.danger }}>
                Delete course
              </AppText>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { paddingHorizontal: SPACING.md, paddingTop: SPACING.md, gap: 12 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    marginBottom: 4,
  },
  createBtn: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: RADIUS.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  emptyCard: {
    borderRadius: RADIUS.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 28,
    alignItems: 'center',
    gap: 10,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  primaryBtn: {
    minHeight: 48,
    paddingHorizontal: 22,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  card: {
    borderRadius: RADIUS.lg + 2,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.md,
    gap: 12,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rightStats: {
    alignItems: 'flex-end',
  },
  menuBtn: {
    width: 36,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -6,
  },
  nextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
    padding: SPACING.md,
  },
  menuSheet: {
    borderRadius: RADIUS.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.md,
    gap: 4,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 50,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
