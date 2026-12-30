import { create } from 'zustand';
import {
  addDays,
  computeWalkingStatus,
  findArchivedHabitByName,
  findDuplicateActiveHabit,
  getHabitsDueOnDate,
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
import {
  clearNativeStepData,
  getNativeStepBuildInfo,
  getNativeStepDiagnosticLogs,
  getStoredNativeDailySteps,
  resetNativeTodaySteps,
  stopNativeStepTracking,
  updateNativeStepTarget,
} from '../services/steps';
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
  stepTrackingEnabled: boolean;

  hydrate: () => Promise<void>;
  setSessionUser: (user: UserProfile) => Promise<void>;
  signOut: () => Promise<void>;
  setSelectedDate: (dateKey: string) => void;
  clearUndo: () => void;
  setStepTrackingEnabled: (enabled: boolean) => Promise<void>;

  upsertHabit: (habit: Omit<Habit, 'userId'>) => Promise<Habit>;
  removeHabit: (habitId: string) => Promise<void>;
  toggleHabitComplete: (habit: Habit, dateKey: string) => Promise<void>;
  markHabitPartial: (habit: Habit, dateKey: string) => Promise<void>;
  skipHabit: (habit: Habit, dateKey: string) => Promise<void>;
  setHabitStatus: (
    habit: Habit,
    dateKey: string,
    nextStatus: 'completed' | 'partial' | 'skipped' | 'pending',
  ) => Promise<void>;
  recordWalkingSteps: (
    habit: Habit,
    dateKey: string,
    steps: number,
    source: LogSource,
    options?: { flushNow?: boolean },
  ) => Promise<void>;
  resetWalkingSteps: (habit: Habit, dateKey: string) => Promise<void>;
  flushWalkingStepsNow: () => Promise<void>;
  syncNativeDailySteps: (dailySteps?: Record<string, number>) => Promise<void>;
  reconcileDayRollover: () => Promise<void>;
  exportStepDiagnostics: () => Promise<string>;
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
let lastWalkingPersistAt = 0;
let pendingWalkingLog: HabitLog | null = null;
const WALKING_PERSIST_INTERVAL_MS = 3000;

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
    stepTrackingEnabled: false,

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
        stepTrackingEnabled: Boolean(snapshot.stepTrackingEnabled),
      });

      await get().syncNativeDailySteps();
      await get().reconcileDayRollover();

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
      void stopNativeStepTracking();
      void clearNativeStepData();
      set({
        authenticated: false,
        profile: null,
        habits: [],
        logs: [],
        courses: [],
        outboxCount: 0,
        undo: null,
        stepTrackingEnabled: false,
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
      if (habit.type === 'walking' && !habit.archived && get().stepTrackingEnabled) {
        void updateNativeStepTarget(habit.target, get().profile?.timezone || 'UTC');
      }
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

    async setHabitStatus(habit, dateKey, nextStatus) {
      const tz = get().profile?.timezone || 'UTC';
      const todayKey = toLocalDateKeyInTimezone(tz);
      if (dateKey !== todayKey) {
        throw new Error('Day is locked after midnight');
      }

      const logId = makeLogId(habit.id, dateKey);
      const prev = get().logs.find((l) => l.id === logId);
      const now = new Date().toISOString();
      const userId = get().profile?.id || 'local';

      const revertToPrev = async () => {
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
      };

      if (nextStatus === 'pending') {
        await localDb.deleteHabitLog(logId);
        set({ logs: get().logs.filter((l) => l.id !== logId) });
        if (prev) {
          scheduleUndo(`Undid ${habit.name}`, revertToPrev);
        }
        await enqueueAndFlush({
          mutationId: makeMutationId(),
          entity: 'habit_log',
          action: 'delete',
          clientUpdatedAt: now,
          payload: { id: logId, habitId: habit.id, localDate: dateKey },
        });
        return;
      }

      const value =
        nextStatus === 'completed'
          ? habit.target
          : nextStatus === 'partial'
            ? Math.max(1, Math.round(habit.target / 2))
            : 0;

      const nextLog: HabitLog = {
        id: logId,
        userId,
        habitId: habit.id,
        localDate: dateKey,
        value,
        status: nextStatus,
        source: 'manual',
        updatedAt: now,
      };
      await localDb.upsertHabitLog(nextLog);
      set({ logs: [...get().logs.filter((l) => l.id !== logId), nextLog] });

      const label =
        nextStatus === 'completed'
          ? `Completed ${habit.name}`
          : nextStatus === 'partial'
            ? `Marked ${habit.name} partial`
            : `Skipped ${habit.name}`;
      scheduleUndo(label, revertToPrev);

      await enqueueAndFlush({
        mutationId: makeMutationId(),
        entity: 'habit_log',
        action: 'upsert',
        clientUpdatedAt: now,
        payload: nextLog,
      });
    },

    async toggleHabitComplete(habit, dateKey) {
      const logId = makeLogId(habit.id, dateKey);
      const prev = get().logs.find((l) => l.id === logId);
      await get().setHabitStatus(habit, dateKey, prev?.status === 'completed' ? 'pending' : 'completed');
    },

    async markHabitPartial(habit, dateKey) {
      const logId = makeLogId(habit.id, dateKey);
      const prev = get().logs.find((l) => l.id === logId);
      await get().setHabitStatus(habit, dateKey, prev?.status === 'partial' ? 'pending' : 'partial');
    },

    async skipHabit(habit, dateKey) {
      const logId = makeLogId(habit.id, dateKey);
      const prev = get().logs.find((l) => l.id === logId);
      await get().setHabitStatus(habit, dateKey, prev?.status === 'skipped' ? 'pending' : 'skipped');
    },

    async setStepTrackingEnabled(enabled) {
      if (!enabled) {
        await get().flushWalkingStepsNow();
        void stopNativeStepTracking();
      }
      await localDb.saveStepTrackingEnabled(enabled);
      set({ stepTrackingEnabled: enabled });
    },

    async syncNativeDailySteps(providedSteps) {
      const dailySteps: Record<string, number> =
        providedSteps ?? (await getStoredNativeDailySteps().catch(() => ({} as Record<string, number>)));
      const entries = Object.entries(dailySteps);
      if (entries.length === 0) return;

      const walkingHabit = get().habits.find((h) => !h.archived && h.type === 'walking');
      if (!walkingHabit) return;

      const tz = get().profile?.timezone || 'UTC';
      const todayKey = toLocalDateKeyInTimezone(tz);
      const userId = get().profile?.id || 'local';
      const resets = await localDb.loadWalkingResets();

      for (const [dateKey, rawSteps] of entries) {
        const steps = Math.max(0, Math.round(rawSteps));
        if (steps <= 0 || dateKey > todayKey) continue;

        if (dateKey === todayKey) {
          await get().recordWalkingSteps(walkingHabit, todayKey, steps, 'pedometer', {
            flushNow: true,
          });
          continue;
        }

        const recordedAt = `${dateKey}T12:00:00.000Z`;
        if (resets[dateKey] && recordedAt <= resets[dateKey]) continue;

        const logId = makeLogId(walkingHabit.id, dateKey);
        const existing = get().logs.find((l) => l.id === logId);
        if (existing?.status === 'skipped') continue;
        if (existing && existing.value >= steps) continue;

        const nextStatus = computeWalkingStatus(steps, walkingHabit.target);
        if (nextStatus === 'pending') continue;

        const pastLog: HabitLog = {
          id: logId,
          userId,
          habitId: walkingHabit.id,
          localDate: dateKey,
          value: steps,
          status: nextStatus,
          source: 'pedometer',
          updatedAt: recordedAt,
        };
        await localDb.upsertNativeStepLog(pastLog);
        void localDb.appendStepDiagLog(
          `[js] ${new Date().toISOString()} op=syncNativeDailySteps date=${dateKey} steps=${steps} status=${nextStatus}`,
        );
        set({ logs: [...get().logs.filter((l) => l.id !== logId), pastLog] });
        await enqueueAndFlush({
          mutationId: makeMutationId(),
          entity: 'habit_log',
          action: 'upsert',
          clientUpdatedAt: recordedAt,
          payload: pastLog,
        });
      }
    },

    async flushWalkingStepsNow() {
      const logToSave = pendingWalkingLog;
      if (!logToSave) return;
      pendingWalkingLog = null;
      lastWalkingPersistAt = Date.now();
      await localDb.upsertHabitLog(logToSave);
      void localDb.appendStepDiagLog(
        `[js] ${new Date().toISOString()} op=flushWalkingStepsNow date=${logToSave.localDate} steps=${logToSave.value} source=${logToSave.source} status=${logToSave.status}`,
      );
      await enqueueAndFlush({
        mutationId: makeMutationId(),
        entity: 'habit_log',
        action: 'upsert',
        clientUpdatedAt: logToSave.updatedAt,
        payload: logToSave,
      });
    },

    async recordWalkingSteps(habit, dateKey, steps, source, options) {
      const tz = get().profile?.timezone || 'UTC';
      const todayKey = toLocalDateKeyInTimezone(tz);
      if (dateKey !== todayKey) {
        throw new Error('Day is locked after midnight');
      }

      const logId = makeLogId(habit.id, dateKey);
      const existing = get().logs.find((l) => l.id === logId);
      if (existing?.status === 'skipped') {
        return;
      }

      const safeSteps = Math.max(0, Math.round(steps));
      if (safeSteps === 0 && !existing) {
        return;
      }

      const nextStatus = computeWalkingStatus(safeSteps, habit.target);
      if (nextStatus === 'pending') {
        return;
      }
      if (
        existing &&
        existing.value === safeSteps &&
        existing.status === nextStatus &&
        existing.source === source
      ) {
        return;
      }

      const now = new Date().toISOString();
      const userId = get().profile?.id || 'local';
      const nextLog: HabitLog = {
        id: logId,
        userId,
        habitId: habit.id,
        localDate: dateKey,
        value: safeSteps,
        status: nextStatus,
        source,
        updatedAt: now,
      };

      set({ logs: [...get().logs.filter((l) => l.id !== logId), nextLog] });
      pendingWalkingLog = nextLog;

      const statusChanged = existing?.status !== nextStatus;
      const shouldFlush =
        Boolean(options?.flushNow) ||
        statusChanged ||
        Date.now() - lastWalkingPersistAt >= WALKING_PERSIST_INTERVAL_MS;

      if (shouldFlush) {
        await get().flushWalkingStepsNow();
      }
    },

    async resetWalkingSteps(habit, dateKey) {
      const tz = get().profile?.timezone || 'UTC';
      const todayKey = toLocalDateKeyInTimezone(tz);
      if (dateKey !== todayKey) {
        throw new Error('Day is locked after midnight');
      }

      pendingWalkingLog = null;
      lastWalkingPersistAt = Date.now();
      const now = new Date().toISOString();
      await localDb.saveWalkingResetAt(dateKey, now);
      await resetNativeTodaySteps(dateKey);

      const logId = makeLogId(habit.id, dateKey);
      await localDb.deleteHabitLog(logId);
      set({ logs: get().logs.filter((l) => l.id !== logId) });
      void localDb.appendStepDiagLog(
        `[js] ${now} op=resetWalkingSteps date=${dateKey} steps=0 status=pending`,
      );

      await enqueueAndFlush({
        mutationId: makeMutationId(),
        entity: 'habit_log',
        action: 'delete',
        clientUpdatedAt: now,
        payload: { id: logId, habitId: habit.id, localDate: dateKey },
      });
    },

    async exportStepDiagnostics() {
      const [buildInfo, nativeLogs, jsLogs] = await Promise.all([
        getNativeStepBuildInfo().catch(() => ({ nativeBuildTag: 'unavailable' })),
        getNativeStepDiagnosticLogs().catch(() => [] as string[]),
        localDb.loadStepDiagLogs(),
      ]);
      return [
        `nativeBuildTag=${buildInfo.nativeBuildTag}`,
        '--- NATIVE STEP LOGS ---',
        ...(nativeLogs.length ? nativeLogs : ['(none)']),
        '--- JS WALKING WRITES ---',
        ...(jsLogs.length ? jsLogs : ['(none)']),
      ].join('\n');
    },

    async reconcileDayRollover() {
      const tz = get().profile?.timezone || 'UTC';
      const todayKey = toLocalDateKeyInTimezone(tz);
      if (get().selectedDate < todayKey) {
        set({ selectedDate: todayKey });
      }

      const activeHabits = get().habits.filter((h) => !h.archived);
      if (activeHabits.length === 0) return;

      const userId = get().profile?.id || 'local';
      const existingById = new Map(get().logs.map((l) => [l.id, l]));
      const newlyMissed: HabitLog[] = [];
      const now = new Date().toISOString();

      for (let d = 1; d <= 7; d++) {
        const pastKey = addDays(todayKey, -d);
        const due = getHabitsDueOnDate(activeHabits, pastKey);
        for (const h of due) {
          const createdKey = h.createdAt ? toLocalDateKeyInTimezone(tz, new Date(h.createdAt)) : pastKey;
          if (pastKey < createdKey) continue;
          const logId = makeLogId(h.id, pastKey);
          if (existingById.has(logId)) continue;
          const missedLog: HabitLog = {
            id: logId,
            userId,
            habitId: h.id,
            localDate: pastKey,
            value: 0,
            status: 'missed',
            source: 'manual',
            updatedAt: now,
          };
          await localDb.upsertHabitLog(missedLog);
          await localDb.enqueueOutbox({
            mutationId: makeMutationId(),
            entity: 'habit_log',
            action: 'upsert',
            clientUpdatedAt: now,
            payload: missedLog,
          });
          newlyMissed.push(missedLog);
        }
      }

      if (newlyMissed.length > 0) {
        const snapshot = await localDb.loadSnapshot();
        set({
          logs: [...get().logs, ...newlyMissed],
          outboxCount: snapshot.outbox.length,
        });
      }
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
      const tz = get().profile?.timezone || 'UTC';
      const todayKey = toLocalDateKeyInTimezone(tz);
      const existingTask = get()
        .courses.flatMap((c) => c.tasks)
        .find((t) => t.id === taskId);
      if (
        existingTask?.doneAt &&
        toLocalDateKeyInTimezone(tz, new Date(existingTask.doneAt)) < todayKey
      ) {
        throw new Error('Past completions cannot be changed');
      }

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
      const now = new Date().toISOString();
      await localDb.deleteCourse(courseId);
      set({ courses: get().courses.filter((c) => c.id !== courseId) });

      await enqueueAndFlush({
        mutationId: makeMutationId(),
        entity: 'course',
        action: 'delete',
        clientUpdatedAt: now,
        payload: { id: courseId },
      });
    },

    async flushSync() {
      if (!get().authenticated || get().isSyncing) return;
      set({ isSyncing: true, syncError: null });
      try {
        const snapshot = await localDb.loadSnapshot();
        const res = await api.sync(snapshot.outbox, snapshot.lastSyncAt ?? undefined);
        const processed = [...res.appliedIds, ...res.skippedIds];
        await localDb.removeOutboxIds(processed);

        const remainingSnapshot = await localDb.loadSnapshot();
        const pendingDeleteLogIds = new Set(
          remainingSnapshot.outbox
            .filter((m) => m.entity === 'habit_log' && m.action === 'delete')
            .map((m) => m.payload.id),
        );
        const walkingHabitIds = new Set(
          res.habits.filter((h) => h.type === 'walking').map((h) => h.id),
        );
        const resets = await localDb.loadWalkingResets();
        const safeLogs = res.logs.filter((l) => {
          if (!walkingHabitIds.has(l.habitId)) return true;
          if (pendingDeleteLogIds.has(l.id)) {
            void localDb.appendStepDiagLog(
              `[js] ${new Date().toISOString()} op=flushSync_blocked_pending_delete date=${l.localDate} steps=${l.value}`,
            );
            return false;
          }
          const resetAt = resets[l.localDate];
          if (resetAt && l.updatedAt <= resetAt) {
            void localDb.appendStepDiagLog(
              `[js] ${new Date().toISOString()} op=flushSync_blocked_reset_restore date=${l.localDate} steps=${l.value} serverUpdatedAt=${l.updatedAt} resetAt=${resetAt}`,
            );
            return false;
          }
          return true;
        });

        await localDb.replaceHabitsAndLogs(res.habits, safeLogs);
        for (const deletedLogId of res.deletions?.habitLogs ?? []) {
          await localDb.deleteHabitLog(deletedLogId, true);
        }
        await localDb.replaceCourses(res.courses);
        for (const deletedCourseId of res.deletions?.courses ?? []) {
          await localDb.deleteCourse(deletedCourseId);
        }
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
