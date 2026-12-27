import { create } from 'zustand';
import {
  findArchivedHabitByName,
  findDuplicateActiveHabit,
  makeLogId,
  toDateKey,
  toLocalDateKeyInTimezone,
  type Course,
  type Habit,
  type HabitLog,
  type LogSource,
  type SyncMutation,
  type UserProfile,
} from '@cadence/shared';
import { api, hasStoredSession } from '../api/client';
import { localDb } from '../db/sqlite';
import { syncHabitReminders } from '../services/notifications';
import { refreshTodayHabitsWidget } from '../widgets/refreshWidget';

export interface UndoState {
  id: string;
  label: string;
  expiresAt: number;
  revert: () => Promise<void>;
}

interface AppState {
  hydrated: boolean;
  authenticated: boolean;
  selectedDate: string;
  profile: UserProfile | null;
  habits: Habit[];
  logs: HabitLog[];
  courses: Course[];
  outboxCount: number;
  isSyncing: boolean;
  syncError: string | null;
  undo: UndoState | null;

  hydrate: () => Promise<void>;
  setSessionUser: (user: UserProfile) => Promise<void>;
  signOut: () => Promise<void>;
  setSelectedDate: (dateKey: string) => void;
  clearUndo: () => void;

  upsertHabit: (habit: Omit<Habit, 'userId'>) => Promise<Habit>;
  removeHabit: (habitId: string) => Promise<void>;
  toggleHabitComplete: (habit: Habit, dateKey: string) => Promise<void>;
  skipHabit: (habit: Habit, dateKey: string) => Promise<void>;
  logHabitProgress: (
    habit: Habit,
    dateKey: string,
    value: number,
    source?: LogSource,
  ) => Promise<void>;
  updateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  saveCourse: (courseInput: Omit<Course, 'userId'>) => Promise<Course>;
  toggleCourseTask: (taskId: string, completed: boolean) => Promise<void>;
  rescheduleCourse: (courseId: string, anchorDate?: string) => Promise<number>;
  removeCourse: (courseId: string) => Promise<void>;
  flushSync: () => Promise<void>;
}

