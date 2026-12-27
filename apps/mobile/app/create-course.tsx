import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  BackHandler,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  addDays,
  LIMITS,
  parseBulkCourseTasks,
  toLocalDateKeyInTimezone,
  type CourseDraft,
  type CourseDraftTask,
  type CourseLevel,
} from '@cadence/shared';
import { localDb } from '../src/db/sqlite';
import { useAppStore } from '../src/store/useAppStore';
import { useAppTheme } from '../src/theme';

function makeTaskId() {
  return `task_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export default function CreateCourseScreen() {
  const { id: editingCourseId } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const { courses, profile, saveCourse } = useAppStore();
  const theme = useAppTheme(profile?.theme);

  const todayKey = toLocalDateKeyInTimezone(profile?.timezone || 'UTC');
  const existingCourse = editingCourseId
    ? courses.find((c) => c.id === editingCourseId)
    : undefined;

  const [ready, setReady] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [title, setTitle] = useState('');
  const [level, setLevel] = useState<CourseLevel>('intermediate');
  const [daysInput, setDaysInput] = useState('14');
  const [minutesInput, setMinutesInput] = useState('30');
  const [startDate, setStartDate] = useState(todayKey);
  const [tasks, setTasks] = useState<CourseDraftTask[]>([]);

  const [activeDay, setActiveDay] = useState(1);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskMinutes, setTaskMinutes] = useState('20');
  const [taskNotes, setTaskNotes] = useState('');
  const [copySourceTask, setCopySourceTask] = useState<CourseDraftTask | null>(null);
  const [copyTargets, setCopyTargets] = useState<number[]>([]);
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const totalDays = Math.max(
    LIMITS.MIN_COURSE_DAYS,
    Math.min(LIMITS.MAX_COURSE_DAYS, Math.round(Number(daysInput) || 14)),
  );
  const minutesPerDay = Math.max(
    LIMITS.MIN_MINUTES_PER_DAY,
    Math.min(LIMITS.MAX_MINUTES_PER_DAY, Math.round(Number(minutesInput) || 30)),
  );

  // Load existing course (when editing) or persisted draft (when creating)
  useEffect(() => {
    let mounted = true;
    (async () => {
      if (existingCourse) {
        setTitle(existingCourse.title);
        setLevel(existingCourse.level);
        setDaysInput(String(existingCourse.days));
        setMinutesInput(String(existingCourse.minutesPerDay));
        setStartDate(existingCourse.startDate);
        setTasks(
          existingCourse.tasks.map((t) => ({
            id: t.id,
            dayNumber: t.dayNumber,
            orderIndex: t.orderIndex,
            title: t.title,
            details: t.details,
            estMinutes: t.estMinutes,
          })),
        );
      } else {
        const draft = await localDb.loadCourseDraft();
        if (mounted && draft && !draft.editingCourseId) {
          setStep(draft.step);
          setTitle(draft.title);
          setLevel(draft.level);
          setDaysInput(String(draft.days));
          setMinutesInput(String(draft.minutesPerDay));
          setStartDate(draft.startDate);
          setTasks(draft.tasks);
        }
      }
      if (mounted) setReady(true);
    })();
    return () => {
      mounted = false;
    };
  }, [existingCourse?.id]);

  // Persist draft on every change when creating a new course
  useEffect(() => {
    if (!ready || existingCourse) return;
    const draft: CourseDraft = {
      step,
      title,
      level,
      days: totalDays,
      minutesPerDay,
      startDate,
      tasks,
      updatedAt: new Date().toISOString(),
    };
    void localDb.saveCourseDraft(draft);
  }, [ready, existingCourse, step, title, level, totalDays, minutesPerDay, startDate, tasks]);

  // Android hardware back button: Step 2 -> Step 1, Step 1 -> back
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (copySourceTask) {
        setCopySourceTask(null);
        return true;
      }
      if (step === 2) {
        setStep(1);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [step, copySourceTask]);

  const dayTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.dayNumber === activeDay)
        .sort((a, b) => a.orderIndex - b.orderIndex),
    [tasks, activeDay],
  );

  const dayMinutesMap = useMemo(() => {
    const map = new Map<number, number>();
    for (const t of tasks) {
      map.set(t.dayNumber, (map.get(t.dayNumber) ?? 0) + t.estMinutes);
    }
    return map;
  }, [tasks]);

  const activeDayMinutes = dayMinutesMap.get(activeDay) ?? 0;

  const validateStep1 = (): boolean => {
    setError(null);
    if (!title.trim()) {
      setError('Enter a course title.');
      return false;
    }
    const rawDays = Number(daysInput);
    if (!Number.isFinite(rawDays) || rawDays < LIMITS.MIN_COURSE_DAYS || rawDays > LIMITS.MAX_COURSE_DAYS) {
      setError(`Days must be between ${LIMITS.MIN_COURSE_DAYS} and ${LIMITS.MAX_COURSE_DAYS}.`);
      return false;
    }
    const rawMins = Number(minutesInput);
    if (
      !Number.isFinite(rawMins) ||
      rawMins < LIMITS.MIN_MINUTES_PER_DAY ||
      rawMins > LIMITS.MAX_MINUTES_PER_DAY
    ) {
      setError(
        `Minutes per day must be between ${LIMITS.MIN_MINUTES_PER_DAY} and ${LIMITS.MAX_MINUTES_PER_DAY}.`,
      );
      return false;
    }
    if (!LIMITS.DATE_PATTERN.test(startDate)) {
      setError('Start date must be YYYY-MM-DD.');
      return false;
    }
    if (activeDay > rawDays) setActiveDay(1);
    return true;
  };

  const confirmDayReductionIfNeeded = (onConfirmed: () => void) => {
    const droppedCount = tasks.filter((t) => t.dayNumber > totalDays).length;
    if (droppedCount > 0) {
      Alert.alert(
        'Remove extra to-dos?',
        `Reducing the course to ${totalDays} day(s) will remove ${droppedCount} to-do${droppedCount === 1 ? '' : 's'} on later days.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Continue',
            style: 'destructive',
            onPress: () => {
              setTasks((prev) => prev.filter((t) => t.dayNumber <= totalDays));
              onConfirmed();
            },
          },
        ],
      );
      return;
    }
    onConfirmed();
  };

  const handleSaveTask = () => {
    setError(null);
    const clean = taskTitle.trim();
    const mins = Math.max(1, Math.min(LIMITS.MAX_MINUTES_PER_DAY, Math.round(Number(taskMinutes) || 15)));
    if (!clean) {
      setError('Enter a to-do title.');
      return;
    }
    if (editingTaskId) {
      setTasks((prev) =>
        prev.map((t) =>
          t.id === editingTaskId
            ? { ...t, title: clean, estMinutes: mins, details: taskNotes.trim() }
            : t,
        ),
      );
      setEditingTaskId(null);
    } else {
      const nextOrder = dayTasks.length;
      setTasks((prev) => [
        ...prev,
        {
          id: makeTaskId(),
          dayNumber: activeDay,
          orderIndex: nextOrder,
          title: clean,
          details: taskNotes.trim(),
          estMinutes: mins,
        },
      ]);
    }
    setTaskTitle('');
    setTaskMinutes('20');
    setTaskNotes('');
  };

  const handleEditTask = (t: CourseDraftTask) => {
    setEditingTaskId(t.id);
    setTaskTitle(t.title);
    setTaskMinutes(String(t.estMinutes));
    setTaskNotes(t.details);
  };

  const handleDeleteTask = (taskId: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    if (editingTaskId === taskId) {
      setEditingTaskId(null);
      setTaskTitle('');
      setTaskNotes('');
    }
  };

  const handleMoveTask = (taskId: string, dir: -1 | 1) => {
    const idx = dayTasks.findIndex((t) => t.id === taskId);
    const targetIdx = idx + dir;
    if (idx < 0 || targetIdx < 0 || targetIdx >= dayTasks.length) return;
    const reordered = [...dayTasks];
    const [item] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, item);
    const orderMap = new Map(reordered.map((t, i) => [t.id, i]));
    setTasks((prev) =>
      prev.map((t) => (orderMap.has(t.id) ? { ...t, orderIndex: orderMap.get(t.id)! } : t)),
    );
  };

  const openCopyModal = (t: CourseDraftTask) => {
    setCopySourceTask(t);
    setCopyTargets([]);
  };

  const toggleCopyDay = (day: number) => {
    setCopyTargets((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day],
    );
  };

  const handleApplyCopy = () => {
    if (!copySourceTask || copyTargets.length === 0) {
      setCopySourceTask(null);
      return;
    }
    setTasks((prev) => {
      const added: CourseDraftTask[] = [];
      for (const targetDay of copyTargets) {
        if (targetDay === copySourceTask.dayNumber) continue;
        const countOnDay = prev.filter((t) => t.dayNumber === targetDay).length;
        added.push({
          id: makeTaskId(),
          dayNumber: targetDay,
          orderIndex: countOnDay,
          title: copySourceTask.title,
          details: copySourceTask.details,
          estMinutes: copySourceTask.estMinutes,
        });
      }
      return [...prev, ...added];
    });
    setCopySourceTask(null);
    setCopyTargets([]);
  };

  const handleApplyPaste = (spreadAcrossDays: boolean) => {
    const parsed = parseBulkCourseTasks(pasteText, Math.min(30, minutesPerDay));
    if (parsed.length === 0) {
      setError('Paste at least one non-empty line.');
      setPasteModalOpen(false);
      return;
    }
    setTasks((prev) => {
      const next = [...prev];
      parsed.forEach((item, idx) => {
        const targetDay = spreadAcrossDays
          ? Math.min(totalDays, activeDay + idx)
          : activeDay;
        const orderIndex = next.filter((t) => t.dayNumber === targetDay).length;
        next.push({
          id: makeTaskId(),
          dayNumber: targetDay,
          orderIndex,
          title: item.title,
          details: item.details,
          estMinutes: item.estMinutes,
        });
      });
      return next;
    });
    setPasteText('');
    setPasteModalOpen(false);
  };

  const handleSaveCourse = async () => {
    if (!validateStep1()) {
      setStep(1);
      return;
    }
    const validTasks = tasks.filter((t) => t.dayNumber >= 1 && t.dayNumber <= totalDays);
    if (validTasks.length === 0) {
      setError('Add at least one to-do before saving.');
      return;
    }

    const now = new Date().toISOString();
    const courseId = existingCourse?.id ?? `course_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const existingTaskMap = new Map(existingCourse?.tasks.map((t) => [t.id, t]) ?? []);

    const saved = await saveCourse({
      id: courseId,
      title: title.trim(),
      days: totalDays,
      minutesPerDay,
      level,
      startDate,
      status: existingCourse?.status ?? 'active',
      createdAt: existingCourse?.createdAt ?? now,
      updatedAt: now,
      tasks: validTasks.map((t) => {
        const prevTask = existingTaskMap.get(t.id);
        const keepCompletedDue = Boolean(prevTask?.doneAt);
        return {
          id: t.id,
          courseId,
          dayNumber: t.dayNumber,
          weekNumber: Math.ceil(t.dayNumber / 7),
          orderIndex: t.orderIndex,
          dueDate: keepCompletedDue ? prevTask!.dueDate : addDays(startDate, t.dayNumber - 1),
          title: t.title,
          details: t.details,
          estMinutes: t.estMinutes,
          kind: prevTask?.kind ?? 'learn',
          doneAt: prevTask?.doneAt ?? null,
          updatedAt: now,
        };
      }),
    });

    if (!existingCourse) {
      await localDb.saveCourseDraft(null);
    }
    router.replace({ pathname: '/course/[id]', params: { id: saved.id } });
  };

  const handleDiscardDraft = async () => {
    if (!existingCourse) {
      await localDb.saveCourseDraft(null);
    }
    router.back();
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top', 'bottom', 'left', 'right']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'android' ? 'height' : undefined}
      >
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Text style={[styles.title, { color: theme.text }]}>
              {existingCourse ? 'Edit course' : 'Create course'}
            </Text>
            <Pressable onPress={() => void handleDiscardDraft()} style={styles.closeBtn}>
              <Text style={{ color: theme.textMuted, fontSize: 15, fontWeight: '600' }}>
                {existingCourse ? 'Cancel' : 'Discard'}
              </Text>
            </Pressable>
          </View>

          {/* Step Indicator */}
          <View style={styles.stepRow}>
            <Pressable
              onPress={() => setStep(1)}
              style={[
                styles.stepPill,
                { backgroundColor: step === 1 ? theme.primary : theme.cardMuted },
              ]}
            >
              <Text style={{ color: step === 1 ? '#FFFFFF' : theme.text, fontWeight: '700', fontSize: 13 }}>
                1. Course details
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                if (validateStep1()) confirmDayReductionIfNeeded(() => setStep(2));
              }}
              style={[
                styles.stepPill,
                { backgroundColor: step === 2 ? theme.primary : theme.cardMuted },
              ]}
            >
              <Text style={{ color: step === 2 ? '#FFFFFF' : theme.text, fontWeight: '700', fontSize: 13 }}>
                2. Daily to-dos ({tasks.length})
              </Text>
            </Pressable>
          </View>

          {error ? <Text style={{ color: theme.danger, fontWeight: '600' }}>{error}</Text> : null}

          {step === 1 ? (
            <>
              <Text style={[styles.label, { color: theme.textMuted }]}>Course title</Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="e.g. Data Structures & Algorithms"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.card }]}
              />

              <Text style={[styles.label, { color: theme.textMuted }]}>Level</Text>
              <View style={styles.row}>
                {(['beginner', 'intermediate', 'advanced'] as CourseLevel[]).map((lvl) => {
                  const active = level === lvl;
                  return (
                    <Pressable
                      key={lvl}
                      onPress={() => setLevel(lvl)}
                      style={[
                        styles.levelBtn,
                        {
                          backgroundColor: active ? theme.primary : theme.card,
                          borderColor: active ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? '#FFFFFF' : theme.text,
                          fontWeight: '600',
                          textTransform: 'capitalize',
                        }}
                      >
                        {lvl}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.textMuted }]}>Days (1–90)</Text>
                  <TextInput
                    value={daysInput}
                    onChangeText={setDaysInput}
                    keyboardType="number-pad"
                    style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.card }]}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.textMuted }]}>Minutes / day</Text>
                  <TextInput
                    value={minutesInput}
                    onChangeText={setMinutesInput}
                    keyboardType="number-pad"
                    style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.card }]}
                  />
                </View>
              </View>

              <Text style={[styles.label, { color: theme.textMuted }]}>Start date (YYYY-MM-DD)</Text>
              <TextInput
                value={startDate}
                onChangeText={setStartDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.card }]}
              />

              <Pressable
                onPress={() => {
                  if (validateStep1()) confirmDayReductionIfNeeded(() => setStep(2));
                }}
                style={[styles.primaryBtn, { backgroundColor: theme.primary, marginTop: 12 }]}
              >
                <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '700' }}>
                  Next: Add daily to-dos
                </Text>
              </Pressable>
            </>
          ) : (
            <>
              {/* Day Selector Strip */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dayStrip}>
                {Array.from({ length: totalDays }, (_, i) => i + 1).map((dayNum) => {
                  const selected = dayNum === activeDay;
                  const mins = dayMinutesMap.get(dayNum) ?? 0;
                  const over = mins > minutesPerDay;
                  return (
                    <Pressable
                      key={dayNum}
                      onPress={() => setActiveDay(dayNum)}
                      style={[
                        styles.dayChip,
                        {
                          backgroundColor: selected ? theme.primary : theme.card,
                          borderColor: over ? theme.warning : selected ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text style={{ color: selected ? '#FFFFFF' : theme.text, fontWeight: '700', fontSize: 13 }}>
                        Day {dayNum}
                      </Text>
                      <Text
                        style={{
                          color: selected ? '#E2E8F0' : over ? theme.warning : theme.textMuted,
                          fontSize: 11,
                        }}
                      >
                        {mins}m
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <View style={styles.dayMetaRow}>
                <Text style={{ color: theme.text, fontWeight: '700', fontSize: 15 }}>
                  Day {activeDay} · {addDays(startDate, activeDay - 1)}
                </Text>
                <Text
                  style={{
                    color: activeDayMinutes > minutesPerDay ? theme.warning : theme.textMuted,
                    fontWeight: '600',
                    fontSize: 13,
                  }}
                >
                  {activeDayMinutes} / {minutesPerDay} min
                </Text>
              </View>

              {activeDayMinutes > minutesPerDay && (
                <View style={[styles.warnBox, { backgroundColor: theme.warningBg, borderColor: theme.warning }]}>
                  <Ionicons name="alert-circle-outline" size={18} color={theme.warning} />
                  <Text style={{ flex: 1, color: theme.text, fontSize: 12 }}>
                    Day {activeDay} exceeds your {minutesPerDay} min/day target. You can still save it.
                  </Text>
                </View>
              )}

              {/* Add / Edit To-do Form */}
              <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <View style={styles.dayMetaRow}>
                  <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>
                    {editingTaskId ? 'Edit to-do' : `Add to-do to Day ${activeDay}`}
                  </Text>
                  <Pressable
                    onPress={() => setPasteModalOpen(true)}
                    style={[styles.pasteChip, { backgroundColor: theme.cardMuted }]}
                  >
                    <Ionicons name="clipboard-outline" size={14} color={theme.primary} />
                    <Text style={{ color: theme.primary, fontWeight: '600', fontSize: 12 }}>
                      Paste list
                    </Text>
                  </Pressable>
                </View>
                <View style={styles.row}>
                  <TextInput
                    value={taskTitle}
                    onChangeText={setTaskTitle}
                    placeholder="To-do title"
                    placeholderTextColor={theme.textMuted}
                    style={[styles.input, { flex: 2, color: theme.text, borderColor: theme.border }]}
                  />
                  <TextInput
                    value={taskMinutes}
                    onChangeText={setTaskMinutes}
                    keyboardType="number-pad"
                    placeholder="min"
                    placeholderTextColor={theme.textMuted}
                    style={[styles.input, { flex: 1, color: theme.text, borderColor: theme.border }]}
                  />
                </View>
                <TextInput
                  value={taskNotes}
                  onChangeText={setTaskNotes}
                  placeholder="Optional notes"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { color: theme.text, borderColor: theme.border }]}
                />
                <View style={styles.row}>
                  <Pressable
                    onPress={handleSaveTask}
                    style={[styles.smallPrimaryBtn, { backgroundColor: theme.primary }]}
                  >
                    <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>
                      {editingTaskId ? 'Update to-do' : 'Add to-do'}
                    </Text>
                  </Pressable>
                  {editingTaskId ? (
                    <Pressable
                      onPress={() => {
                        setEditingTaskId(null);
                        setTaskTitle('');
                        setTaskNotes('');
                      }}
                      style={[styles.smallBtn, { backgroundColor: theme.cardMuted }]}
                    >
                      <Text style={{ color: theme.text, fontWeight: '600' }}>Cancel</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>

              {/* Tasks for Active Day */}
              {dayTasks.length === 0 ? (
                <View style={[styles.emptyBox, { backgroundColor: theme.card, borderColor: theme.border }]}>
                  <Text style={{ color: theme.textMuted, fontSize: 13 }}>
                    Day {activeDay} has no to-dos yet (empty days are allowed).
                  </Text>
                </View>
              ) : (
                dayTasks.map((t, idx) => (
                  <View
                    key={t.id}
                    style={[styles.taskCard, { backgroundColor: theme.card, borderColor: theme.border }]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: theme.text, fontWeight: '700', fontSize: 15 }}>
                        {t.title}
                      </Text>
                      <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                        {t.estMinutes} min{t.details ? ` · ${t.details}` : ''}
                      </Text>
                    </View>
                    <View style={styles.taskActions}>
                      <Pressable
                        onPress={() => handleMoveTask(t.id, -1)}
                        disabled={idx === 0}
                        accessibilityLabel="Move up"
                        style={styles.iconAction}
                      >
                        <Ionicons name="arrow-up" size={18} color={idx === 0 ? theme.border : theme.text} />
                      </Pressable>
                      <Pressable
                        onPress={() => handleMoveTask(t.id, 1)}
                        disabled={idx === dayTasks.length - 1}
                        accessibilityLabel="Move down"
                        style={styles.iconAction}
                      >
                        <Ionicons
                          name="arrow-down"
                          size={18}
                          color={idx === dayTasks.length - 1 ? theme.border : theme.text}
                        />
                      </Pressable>
                      <Pressable
                        onPress={() => openCopyModal(t)}
                        accessibilityLabel="Copy to other days"
                        style={styles.iconAction}
                      >
                        <Ionicons name="copy-outline" size={18} color={theme.primary} />
                      </Pressable>
                      <Pressable
                        onPress={() => handleEditTask(t)}
                        accessibilityLabel="Edit to-do"
                        style={styles.iconAction}
                      >
                        <Ionicons name="create-outline" size={18} color={theme.text} />
                      </Pressable>
                      <Pressable
                        onPress={() => handleDeleteTask(t.id)}
                        accessibilityLabel="Delete to-do"
                        style={styles.iconAction}
                      >
                        <Ionicons name="trash-outline" size={18} color={theme.danger} />
                      </Pressable>
                    </View>
                  </View>
                ))
              )}

              <Pressable
                onPress={() => void handleSaveCourse()}
                style={[styles.primaryBtn, { backgroundColor: theme.primary, marginTop: 10 }]}
              >
                <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '700' }}>
                  {existingCourse ? 'Save changes' : 'Save course'}
                </Text>
              </Pressable>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Copy to other days Modal */}
      <Modal
        visible={Boolean(copySourceTask)}
        transparent
        animationType="slide"
        onRequestClose={() => setCopySourceTask(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={{ color: theme.text, fontSize: 17, fontWeight: '800' }}>
              Copy "{copySourceTask?.title}" to other days
            </Text>
            <View style={styles.row}>
              <Pressable
                onPress={() =>
                  setCopyTargets(
                    Array.from({ length: totalDays }, (_, i) => i + 1).filter(
                      (d) => d > activeDay,
                    ),
                  )
                }
                style={[styles.smallBtn, { backgroundColor: theme.cardMuted }]}
              >
                <Text style={{ color: theme.text, fontSize: 12, fontWeight: '600' }}>
                  All remaining
                </Text>
              </Pressable>
              <Pressable
                onPress={() =>
                  setCopyTargets(
                    Array.from({ length: totalDays }, (_, i) => i + 1).filter(
                      (d) => d > activeDay && (d - activeDay) % 2 === 0,
                    ),
                  )
                }
                style={[styles.smallBtn, { backgroundColor: theme.cardMuted }]}
              >
                <Text style={{ color: theme.text, fontSize: 12, fontWeight: '600' }}>
                  Every 2nd day
                </Text>
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 220 }}>
              <View style={styles.copyGrid}>
                {Array.from({ length: totalDays }, (_, i) => i + 1).map((d) => {
                  const isSource = d === copySourceTask?.dayNumber;
                  const picked = copyTargets.includes(d);
                  return (
                    <Pressable
                      key={d}
                      disabled={isSource}
                      onPress={() => toggleCopyDay(d)}
                      style={[
                        styles.copyDayBtn,
                        {
                          backgroundColor: isSource
                            ? theme.cardMuted
                            : picked
                              ? theme.primary
                              : theme.bg,
                          borderColor: picked ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text style={{ color: picked ? '#FFFFFF' : theme.text, fontWeight: '600' }}>
                        D{d}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>

            <View style={styles.row}>
              <Pressable
                onPress={() => setCopySourceTask(null)}
                style={[styles.smallBtn, { flex: 1, backgroundColor: theme.cardMuted }]}
              >
                <Text style={{ color: theme.text, fontWeight: '600' }}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleApplyCopy}
                style={[styles.smallPrimaryBtn, { flex: 1, backgroundColor: theme.primary }]}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>
                  Copy ({copyTargets.length})
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Paste a list Modal */}
      <Modal
        visible={pasteModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setPasteModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={{ color: theme.text, fontSize: 17, fontWeight: '800' }}>
              Paste a list of to-dos
            </Text>
            <Text style={{ color: theme.textMuted, fontSize: 12 }}>
              One per line. Optional duration and notes: e.g. "Arrays - 30m | 3 problems"
            </Text>
            <TextInput
              value={pasteText}
              onChangeText={setPasteText}
              multiline
              numberOfLines={6}
              placeholder={'1. Variables & Types - 20m\n2. Loops & Functions (25 min) | Exercises'}
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                {
                  minHeight: 130,
                  textAlignVertical: 'top',
                  paddingTop: 10,
                  color: theme.text,
                  borderColor: theme.border,
                },
              ]}
            />
            <View style={styles.row}>
              <Pressable
                onPress={() => handleApplyPaste(false)}
                style={[styles.smallBtn, { flex: 1, backgroundColor: theme.cardMuted }]}
              >
                <Text style={{ color: theme.text, fontWeight: '600', fontSize: 12 }}>
                  Add all to Day {activeDay}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => handleApplyPaste(true)}
                style={[styles.smallPrimaryBtn, { flex: 1, backgroundColor: theme.primary }]}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 12 }}>
                  1/day from Day {activeDay}
                </Text>
              </Pressable>
            </View>
            <Pressable
              onPress={() => setPasteModalOpen(false)}
              style={[styles.smallBtn, { backgroundColor: theme.bg }]}
            >
              <Text style={{ color: theme.textMuted, fontWeight: '600' }}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { padding: 16, gap: 12, paddingBottom: 40 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 22, fontWeight: '800' },
  closeBtn: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 8 },
  stepRow: { flexDirection: 'row', gap: 8 },
  stepPill: { flex: 1, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 13, fontWeight: '600', marginTop: 4 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 15 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  levelBtn: { flex: 1, minHeight: 46, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  primaryBtn: { minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  dayStrip: { gap: 8, paddingVertical: 4 },
  dayChip: { minWidth: 64, minHeight: 52, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  dayMetaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  warnBox: { borderRadius: 12, borderWidth: 1, padding: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  card: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 10 },
  smallPrimaryBtn: { minHeight: 44, paddingHorizontal: 16, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  smallBtn: { minHeight: 44, paddingHorizontal: 14, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  pasteChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  emptyBox: { borderRadius: 12, borderWidth: 1, padding: 16 },
  taskCard: { borderRadius: 12, borderWidth: 1, padding: 12, gap: 8 },
  taskActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 4 },
  iconAction: { minWidth: 40, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, padding: 20, gap: 12 },
  copyGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  copyDayBtn: { width: 48, height: 44, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
