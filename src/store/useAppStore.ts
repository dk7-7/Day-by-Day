import { create } from 'zustand';
import type {
  ActiveTab,
  Course,
  CoursePlanDraft,
  Habit,
  HabitLog,
  OutboxOperation,
  ThemePreference,
  TextScale,
  UndoAction,
  UserSettings,
} from '../types';
import {
  buildDefaultSettings,
  buildDemoCourses,
  buildDemoHabits,
  buildDemoLogs,
} from '../db/seedData';
import { applyOutboxOp, deleteAllUserData, loadUserData, seedUserDemoData } from '../db/firestoreRepo';
import { makeLogId, toDateKey } from '../utils/habitLogic';
import { getPathForRoute, parseRoute, pushRoutePath } from '../utils/routing';

const STORAGE_KEY = 'cadence_local_state_v2';

interface PersistedSlice {
  habits: Habit[];
  logs: HabitLog[];
  courses: Course[];
  settings: UserSettings;
  outbox: OutboxOperation[];
}

function readLocalState(): PersistedSlice | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedSlice>;
    if (!Array.isArray(parsed.habits) || !Array.isArray(parsed.logs) || !Array.isArray(parsed.courses)) {
      return null;
    }
    return {
      habits: parsed.habits,
      logs: parsed.logs,
      courses: parsed.courses,
      settings: parsed.settings ? { ...buildDefaultSettings(), ...parsed.settings } : buildDefaultSettings(),
      outbox: Array.isArray(parsed.outbox) ? parsed.outbox : [],
    };
  } catch {
    return null;
  }
}

function writeLocalState(slice: PersistedSlice): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(slice));
  } catch {
    // Ignore storage quota errors
  }
}

function buildInitialSlice(): PersistedSlice {
  const existing = readLocalState();
  if (existing) return existing;
  const habits = buildDemoHabits('local');
  const logs = buildDemoLogs(habits, 'local');
  const courses = buildDemoCourses('local');
  const settings = buildDefaultSettings('local');
  const initial: PersistedSlice = { habits, logs, courses, settings, outbox: [] };
  writeLocalState(initial);
  return initial;
}

const initialSlice = buildInitialSlice();
let undoTimer: ReturnType<typeof setTimeout> | null = null;

interface AppState {
  // Navigation & UI
  activeTab: ActiveTab;
  selectedCourseId: string | null;
  selectedDate: string;
  habitSheetOpen: boolean;
  editingHabit: Habit | null;
  addMenuOpen: boolean;
  onboardingOpen: boolean;
  planCourseOpen: boolean;
  planDraft: CoursePlanDraft | null;
  dismissedMissedBannerFor: string | null;
  undoAction: UndoAction | null;
  toastMessage: string | null;

  // Auth & sync
  user: { uid: string; displayName: string | null; email: string | null; photoURL: string | null } | null;
  authReady: boolean;
  isOnline: boolean;
  isSyncing: boolean;
  syncError: string | null;
  hasSeedPrompt: boolean;

  // Domain data
  habits: Habit[];
  logs: HabitLog[];
  courses: Course[];
  settings: UserSettings;
  outbox: OutboxOperation[];

  // UI actions
  setActiveTab: (tab: ActiveTab) => void;
  openCourseDetail: (courseId: string) => void;
  closeCourseDetail: () => void;
  syncRouteFromLocation: () => void;
  setSelectedDate: (dateKey: string) => void;
  openAddHabit: () => void;
  openEditHabit: (habit: Habit) => void;
  closeHabitSheet: () => void;
  setAddMenuOpen: (open: boolean) => void;
  setOnboardingOpen: (open: boolean) => void;
  setPlanCourseOpen: (open: boolean) => void;
  setPlanDraft: (draft: CoursePlanDraft | null) => void;
  dismissMissedBanner: (dateKey: string) => void;
  clearUndo: () => void;
  showToast: (msg: string) => void;
  setOnline: (online: boolean) => void;