function makeMutationId(): string {
  return `mut_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

let undoTimer: ReturnType<typeof setTimeout> | null = null;

export const useAppStore = create<AppState>((set, get) => {
  const scheduleUndo = (label: string, revert: () => Promise<void>) => {
    if (undoTimer) clearTimeout(undoTimer);
    const id = makeMutationId();
    const expiresAt = Date.now() + 5000;
    set({ undo: { id, label, expiresAt, revert } });
    undoTimer = setTimeout(() => {
      if (get().undo?.id === id) {
        set({ undo: null });
      }
    }, 5000);
  };

  const enqueueAndFlush = async (mutation: SyncMutation) => {
    await localDb.enqueueOutbox(mutation);
    const snapshot = await localDb.loadSnapshot();
    set({ outboxCount: snapshot.outbox.length });
    refreshTodayHabitsWidget(get().habits, get().logs, get().profile?.timezone || 'UTC');
    void get().flushSync();
  };

  return {
    hydrated: false,
    authenticated: false,
    selectedDate: toDateKey(),
    profile: null,
    habits: [],
    logs: [],
    courses: [],
    outboxCount: 0,
    isSyncing: false,
    syncError: null,
    undo: null,

    async hydrate() {
      const [snapshot, hasSession] = await Promise.all([
        localDb.loadSnapshot(),
        hasStoredSession(),
      ]);
      const todayKey = snapshot.profile?.timezone
        ? toLocalDateKeyInTimezone(snapshot.profile.timezone)
        : toDateKey();

      set({
        hydrated: true,
        authenticated: hasSession,
        profile: snapshot.profile,
        habits: snapshot.habits,
        logs: snapshot.logs,
        courses: snapshot.courses,
        outboxCount: snapshot.outbox.length,
        selectedDate: todayKey,
      });

      if (hasSession) {
        await get().flushSync();
      }
    },

    async setSessionUser(user) {
      await localDb.saveProfile(user);
      set({
        authenticated: true,
        profile: user,
        selectedDate: toLocalDateKeyInTimezone(user.timezone),
      });
      await get().flushSync();
    },

    async signOut() {
      await api.logout();
      await localDb.clearAll();
      set({
        authenticated: false,
        profile: null,
        habits: [],
        logs: [],
        courses: [],
        outboxCount: 0,
        undo: null,
      });
    },

    setSelectedDate(dateKey) {
      set({ selectedDate: dateKey });
    },

    clearUndo() {
      if (undoTimer) clearTimeout(undoTimer);
      set({ undo: null });
    },

    async upsertHabit(habitInput) {
      const userId = get().profile?.id || 'local';
      const existingHabits = get().habits;

      if (!habitInput.archived) {
        const dup = findDuplicateActiveHabit(existingHabits, habitInput.name, habitInput.id);
        if (dup) {
          throw new Error('You already have this habit');
        }
      }

      const archivedMatch =
        !habitInput.archived
          ? findArchivedHabitByName(existingHabits, habitInput.name)
          : undefined;

      const habit: Habit = archivedMatch && archivedMatch.id !== habitInput.id
        ? {
            ...habitInput,
            id: archivedMatch.id,
            userId,
            archived: false,
            createdAt: archivedMatch.createdAt,
          }
        : { ...habitInput, userId };

      await localDb.upsertHabit(habit);
      const nextHabits = (() => {
        const list = [...get().habits];
        const idx = list.findIndex((h) => h.id === habit.id);
        if (idx >= 0) list[idx] = habit;
        else list.push(habit);
        return list;
      })();
      set({ habits: nextHabits });
      void syncHabitReminders(nextHabits, get().profile);
      const { userId: _uid, ...payload } = habit;
      await enqueueAndFlush({
        mutationId: makeMutationId(),
        entity: 'habit',
        action: 'upsert',
        clientUpdatedAt: habit.updatedAt,
        payload,
      });
      return habit;
    },

    async removeHabit(habitId) {
      const existing = get().habits.find((h) => h.id === habitId);
      if (!existing) return;

      const now = new Date().toISOString();
      const archivedHabit: Habit = { ...existing, archived: true, updatedAt: now };
      await localDb.upsertHabit(archivedHabit);
      const nextHabits = get().habits.map((h) => (h.id === habitId ? archivedHabit : h));
      set({ habits: nextHabits });
      void syncHabitReminders(nextHabits, get().profile);

      scheduleUndo(`Removed ${existing.name}`, async () => {
        const restored: Habit = {
          ...existing,
          archived: false,
          updatedAt: new Date().toISOString(),
        };
        await localDb.upsertHabit(restored);
        const restoredList = get().habits.map((h) => (h.id === habitId ? restored : h));
        set({ habits: restoredList });
        void syncHabitReminders(restoredList, get().profile);
        const { userId: _uid, ...restoredPayload } = restored;
        await enqueueAndFlush({
          mutationId: makeMutationId(),
          entity: 'habit',
          action: 'upsert',
          clientUpdatedAt: restored.updatedAt,
          payload: restoredPayload,
        });
      });

      const { userId: _uid, ...archivedPayload } = archivedHabit;
      await enqueueAndFlush({
        mutationId: makeMutationId(),
        entity: 'habit',
        action: 'upsert',
        clientUpdatedAt: now,
        payload: archivedPayload,
      });
    },

    async toggleHabitComplete(habit, dateKey) {
      const logId = makeLogId(habit.id, dateKey);
      const prev = get().logs.find((l) => l.id === logId);
      const now = new Date().toISOString();
      const userId = get().profile?.id || 'local';

      if (prev?.status === 'completed') {
        await localDb.deleteHabitLog(logId);
        set({ logs: get().logs.filter((l) => l.id !== logId) });
        scheduleUndo(`Undid ${habit.name}`, async () => {
          await localDb.upsertHabitLog(prev);
          set({ logs: [...get().logs.filter((l) => l.id !== logId), prev] });
          await enqueueAndFlush({
            mutationId: makeMutationId(),
            entity: 'habit_log',
            action: 'upsert',
            clientUpdatedAt: new Date().toISOString(),
            payload: prev,
          });
        });
        await enqueueAndFlush({
          mutationId: makeMutationId(),
          entity: 'habit_log',
          action: 'delete',
          clientUpdatedAt: now,
          payload: { id: logId, habitId: habit.id, localDate: dateKey },
        });
        return;
      }

      const nextLog: HabitLog = {
        id: logId,
        userId,
        habitId: habit.id,
        localDate: dateKey,
        value: habit.target,
        status: 'completed',
        source: 'manual',
        updatedAt: now,
      };
      await localDb.upsertHabitLog(nextLog);
      set({ logs: [...get().logs.filter((l) => l.id !== logId), nextLog] });

      scheduleUndo(`Completed ${habit.name}`, async () => {
        if (prev) {
          await localDb.upsertHabitLog(prev);
          set({ logs: [...get().logs.filter((l) => l.id !== logId), prev] });
          await enqueueAndFlush({
            mutationId: makeMutationId(),
            entity: 'habit_log',
            action: 'upsert',
            clientUpdatedAt: new Date().toISOString(),
            payload: prev,
          });
        } else {
          await localDb.deleteHabitLog(logId);
          set({ logs: get().logs.filter((l) => l.id !== logId) });
          await enqueueAndFlush({
            mutationId: makeMutationId(),
            entity: 'habit_log',
            action: 'delete',
            clientUpdatedAt: new Date().toISOString(),
            payload: { id: logId, habitId: habit.id, localDate: dateKey },
          });
        }
      });

      await enqueueAndFlush({
        mutationId: makeMutationId(),
        entity: 'habit_log',
        action: 'upsert',
        clientUpdatedAt: now,
        payload: nextLog,
      });
    },

    async skipHabit(habit, dateKey) {
      const logId = makeLogId(habit.id, dateKey);
      const prev = get().logs.find((l) => l.id === logId);
      const now = new Date().toISOString();
      const userId = get().profile?.id || 'local';

      const nextLog: HabitLog = {
        id: logId,
        userId,
        habitId: habit.id,
        localDate: dateKey,
        value: prev?.value ?? 0,
        status: 'skipped',
        source: 'manual',
        updatedAt: now,
      };
      await localDb.upsertHabitLog(nextLog);
      set({ logs: [...get().logs.filter((l) => l.id !== logId), nextLog] });

      scheduleUndo(`Skipped ${habit.name}`, async () => {
        if (prev) {
          await localDb.upsertHabitLog(prev);
          set({ logs: [...get().logs.filter((l) => l.id !== logId), prev] });
        } else {
          await localDb.deleteHabitLog(logId);
          set({ logs: get().logs.filter((l) => l.id !== logId) });
        }
      });

      await enqueueAndFlush({
        mutationId: makeMutationId(),
        entity: 'habit_log',
        action: 'upsert',
        clientUpdatedAt: now,
        payload: nextLog,
      });
    },

    async logHabitProgress(habit, dateKey, value, source = 'manual') {
      const logId = makeLogId(habit.id, dateKey);
      const now = new Date().toISOString();
      const userId = get().profile?.id || 'local';
      const safeValue = Math.max(0, Math.round(value));
      const status = safeValue >= habit.target ? 'completed' : 'partial';

      const nextLog: HabitLog = {
        id: logId,
        userId,
        habitId: habit.id,
        localDate: dateKey,
        value: safeValue,
        status,
        source,
        updatedAt: now,
      };
      await localDb.upsertHabitLog(nextLog);
      set({ logs: [...get().logs.filter((l) => l.id !== logId), nextLog] });

      await enqueueAndFlush({
        mutationId: makeMutationId(),
        entity: 'habit_log',
        action: 'upsert',
        clientUpdatedAt: now,
        payload: nextLog,
      });
    },

    async updateProfile(patch) {
      const current = get().profile;
      if (!current) return;
      const now = new Date().toISOString();
      const next: UserProfile = { ...current, ...patch, updatedAt: now };
      await localDb.saveProfile(next);
      set({ profile: next });
      void syncHabitReminders(get().habits, next);

      await enqueueAndFlush({
        mutationId: makeMutationId(),
        entity: 'profile',
        action: 'patch',
        clientUpdatedAt: now,
        payload: patch,
      });
    },

    async saveCourse(courseInput) {
      const userId = get().profile?.id || 'local';
      const course: Course = { ...courseInput, userId };
      await localDb.upsertCourse(course);
      const nextCourses = [course, ...get().courses.filter((c) => c.id !== course.id)];
      set({ courses: nextCourses });

      await enqueueAndFlush({
        mutationId: makeMutationId(),
        entity: 'course',
        action: 'upsert',
        clientUpdatedAt: course.updatedAt,
        payload: courseInput,
      });
      return course;
    },

    async toggleCourseTask(taskId, completed) {
      const now = new Date().toISOString();
      const doneAt = completed ? now : null;
      await localDb.updateCourseTask(taskId, { doneAt, updatedAt: now });
      set({
        courses: get().courses.map((c) => ({
          ...c,
          tasks: c.tasks.map((t) => (t.id === taskId ? { ...t, doneAt, updatedAt: now } : t)),
        })),
      });

      await enqueueAndFlush({
        mutationId: makeMutationId(),
        entity: 'course_task',
        action: 'patch',
        clientUpdatedAt: now,
        payload: { id: taskId, doneAt },
      });
    },

    async rescheduleCourse(courseId, anchorDate) {
      const res = await api.rescheduleCourse(courseId, anchorDate);
      const nextCourses = get().courses.map((c) => (c.id === courseId ? res.course : c));
      await localDb.replaceCourses(nextCourses);
      set({ courses: nextCourses });
      return res.updatedCount;
    },

    async removeCourse(courseId) {
      await api.deleteCourse(courseId);
      const next = get().courses.filter((c) => c.id !== courseId);
      await localDb.replaceCourses(next);
      set({ courses: next });
    },

    async flushSync() {
      if (!get().authenticated || get().isSyncing) return;
      set({ isSyncing: true, syncError: null });
      try {
        const snapshot = await localDb.loadSnapshot();
        const res = await api.sync(snapshot.outbox, snapshot.lastSyncAt ?? undefined);
        const processed = [...res.appliedIds, ...res.skippedIds];
        await localDb.removeOutboxIds(processed);
        await localDb.replaceHabitsAndLogs(res.habits, res.logs);
        for (const deletedLogId of res.deletions?.habitLogs ?? []) {
          await localDb.deleteHabitLog(deletedLogId);
        }
        await localDb.replaceCourses(res.courses);
        if (res.profile) {
          await localDb.saveProfile(res.profile);
        }
        await localDb.saveLastSyncAt(res.serverTime);

        const refreshed = await localDb.loadSnapshot();
        set({
          habits: refreshed.habits,
          logs: refreshed.logs,
          courses: refreshed.courses,
          profile: refreshed.profile,
          outboxCount: refreshed.outbox.length,
          isSyncing: false,
          syncError: null,
        });
        void syncHabitReminders(refreshed.habits, refreshed.profile);
        refreshTodayHabitsWidget(
          refreshed.habits,
          refreshed.logs,
          refreshed.profile?.timezone || 'UTC',
        );
      } catch (err) {
        set({
          isSyncing: false,
          syncError: err instanceof Error ? err.message : 'Offline — changes queued on device',
        });
      }
    },
  };
});
