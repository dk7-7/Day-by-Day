import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { Course, Habit, HabitLog, OutboxOperation, UserSettings } from '../types';
import { LIMITS } from '../types';

function toIso(value: unknown, fallback: string = new Date().toISOString()): string {
  if (typeof value === 'string') return value;
  if (value && typeof (value as Timestamp).toDate === 'function') {
    return (value as Timestamp).toDate().toISOString();
  }
  return fallback;
}

function sanitizeId(id: string): string {
  const cleaned = id.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  return cleaned || 'item';
}

export interface RemoteUserData {
  settings: UserSettings | null;
  habits: Habit[];
  logs: HabitLog[];
  courses: Course[];
}

export async function loadUserData(uid: string): Promise<RemoteUserData> {
  const userId = sanitizeId(uid);

  const settingsPath = `users/${userId}/profile/settings`;
  let settings: UserSettings | null = null;
  try {
    const settingsSnap = await getDoc(doc(db, 'users', userId, 'profile', 'settings'));
    if (settingsSnap.exists()) {
      const data = settingsSnap.data();
      settings = {
        ownerId: userId,
        remindersEnabled: Boolean(data.remindersEnabled),
        quietHoursEnabled: Boolean(data.quietHoursEnabled),
        quietHoursStart: String(data.quietHoursStart || '22:00'),
        quietHoursEnd: String(data.quietHoursEnd || '07:00'),
        leetcodeUsername: String(data.leetcodeUsername || '').slice(0, LIMITS.USERNAME_MAX),
        theme: data.theme === 'dark' || data.theme === 'light' ? data.theme : 'system',
        textScale:
          data.textScale === 'large' || data.textScale === 'xlarge' ? data.textScale : 'standard',
        onboardingCompleted: Boolean(data.onboardingCompleted),
        updatedAt: toIso(data.updatedAt),
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, settingsPath);
  }

  const habitsPath = `users/${userId}/habits`;
  const habits: Habit[] = [];
  try {
    const q = query(collection(db, 'users', userId, 'habits'), limit(60));
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const data = d.data();
      habits.push({
        id: d.id,
        ownerId: userId,
        name: String(data.name || ''),
        type: data.type || 'custom',
        target: Number(data.target) || 1,
        unit: String(data.unit || 'times'),
        repeatDays: Array.isArray(data.repeatDays) ? data.repeatDays.map(Number) : [0, 1, 2, 3, 4, 5, 6],
        reminderTime: String(data.reminderTime || '08:00'),
        reminderEnabled: Boolean(data.reminderEnabled),
        archived: Boolean(data.archived),
        createdAt: toIso(data.createdAt),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, habitsPath);
  }

  const logsPath = `users/${userId}/logs`;
  const logs: HabitLog[] = [];
  try {
    const q = query(collection(db, 'users', userId, 'logs'), limit(400));
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const data = d.data();
      logs.push({
        id: d.id,
        ownerId: userId,
        habitId: String(data.habitId || ''),
        date: String(data.date || ''),
        status: data.status === 'skipped' || data.status === 'partial' ? data.status : 'completed',
        value: Number(data.value) || 0,
        updatedAt: toIso(data.updatedAt),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, logsPath);
  }

  const coursesPath = `users/${userId}/courses`;
  const courses: Course[] = [];
  try {
    const q = query(collection(db, 'users', userId, 'courses'), limit(30));
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const data = d.data();
      courses.push({
        id: d.id,
        ownerId: userId,
        title: String(data.title || ''),
        level:
          data.level === 'beginner' || data.level === 'advanced' ? data.level : 'intermediate',
        totalDays: Number(data.totalDays) || 0,
        minutesPerDay: Number(data.minutesPerDay) || 30,
        startDate: String(data.startDate || ''),
        coverUrl: typeof data.coverUrl === 'string' ? data.coverUrl : undefined,
        tasks: Array.isArray(data.tasks) ? data.tasks : [],
        createdAt: toIso(data.createdAt),
        updatedAt: toIso(data.updatedAt),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, coursesPath);
  }

  return { settings, habits, logs, courses };
}

export async function upsertSettings(uid: string, settings: UserSettings): Promise<void> {
  const userId = sanitizeId(uid);
  const path = `users/${userId}/profile/settings`;
  try {
    await setDoc(doc(db, 'users', userId, 'profile', 'settings'), {
      ownerId: userId,
      remindersEnabled: Boolean(settings.remindersEnabled),
      quietHoursEnabled: Boolean(settings.quietHoursEnabled),
      quietHoursStart: settings.quietHoursStart,
      quietHoursEnd: settings.quietHoursEnd,
      leetcodeUsername: settings.leetcodeUsername.trim().slice(0, LIMITS.USERNAME_MAX),
      theme: settings.theme,
      textScale: settings.textScale,
      onboardingCompleted: Boolean(settings.onboardingCompleted),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function upsertHabit(uid: string, habit: Habit): Promise<void> {
  const userId = sanitizeId(uid);
  const habitId = sanitizeId(habit.id);
  const path = `users/${userId}/habits/${habitId}`;
  const ref = doc(db, 'users', userId, 'habits', habitId);
  try {
    const existing = await getDoc(ref);
    const payload = {
      id: habitId,
      ownerId: userId,
      name: habit.name.trim().slice(0, LIMITS.HABIT_NAME_MAX),
      type: habit.type,
      target: Math.max(LIMITS.MIN_TARGET, Math.min(LIMITS.MAX_TARGET, Math.round(habit.target))),
      unit: habit.unit.trim().slice(0, LIMITS.UNIT_MAX),
      repeatDays: habit.repeatDays.filter((d) => d >= 0 && d <= 6).slice(0, 7),
      reminderTime: habit.reminderTime,
      reminderEnabled: Boolean(habit.reminderEnabled),
      archived: Boolean(habit.archived),
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteHabitDoc(uid: string, habitId: string): Promise<void> {
  const userId = sanitizeId(uid);
  const id = sanitizeId(habitId);
  const path = `users/${userId}/habits/${id}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'habits', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function upsertHabitLog(uid: string, log: HabitLog): Promise<void> {
  const userId = sanitizeId(uid);
  const logId = sanitizeId(log.id);
  const path = `users/${userId}/logs/${logId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'logs', logId), {
      id: logId,
      ownerId: userId,
      habitId: sanitizeId(log.habitId),
      date: log.date,
      status: log.status,
      value: Math.max(0, Math.min(1000000, Number(log.value) || 0)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteHabitLogDoc(uid: string, logId: string): Promise<void> {
  const userId = sanitizeId(uid);
  const id = sanitizeId(logId);
  const path = `users/${userId}/logs/${id}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'logs', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function upsertCourse(uid: string, course: Course): Promise<void> {
  const userId = sanitizeId(uid);
  const courseId = sanitizeId(course.id);
  const path = `users/${userId}/courses/${courseId}`;
  const ref = doc(db, 'users', userId, 'courses', courseId);
  try {
    const existing = await getDoc(ref);
    const base: Record<string, unknown> = {
      id: courseId,
      ownerId: userId,
      title: course.title.trim().slice(0, LIMITS.COURSE_TITLE_MAX),
      level: course.level,
      totalDays: Math.max(1, Math.min(LIMITS.MAX_COURSE_DAYS, Math.round(course.totalDays))),
      minutesPerDay: Math.max(5, Math.min(LIMITS.MAX_MINUTES_PER_DAY, Math.round(course.minutesPerDay))),
      startDate: course.startDate,
      tasks: course.tasks.slice(0, LIMITS.MAX_COURSE_TASKS).map((t) => ({
        ...t,
        title: String(t.title || '').slice(0, LIMITS.TASK_TITLE_MAX),
        note: String(t.note || '').slice(0, LIMITS.TASK_NOTE_MAX),
      })),
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (course.coverUrl) {
      base.coverUrl = course.coverUrl.slice(0, 300);
    }
    await setDoc(ref, base);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCourseDoc(uid: string, courseId: string): Promise<void> {
  const userId = sanitizeId(uid);
  const id = sanitizeId(courseId);
  const path = `users/${userId}/courses/${id}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'courses', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function applyOutboxOp(uid: string, op: OutboxOperation): Promise<void> {
  switch (op.entity) {
    case 'habit':
      if (op.action === 'upsert') return upsertHabit(uid, op.payload);
      return deleteHabitDoc(uid, op.payload.id);
    case 'log':
      if (op.action === 'upsert') return upsertHabitLog(uid, op.payload);
      return deleteHabitLogDoc(uid, op.payload.id);
    case 'course':
      if (op.action === 'upsert') return upsertCourse(uid, op.payload);
      return deleteCourseDoc(uid, op.payload.id);
    case 'settings':
      return upsertSettings(uid, op.payload);
  }
}

export async function deleteAllUserData(uid: string): Promise<void> {
  const userId = sanitizeId(uid);
  const collectionsToClear = ['habits', 'logs', 'courses'] as const;
  for (const colName of collectionsToClear) {
    const colPath = `users/${userId}/${colName}`;
    try {
      const snap = await getDocs(query(collection(db, 'users', userId, colName), limit(450)));
      if (snap.empty) continue;
      const batch = writeBatch(db);
      for (const d of snap.docs) {
        batch.delete(d.ref);
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, colPath);
    }
  }
  try {
    await deleteDoc(doc(db, 'users', userId, 'profile', 'settings'));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${userId}/profile/settings`);
  }
}

export async function seedUserDemoData(
  uid: string,
  habits: Habit[],
  logs: HabitLog[],
  courses: Course[],
  settings: UserSettings,
): Promise<void> {
  const userId = sanitizeId(uid);
  await upsertSettings(userId, { ...settings, ownerId: userId });
  const batch = writeBatch(db);
  for (const h of habits.slice(0, 10)) {
    batch.set(doc(db, 'users', userId, 'habits', sanitizeId(h.id)), {
      ...h,
      ownerId: userId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  for (const c of courses.slice(0, 5)) {
    const payload: Record<string, unknown> = {
      ...c,
      ownerId: userId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (!c.coverUrl) delete payload.coverUrl;
    batch.set(doc(db, 'users', userId, 'courses', sanitizeId(c.id)), payload);
  }
  await batch.commit();

  // Write recent logs in a separate batch to stay compact
  const recentLogs = logs.slice(0, 80);
  if (recentLogs.length > 0) {
    const logBatch = writeBatch(db);
    for (const l of recentLogs) {
      logBatch.set(doc(db, 'users', userId, 'logs', sanitizeId(l.id)), {
        id: sanitizeId(l.id),
        ownerId: userId,
        habitId: sanitizeId(l.habitId),
        date: l.date,
        status: l.status,
        value: l.value,
        updatedAt: serverTimestamp(),
      });
    }
    await logBatch.commit();
  }
}