  // Auth & Cloud sync
  setAuthReady: (ready: boolean) => void;
  handleUserSignedIn: (user: { uid: string; displayName: string | null; email: string | null; photoURL: string | null }) => Promise<void>;
  handleUserSignedOut: () => void;
  loadDemoDataIntoCloud: () => Promise<void>;
  flushOutbox: () => Promise<void>;

  // Mutations (optimistic local update + outbox enqueue + immediate sync attempt)
  saveHabit: (habit: Habit) => void;
  deleteHabit: (habitId: string) => void;
  applyOnboardingHabits: (habits: Array<{ name: string; type: Habit['type']; target: number; unit: string; reminderTime: string }>) => void;
  toggleHabitComplete: (habit: Habit, dateKey?: string) => void;
  skipHabit: (habit: Habit, dateKey?: string) => void;
  updateHabitValue: (habit: Habit, value: number, dateKey?: string) => void;
  rescheduleMissedItems: (missedHabits: Habit[], missedTasks: Array<{ courseId: string; taskId: string }>) => void;

  saveCourse: (course: Course) => void;
  deleteCourse: (courseId: string) => void;
  toggleCourseTask: (courseId: string, taskId: string) => void;
  deleteCourseTask: (courseId: string, taskId: string) => void;

  updateSettings: (partial: Partial<UserSettings>) => void;
  setTheme: (theme: ThemePreference) => void;
  setTextScale: (scale: TextScale) => void;
  loadDemoDataLocally: () => void;
  clearAndDeleteAccountData: () => Promise<void>;
}

function persistFromState(get: () => AppState) {
  const s = get();
  writeLocalState({
    habits: s.habits,
    logs: s.logs,
    courses: s.courses,
    settings: s.settings,
    outbox: s.outbox,
  });
}

export const useAppStore = create<AppState>((set, get) => {
  const enqueue = (op: OutboxOperation) => {
    set((state) => {
      const nextOutbox = [...state.outbox, op];
      return { outbox: nextOutbox };
    });
    persistFromState(get);
    if (get().user && get().isOnline) {
      void get().flushOutbox();
    }
  };

  const setUndo = (label: string, revert: () => void) => {
    if (undoTimer) clearTimeout(undoTimer);
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set({ undoAction: { id, label, expiresAt: Date.now() + 5000, revert } });
    undoTimer = setTimeout(() => {
      if (get().undoAction?.id === id) {
        set({ undoAction: null });
      }
    }, 5000);
  };

  const initialRoute =
    typeof window !== 'undefined' ? parseRoute(window.location.pathname) : { tab: 'today' as ActiveTab, courseId: null };

  return {
    activeTab: initialRoute.tab,
    selectedCourseId: initialRoute.courseId,
    selectedDate: toDateKey(),
    habitSheetOpen: false,
    editingHabit: null,
    addMenuOpen: false,
    onboardingOpen: false,
    planCourseOpen: false,
    planDraft: null,
    dismissedMissedBannerFor: null,
    undoAction: null,
    toastMessage: null,

    user: null,
    authReady: false,
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    isSyncing: false,
    syncError: null,
    hasSeedPrompt: false,

    habits: initialSlice.habits,
    logs: initialSlice.logs,
    courses: initialSlice.courses,
    settings: initialSlice.settings,
    outbox: initialSlice.outbox,

    setActiveTab: (tab) => {
      pushRoutePath(getPathForRoute(tab));
      set({ activeTab: tab, selectedCourseId: null, addMenuOpen: false });
    },
    openCourseDetail: (courseId) => {
      pushRoutePath(getPathForRoute('courses', courseId));
      set({ activeTab: 'courses', selectedCourseId: courseId, addMenuOpen: false });
    },
    closeCourseDetail: () => {
      pushRoutePath(getPathForRoute('courses'));
      set({ activeTab: 'courses', selectedCourseId: null, addMenuOpen: false });
    },
    syncRouteFromLocation: () => {
      if (typeof window === 'undefined') return;
      const route = parseRoute(window.location.pathname);
      set({ activeTab: route.tab, selectedCourseId: route.courseId, addMenuOpen: false });
    },
    setSelectedDate: (dateKey) => set({ selectedDate: dateKey }),
    openAddHabit: () => set({ habitSheetOpen: true, editingHabit: null, addMenuOpen: false }),
    openEditHabit: (habit) => set({ habitSheetOpen: true, editingHabit: habit, addMenuOpen: false }),
    closeHabitSheet: () => set({ habitSheetOpen: false, editingHabit: null }),
    setAddMenuOpen: (open) => set({ addMenuOpen: open }),
    setOnboardingOpen: (open) => set({ onboardingOpen: open, addMenuOpen: false }),
    setPlanCourseOpen: (open) => set({ planCourseOpen: open, addMenuOpen: false }),
    setPlanDraft: (draft) => set({ planDraft: draft }),
    dismissMissedBanner: (dateKey) => set({ dismissedMissedBannerFor: dateKey }),
    clearUndo: () => {
      if (undoTimer) clearTimeout(undoTimer);
      set({ undoAction: null });
    },
    showToast: (msg) => {
      set({ toastMessage: msg });
      setTimeout(() => {
        if (get().toastMessage === msg) set({ toastMessage: null });
      }, 3000);
    },
    setOnline: (online) => {
      set({ isOnline: online });
      if (online && get().user && get().outbox.length > 0) {
        void get().flushOutbox();
      }
    },

    setAuthReady: (ready) => set({ authReady: ready }),

    handleUserSignedIn: async (user) => {
      set({ user, isSyncing: true, syncError: null });
      try {
        const remote = await loadUserData(user.uid);
        const hasRemoteData =
          remote.habits.length > 0 || remote.courses.length > 0 || remote.settings !== null;
        if (hasRemoteData) {
          set({
            habits: remote.habits,
            logs: remote.logs,
            courses: remote.courses,
            settings: remote.settings ?? buildDefaultSettings(user.uid),
            outbox: [],
            hasSeedPrompt: false,
            isSyncing: false,
          });
          persistFromState(get);
        } else {
          // Do not auto-seed on mount; offer explicit user action to copy starter data to cloud
          set({ hasSeedPrompt: true, isSyncing: false });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to sync with cloud database.';
        set({ syncError: message, isSyncing: false });
      }
    },

    handleUserSignedOut: () => {
      set({ user: null, isSyncing: false, syncError: null, hasSeedPrompt: false });
    },

    loadDemoDataIntoCloud: async () => {
      const user = get().user;
      if (!user) return;
      set({ isSyncing: true, syncError: null });
      try {
        const habits = buildDemoHabits(user.uid);
        const logs = buildDemoLogs(habits, user.uid);
        const courses = buildDemoCourses(user.uid);
        const settings = buildDefaultSettings(user.uid);
        await seedUserDemoData(user.uid, habits, logs, courses, settings);
        set({
          habits,
          logs,
          courses,
          settings,
          outbox: [],
          hasSeedPrompt: false,
          isSyncing: false,
        });
        persistFromState(get);
        get().showToast('Starter habits and courses saved to your account.');
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to save starter data.';
        set({ syncError: message, isSyncing: false });
      }
    },

    flushOutbox: async () => {
      const { user, isOnline, outbox, isSyncing } = get();
      if (!user || !isOnline || isSyncing || outbox.length === 0) return;

      set({ isSyncing: true, syncError: null });
      const remaining: OutboxOperation[] = [];
      let lastError: string | null = null;

      for (const op of outbox) {
        try {
          await applyOutboxOp(user.uid, op);
        } catch (err) {
          lastError = err instanceof Error ? err.message : 'Sync failed.';
          remaining.push({ ...op, retries: op.retries + 1 });
        }
      }

      set({ outbox: remaining, isSyncing: false, syncError: lastError });
      persistFromState(get);
    },

    saveHabit: (habit) => {
      const ownerId = get().user?.uid ?? 'local';
      const normalized: Habit = { ...habit, ownerId };
      set((state) => {
        const exists = state.habits.some((h) => h.id === normalized.id);
        return {
          habits: exists
            ? state.habits.map((h) => (h.id === normalized.id ? normalized : h))
            : [...state.habits, normalized],
          habitSheetOpen: false,
          editingHabit: null,
        };
      });
      enqueue({
        id: `op-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        entity: 'habit',
        action: 'upsert',
        payload: normalized,
        createdAt: new Date().toISOString(),
        retries: 0,
      });
    },

    deleteHabit: (habitId) => {
      const prevHabits = get().habits;
      set((state) => ({
        habits: state.habits.filter((h) => h.id !== habitId),
        habitSheetOpen: false,
        editingHabit: null,
      }));
      enqueue({
        id: `op-${Date.now()}`,
        entity: 'habit',
        action: 'delete',
        payload: { id: habitId },
        createdAt: new Date().toISOString(),
        retries: 0,
      });
      setUndo('Habit deleted', () => {
        set({ habits: prevHabits });
        const restored = prevHabits.find((h) => h.id === habitId);
        if (restored) {
          enqueue({
            id: `op-undo-${Date.now()}`,
            entity: 'habit',
            action: 'upsert',
            payload: restored,
            createdAt: new Date().toISOString(),
            retries: 0,
          });
        }
      });
    },

    applyOnboardingHabits: (entries) => {
      const ownerId = get().user?.uid ?? 'local';
      const nowIso = new Date().toISOString();
      const created: Habit[] = entries.map((e, i) => ({
        id: `habit-${e.type}-${Date.now().toString(36)}-${i}`,
        ownerId,
        name: e.name,
        type: e.type,
        target: e.target,
        unit: e.unit,
        repeatDays: [0, 1, 2, 3, 4, 5, 6],
        reminderTime: e.reminderTime,
        reminderEnabled: true,
        createdAt: nowIso,
      }));
      const nextSettings: UserSettings = {
        ...get().settings,
        ownerId,
        onboardingCompleted: true,
        updatedAt: nowIso,
      };
      pushRoutePath(getPathForRoute('today'), true);
      set({
        habits: created,
        settings: nextSettings,
        onboardingOpen: false,
        activeTab: 'today',
        selectedCourseId: null,
      });
      for (const h of created) {
        enqueue({
          id: `op-onb-${h.id}`,
          entity: 'habit',
          action: 'upsert',
          payload: h,
          createdAt: nowIso,
          retries: 0,
        });
      }
      enqueue({
        id: `op-settings-${Date.now()}`,
        entity: 'settings',
        action: 'upsert',
        payload: nextSettings,
        createdAt: nowIso,
        retries: 0,
      });
      get().showToast('Your daily habits are ready.');
    },

    toggleHabitComplete: (habit, dateKey) => {
      const targetDate = dateKey ?? get().selectedDate;
      const ownerId = get().user?.uid ?? 'local';
      const logId = makeLogId(habit.id, targetDate);
      const prevLog = get().logs.find((l) => l.id === logId);
      const wasCompleted = prevLog?.status === 'completed';

      if (wasCompleted) {
        set((state) => ({ logs: state.logs.filter((l) => l.id !== logId) }));
        enqueue({
          id: `op-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          entity: 'log',
          action: 'delete',
          payload: { id: logId },
          createdAt: new Date().toISOString(),
          retries: 0,
        });
        setUndo(`Unchecked ${habit.name}`, () => {
          set((state) => ({ logs: [...state.logs.filter((l) => l.id !== logId), prevLog] }));
          enqueue({
            id: `op-undo-${Date.now()}`,
            entity: 'log',
            action: 'upsert',
            payload: prevLog,
            createdAt: new Date().toISOString(),
            retries: 0,
          });
        });
      } else {
        const nextLog: HabitLog = {
          id: logId,
          ownerId,
          habitId: habit.id,
          date: targetDate,
          status: 'completed',
          value: habit.target,
          updatedAt: new Date().toISOString(),
        };
        set((state) => ({
          logs: [...state.logs.filter((l) => l.id !== logId), nextLog],
        }));
        enqueue({
          id: `op-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          entity: 'log',
          action: 'upsert',
          payload: nextLog,
          createdAt: new Date().toISOString(),
          retries: 0,
        });
        setUndo(`Completed ${habit.name}`, () => {
          if (prevLog) {
            set((state) => ({ logs: [...state.logs.filter((l) => l.id !== logId), prevLog] }));
            enqueue({
              id: `op-undo-${Date.now()}`,
              entity: 'log',
              action: 'upsert',
              payload: prevLog,
              createdAt: new Date().toISOString(),
              retries: 0,
            });
          } else {
            set((state) => ({ logs: state.logs.filter((l) => l.id !== logId) }));
            enqueue({
              id: `op-undo-${Date.now()}`,
              entity: 'log',
              action: 'delete',
              payload: { id: logId },
              createdAt: new Date().toISOString(),
              retries: 0,
            });
          }
        });
      }
    },

    skipHabit: (habit, dateKey) => {
      const targetDate = dateKey ?? get().selectedDate;
      const ownerId = get().user?.uid ?? 'local';
      const logId = makeLogId(habit.id, targetDate);
      const prevLog = get().logs.find((l) => l.id === logId);

      const nextLog: HabitLog = {
        id: logId,
        ownerId,
        habitId: habit.id,
        date: targetDate,
        status: 'skipped',
        value: 0,
        updatedAt: new Date().toISOString(),
      };
      set((state) => ({
        logs: [...state.logs.filter((l) => l.id !== logId), nextLog],
      }));
      enqueue({
        id: `op-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        entity: 'log',
        action: 'upsert',
        payload: nextLog,
        createdAt: new Date().toISOString(),
        retries: 0,
      });
      setUndo(`Skipped ${habit.name}`, () => {
        if (prevLog) {
          set((state) => ({ logs: [...state.logs.filter((l) => l.id !== logId), prevLog] }));
          enqueue({
            id: `op-undo-${Date.now()}`,
            entity: 'log',
            action: 'upsert',
            payload: prevLog,
            createdAt: new Date().toISOString(),
            retries: 0,
          });
        } else {
          set((state) => ({ logs: state.logs.filter((l) => l.id !== logId) }));
          enqueue({
            id: `op-undo-${Date.now()}`,
            entity: 'log',
            action: 'delete',
            payload: { id: logId },
            createdAt: new Date().toISOString(),
            retries: 0,
          });
        }
      });
    },

    updateHabitValue: (habit, value, dateKey) => {
      const targetDate = dateKey ?? get().selectedDate;
      const ownerId = get().user?.uid ?? 'local';
      const logId = makeLogId(habit.id, targetDate);
      const safeVal = Math.max(0, Math.min(1000000, Math.round(value)));
      const nextStatus: HabitLog['status'] = safeVal >= habit.target ? 'completed' : 'partial';

      const nextLog: HabitLog = {
        id: logId,
        ownerId,
        habitId: habit.id,
        date: targetDate,
        status: nextStatus,
        value: safeVal,
        updatedAt: new Date().toISOString(),
      };
      set((state) => ({
        logs: [...state.logs.filter((l) => l.id !== logId), nextLog],
      }));
      enqueue({
        id: `op-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        entity: 'log',
        action: 'upsert',
        payload: nextLog,
        createdAt: new Date().toISOString(),
        retries: 0,
      });
    },

    rescheduleMissedItems: (missedHabits, missedTasks) => {
      const todayKey = toDateKey();
      const yesterdayKey = (() => {
        const d = new Date();
        d.setDate(d.getDate() - 1);
        return toDateKey(d);
      })();
      const ownerId = get().user?.uid ?? 'local';
      const nowIso = new Date().toISOString();

      // Mark yesterday's unlogged habits neutrally as skipped so banner clears cleanly
      const updatedLogs = [...get().logs];
      for (const h of missedHabits) {
        const yId = makeLogId(h.id, yesterdayKey);
        if (!updatedLogs.some((l) => l.id === yId)) {
          const skipLog: HabitLog = {
            id: yId,
            ownerId,
            habitId: h.id,
            date: yesterdayKey,
            status: 'skipped',
            value: 0,
            updatedAt: nowIso,
          };
          updatedLogs.push(skipLog);
          enqueue({
            id: `op-resched-${yId}`,
            entity: 'log',
            action: 'upsert',
            payload: skipLog,
            createdAt: nowIso,
            retries: 0,
          });
        }
      }

      // Move yesterday's missed course tasks to today
      const updatedCourses = get().courses.map((course) => {
        const relevant = missedTasks.filter((mt) => mt.courseId === course.id);
        if (relevant.length === 0) return course;
        const nextCourse: Course = {
          ...course,
          updatedAt: nowIso,
          tasks: course.tasks.map((t) =>
            relevant.some((mt) => mt.taskId === t.id) ? { ...t, dueDate: todayKey } : t,
          ),
        };
        enqueue({
          id: `op-course-${course.id}-${Date.now()}`,
          entity: 'course',
          action: 'upsert',
          payload: nextCourse,
          createdAt: nowIso,
          retries: 0,
        });
        return nextCourse;
      });

      set({
        logs: updatedLogs,
        courses: updatedCourses,
        dismissedMissedBannerFor: todayKey,
        selectedDate: todayKey,
      });
      persistFromState(get);
      get().showToast('Moved to today. Fresh slate.');
    },

    saveCourse: (course) => {
      const ownerId = get().user?.uid ?? 'local';
      const normalized: Course = { ...course, ownerId };
      pushRoutePath(getPathForRoute('courses'));
      set((state) => {
        const exists = state.courses.some((c) => c.id === normalized.id);
        return {
          courses: exists
            ? state.courses.map((c) => (c.id === normalized.id ? normalized : c))
            : [normalized, ...state.courses],
          planDraft: null,
          planCourseOpen: false,
          activeTab: 'courses',
          selectedCourseId: null,
        };
      });
      enqueue({
        id: `op-course-${Date.now()}`,
        entity: 'course',
        action: 'upsert',
        payload: normalized,
        createdAt: new Date().toISOString(),
        retries: 0,
      });
      get().showToast(`Saved "${normalized.title}".`);
    },

    deleteCourse: (courseId) => {
      set((state) => ({ courses: state.courses.filter((c) => c.id !== courseId) }));
      enqueue({
        id: `op-course-del-${Date.now()}`,
        entity: 'course',
        action: 'delete',
        payload: { id: courseId },
        createdAt: new Date().toISOString(),
        retries: 0,
      });
      get().showToast('Course removed.');
    },

    toggleCourseTask: (courseId, taskId) => {
      const nowIso = new Date().toISOString();
      let updatedCourse: Course | null = null;
      let taskTitle = '';
      let nowCompleted = false;

      set((state) => ({
        courses: state.courses.map((c) => {
          if (c.id !== courseId) return c;
          const nextTasks = c.tasks.map((t) => {
            if (t.id !== taskId) return t;
            taskTitle = t.title;
            nowCompleted = !t.completed;
            return {
              ...t,
              completed: nowCompleted,
              completedAt: nowCompleted ? nowIso : undefined,
            };
          });
          updatedCourse = { ...c, tasks: nextTasks, updatedAt: nowIso };
          return updatedCourse;
        }),
      }));

      if (updatedCourse) {
        enqueue({
          id: `op-ctask-${Date.now()}`,
          entity: 'course',
          action: 'upsert',
          payload: updatedCourse,
          createdAt: nowIso,
          retries: 0,
        });
        setUndo(nowCompleted ? `Completed "${taskTitle}"` : `Reopened "${taskTitle}"`, () => {
          get().toggleCourseTask(courseId, taskId);
        });
      }
    },

    deleteCourseTask: (courseId, taskId) => {
      const nowIso = new Date().toISOString();
      const targetCourse = get().courses.find((c) => c.id === courseId);
      const removedTask = targetCourse?.tasks.find((t) => t.id === taskId) ?? null;
      if (!targetCourse || !removedTask) return;

      const updatedCourse: Course = {
        ...targetCourse,
        tasks: targetCourse.tasks.filter((t) => t.id !== taskId),
        updatedAt: nowIso,
      };

      set((state) => ({
        courses: state.courses.map((c) => (c.id === courseId ? updatedCourse : c)),
      }));

      enqueue({
        id: `op-ctask-del-${Date.now()}`,
        entity: 'course',
        action: 'upsert',
        payload: updatedCourse,
        createdAt: nowIso,
        retries: 0,
      });

      setUndo(`Removed "${removedTask.title}"`, () => {
        const restoreIso = new Date().toISOString();
        let restoredCourse: Course | null = null;
        set((state) => ({
          courses: state.courses.map((c) => {
            if (c.id !== courseId) return c;
            if (c.tasks.some((t) => t.id === removedTask.id)) return c;
            const nextTasks = [...c.tasks, removedTask].sort((a, b) => a.dayNumber - b.dayNumber);
            restoredCourse = { ...c, tasks: nextTasks, updatedAt: restoreIso };
            return restoredCourse;
          }),
        }));
        if (restoredCourse) {
          enqueue({
            id: `op-ctask-undo-${Date.now()}`,
            entity: 'course',
            action: 'upsert',
            payload: restoredCourse,
            createdAt: restoreIso,
            retries: 0,
          });
        }
      });
    },

    updateSettings: (partial) => {
      const nowIso = new Date().toISOString();
      const next: UserSettings = {
        ...get().settings,
        ...partial,
        ownerId: get().user?.uid ?? 'local',
        updatedAt: nowIso,
      };
      set({ settings: next });
      enqueue({
        id: `op-settings-${Date.now()}`,
        entity: 'settings',
        action: 'upsert',
        payload: next,
        createdAt: nowIso,
        retries: 0,
      });
    },

    setTheme: (theme) => get().updateSettings({ theme }),
    setTextScale: (textScale) => get().updateSettings({ textScale }),

    loadDemoDataLocally: () => {
      const ownerId = get().user?.uid ?? 'local';
      const habits = buildDemoHabits(ownerId);
      const logs = buildDemoLogs(habits, ownerId);
      const courses = buildDemoCourses(ownerId);
      const settings = buildDefaultSettings(ownerId);
      set({ habits, logs, courses, settings, dismissedMissedBannerFor: null });
      persistFromState(get);
      get().showToast('Demo habits and courses loaded.');
    },

    clearAndDeleteAccountData: async () => {
      const user = get().user;
      if (user) {
        await deleteAllUserData(user.uid);
      }
      localStorage.removeItem(STORAGE_KEY);
      pushRoutePath(getPathForRoute('today'), true);
      set({
        habits: [],
        logs: [],
        courses: [],
        settings: buildDefaultSettings('local'),
        outbox: [],
        hasSeedPrompt: false,
        activeTab: 'today',
        selectedCourseId: null,
      });
      get().showToast('All account data deleted.');
    },
  };
});
