import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, toLocalDateKeyInTimezone } from '@cadence/shared';
import type { Course, Habit, HabitLog, SyncMutation, UserProfile } from '@cadence/shared';

const memoryState = {
  profile: null as UserProfile | null,
  habits: [] as Habit[],
  logs: [] as HabitLog[],
  courses: [] as Course[],
  outbox: [] as SyncMutation[],
  lastSyncAt: null as string | null,
  diagLogs: [] as string[],
  walkingResets: {} as Record<string, string>,
};

let serverOnline = false;
let serverExtraLogs: HabitLog[] = [];
const serverCalls: SyncMutation[] = [];

vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn(async () => 'mock-refresh-token'),
  setItemAsync: vi.fn(async () => {}),
  deleteItemAsync: vi.fn(async () => {}),
}));

vi.mock('expo-notifications', () => ({
  setNotificationHandler: vi.fn(),
  getPermissionsAsync: vi.fn(async () => ({ granted: false })),
  requestPermissionsAsync: vi.fn(async () => ({ granted: true })),
  cancelAllScheduledNotificationsAsync: vi.fn(async () => {}),
  scheduleNotificationAsync: vi.fn(async () => ''),
  SchedulableTriggerInputTypes: { CALENDAR: 'calendar' },
}));

vi.mock('react-native-android-widget', () => ({
  requestWidgetUpdate: vi.fn(async () => {}),
  FlexWidget: 'FlexWidget',
  TextWidget: 'TextWidget',
}));

vi.mock('../src/services/steps', () => ({
  clearNativeStepData: vi.fn(async () => {}),
  getNativeStepBuildInfo: vi.fn(async () => ({ nativeBuildTag: 'bootcount-v3' })),
  getNativeStepDiagnosticLogs: vi.fn(async () => []),
  getStoredNativeDailySteps: vi.fn(async () => ({})),
  resetNativeTodaySteps: vi.fn(async () => {}),
  stopNativeStepTracking: vi.fn(async () => {}),
  updateNativeStepTarget: vi.fn(async () => {}),
}));

vi.mock('../src/db/sqlite', () => ({
  localDb: {
    loadSnapshot: vi.fn(async () => ({
      profile: memoryState.profile,
      habits: [...memoryState.habits],
      logs: [...memoryState.logs],
      courses: [...memoryState.courses],
      outbox: [...memoryState.outbox],
      lastSyncAt: memoryState.lastSyncAt,
      stepTrackingEnabled: false,
    })),
    saveProfile: vi.fn(async (p: UserProfile | null) => {
      memoryState.profile = p;
    }),
    saveLastSyncAt: vi.fn(async (iso: string) => {
      memoryState.lastSyncAt = iso;
    }),
    saveStepTrackingEnabled: vi.fn(async () => {}),
    loadStepDiagLogs: vi.fn(async () => [...memoryState.diagLogs]),
    appendStepDiagLog: vi.fn(async (entry: string) => {
      memoryState.diagLogs = [...memoryState.diagLogs, entry].slice(-200);
    }),
    loadWalkingResets: vi.fn(async () => ({ ...memoryState.walkingResets })),
    saveWalkingResetAt: vi.fn(async (dateKey: string, iso: string) => {
      memoryState.walkingResets[dateKey] = iso;
    }),
    upsertHabit: vi.fn(async (h: Habit) => {
      memoryState.habits = [...memoryState.habits.filter((x) => x.id !== h.id), h];
    }),
    upsertHabitLog: vi.fn(async (l: HabitLog) => {
      memoryState.logs = [...memoryState.logs.filter((x) => x.id !== l.id), l];
    }),
    upsertNativeStepLog: vi.fn(async (l: HabitLog) => {
      memoryState.logs = [...memoryState.logs.filter((x) => x.id !== l.id), l];
    }),
    deleteHabitLog: vi.fn(async (id: string) => {
      memoryState.logs = memoryState.logs.filter((x) => x.id !== id);
    }),
    upsertCourse: vi.fn(async (c: Course) => {
      memoryState.courses = [...memoryState.courses.filter((x) => x.id !== c.id), c];
    }),
    deleteCourse: vi.fn(async (id: string) => {
      memoryState.courses = memoryState.courses.filter((x) => x.id !== id);
    }),
    replaceCourses: vi.fn(async (cs: Course[]) => {
      memoryState.courses = cs;
    }),
    replaceHabitsAndLogs: vi.fn(async (hs: Habit[], ls: HabitLog[]) => {
      memoryState.habits = hs;
      const map = new Map(memoryState.logs.map((l) => [l.id, l]));
      for (const l of ls) map.set(l.id, l);
      memoryState.logs = Array.from(map.values());
    }),
    enqueueOutbox: vi.fn(async (m: SyncMutation) => {
      memoryState.outbox.push(m);
    }),
    removeOutboxIds: vi.fn(async (ids: string[]) => {
      const set = new Set(ids);
      memoryState.outbox = memoryState.outbox.filter((m) => !set.has(m.mutationId));
    }),
    updateCourseTask: vi.fn(async (taskId: string, patch: Partial<Course['tasks'][number]>) => {
      memoryState.courses = memoryState.courses.map((c) => ({
        ...c,
        tasks: c.tasks.map((t) => (t.id === taskId ? { ...t, ...patch } : t)),
      }));
    }),
    clearAll: vi.fn(async () => {
      memoryState.profile = null;
      memoryState.habits = [];
      memoryState.logs = [];
      memoryState.courses = [];
      memoryState.outbox = [];
      memoryState.lastSyncAt = null;
    }),
  },
}));

vi.mock('../src/api/client', () => ({
  hasStoredSession: vi.fn(async () => true),
  api: {
    logout: vi.fn(async () => {}),
    sync: vi.fn(async (mutations: SyncMutation[]) => {
      if (!serverOnline) throw new Error('Network request failed');
      serverCalls.push(...mutations);
      return {
        appliedIds: mutations.map((m) => m.mutationId),
        skippedIds: [],
        habits: memoryState.habits,
        logs: [...memoryState.logs, ...serverExtraLogs],
        courses: memoryState.courses,
        deletions: { habits: [], habitLogs: ['stale-deleted-log'], courses: [], courseTasks: [] },
        profile: memoryState.profile,
        serverTime: '2026-12-27T12:00:00.000Z',
      };
    }),
  },
}));

import { useAppStore } from '../src/store/useAppStore';

describe('useAppStore offline-to-online sync & app flows', () => {
  beforeEach(() => {
    serverOnline = false;
    serverExtraLogs = [];
    serverCalls.length = 0;
    memoryState.profile = {
      id: 'u1',
      email: 'alice@example.com',
      displayName: 'Alice',
      timezone: 'Asia/Kolkata',
      leetcodeUsername: '',
      dailyStudyBudgetMinutes: 60,
      remindersEnabled: true,
      quietHoursEnabled: true,
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
      theme: 'system',
      textScale: 'standard',
      onboardingCompleted: true,
      createdAt: '2026-12-27T00:00:00.000Z',
      updatedAt: '2026-12-27T00:00:00.000Z',
    };
    memoryState.habits = [
      {
        id: 'h1',
        userId: 'u1',
        name: 'Walking',
        type: 'walking',
        target: 6000,
        unit: 'steps',
        repeatDays: [0, 1, 2, 3, 4, 5, 6],
        reminderTime: '08:00',
        reminderEnabled: true,
        archived: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ];
    memoryState.logs = [
      {
        id: 'stale-deleted-log',
        userId: 'u1',
        habitId: 'h1',
        localDate: '2026-12-25',
        value: 6000,
        status: 'completed',
        source: 'manual',
        updatedAt: '2026-12-25T10:00:00.000Z',
      },
    ];
    memoryState.courses = [];
    memoryState.outbox = [];
    memoryState.diagLogs = [];
    memoryState.walkingResets = {};
  });

  it('queues habit tick and manual course creation offline, then flushes on reconnect and applies deletions', async () => {
    await useAppStore.getState().hydrate();
    expect(useAppStore.getState().habits).toHaveLength(1);

    // Offline habit tick on today
    const todayKey = toLocalDateKeyInTimezone('Asia/Kolkata');
    await useAppStore.getState().toggleHabitComplete(memoryState.habits[0], todayKey);
    expect(useAppStore.getState().logs.some((l) => l.id === `h1_${todayKey}`)).toBe(true);
    expect(useAppStore.getState().undo?.label).toBe('Completed Walking');

    // Offline manual course creation
    await useAppStore.getState().saveCourse({
      id: 'c1',
      title: 'DSA Prep',
      days: 3,
      minutesPerDay: 30,
      level: 'intermediate',
      startDate: '2026-12-27',
      status: 'active',
      createdAt: '2026-12-27T10:00:00.000Z',
      updatedAt: '2026-12-27T10:00:00.000Z',
      tasks: [
        {
          id: 't1',
          courseId: 'c1',
          dayNumber: 1,
          weekNumber: 1,
          orderIndex: 0,
          dueDate: '2026-12-27',
          title: 'Arrays',
          details: '',
          estMinutes: 30,
          kind: 'learn',
          doneAt: null,
          updatedAt: '2026-12-27T10:00:00.000Z',
        },
      ],
    });

    // Wait a tick for failed background flush while offline
    await new Promise((r) => setTimeout(r, 10));
    expect(useAppStore.getState().outboxCount).toBe(2);

    // Come back online and flushSync
    serverOnline = true;
    await useAppStore.getState().flushSync();

    expect(useAppStore.getState().outboxCount).toBe(0);
    expect(serverCalls).toHaveLength(2);
    // Server deletion tombstone removed stale-deleted-log from local SQLite & store
    expect(useAppStore.getState().logs.some((l) => l.id === 'stale-deleted-log')).toBe(false);
  });

  it('reverts a habit completion cleanly when undo is triggered within 5 seconds', async () => {
    await useAppStore.getState().hydrate();
    const todayKey = toLocalDateKeyInTimezone('Asia/Kolkata');
    await useAppStore.getState().toggleHabitComplete(memoryState.habits[0], todayKey);
    expect(useAppStore.getState().logs.some((l) => l.id === `h1_${todayKey}`)).toBe(true);

    const undo = useAppStore.getState().undo;
    expect(undo).toBeTruthy();
    useAppStore.getState().clearUndo();
    await undo!.revert();

    expect(useAppStore.getState().logs.some((l) => l.id === `h1_${todayKey}`)).toBe(false);
  });

  it('blocks duplicate active habits offline, supports remove + 5s undo, and restores archived habit with history', async () => {
    await useAppStore.getState().hydrate();

    // Duplicate name with extra spaces & different case is rejected offline
    await expect(
      useAppStore.getState().upsertHabit({
        id: 'h-dup',
        name: '  WALKING  ',
        type: 'walking',
        target: 7000,
        unit: 'steps',
        repeatDays: [0, 1, 2, 3, 4, 5, 6],
        reminderTime: '08:00',
        reminderEnabled: true,
        archived: false,
        createdAt: '2026-12-27T11:00:00.000Z',
        updatedAt: '2026-12-27T11:00:00.000Z',
      }),
    ).rejects.toThrow('You already have this habit');

    // Remove habit -> archives it and exposes 5s Undo
    await useAppStore.getState().removeHabit('h1');
    expect(useAppStore.getState().habits.find((h) => h.id === 'h1')?.archived).toBe(true);
    expect(useAppStore.getState().undo?.label).toBe('Removed Walking');

    // Undo restores it immediately
    const removeUndo = useAppStore.getState().undo!;
    useAppStore.getState().clearUndo();
    await removeUndo.revert();
    expect(useAppStore.getState().habits.find((h) => h.id === 'h1')?.archived).toBe(false);

    // Remove again, then re-add "  walking " -> restores h1 with its existing id
    await useAppStore.getState().removeHabit('h1');
    const restored = await useAppStore.getState().upsertHabit({
      id: 'h-new-id',
      name: '  walking ',
      type: 'walking',
      target: 8000,
      unit: 'steps',
      repeatDays: [1, 2, 3],
      reminderTime: '07:00',
      reminderEnabled: false,
      archived: false,
      createdAt: '2026-12-27T12:00:00.000Z',
      updatedAt: '2026-12-27T12:00:00.000Z',
    });
    expect(restored.id).toBe('h1');
    expect(restored.archived).toBe(false);
    expect(restored.target).toBe(8000);
  });

  it('edits and deletes courses offline and flushes course delete on sync', async () => {
    memoryState.courses = [
      {
        id: 'c-local',
        userId: 'u1',
        title: 'Local Course',
        level: 'beginner',
        startDate: '2026-12-20',
        days: 2,
        minutesPerDay: 30,
        status: 'active',
        tasks: [
          {
            id: 'cl-1',
            courseId: 'c-local',
            dayNumber: 1,
            weekNumber: 1,
            orderIndex: 0,
            dueDate: '2026-12-20',
            title: 'Done Task',
            details: '',
            estMinutes: 30,
            kind: 'learn',
            doneAt: '2026-12-20T09:00:00.000Z',
            updatedAt: '2026-12-20T09:00:00.000Z',
          },
          {
            id: 'cl-2',
            courseId: 'c-local',
            dayNumber: 2,
            weekNumber: 1,
            orderIndex: 0,
            dueDate: '2026-12-21',
            title: 'Pending Task',
            details: '',
            estMinutes: 30,
            kind: 'practice',
            doneAt: null,
            updatedAt: '2026-12-20T00:00:00.000Z',
          },
        ],
        createdAt: '2026-12-20T00:00:00.000Z',
        updatedAt: '2026-12-20T00:00:00.000Z',
      },
    ];

    await useAppStore.getState().hydrate();
    expect(useAppStore.getState().courses).toHaveLength(1);

    // Edit course offline while keeping done task intact
    await useAppStore.getState().saveCourse({
      ...memoryState.courses[0],
      title: 'Edited Local Course',
      startDate: '2026-12-25',
      tasks: [
        memoryState.courses[0].tasks[0],
        { ...memoryState.courses[0].tasks[1], dueDate: '2026-12-26' },
      ],
      updatedAt: '2026-12-27T10:00:00.000Z',
    });
    expect(useAppStore.getState().courses[0].title).toBe('Edited Local Course');
    expect(useAppStore.getState().courses[0].tasks[0].doneAt).toBe('2026-12-20T09:00:00.000Z');

    // Delete course offline -> queues course delete in outbox
    await useAppStore.getState().removeCourse('c-local');
    expect(useAppStore.getState().courses).toHaveLength(0);
    expect(useAppStore.getState().outboxCount).toBe(2);

    // Reconnect and flush
    serverOnline = true;
    await useAppStore.getState().flushSync();
    expect(useAppStore.getState().outboxCount).toBe(0);
    expect(serverCalls.some((m) => m.entity === 'course' && m.action === 'delete')).toBe(true);
  });

  it('supports Completed/Partial switching, enforces midnight lock, records missed habits, and locks past course completions', async () => {
    const todayKey = toLocalDateKeyInTimezone('Asia/Kolkata');
    const yesterdayKey = addDays(todayKey, -1);
    memoryState.habits[0].createdAt = `${yesterdayKey}T06:00:00.000Z`;
    memoryState.courses = [
      {
        id: 'c-lock',
        userId: 'u1',
        title: 'Course Lock',
        level: 'beginner',
        startDate: yesterdayKey,
        days: 2,
        minutesPerDay: 20,
        status: 'active',
        tasks: [
          {
            id: 't-past-done',
            courseId: 'c-lock',
            dayNumber: 1,
            weekNumber: 1,
            orderIndex: 0,
            dueDate: yesterdayKey,
            title: 'Done Yesterday',
            details: '',
            estMinutes: 20,
            kind: 'learn',
            doneAt: `${yesterdayKey}T10:00:00.000Z`,
            updatedAt: `${yesterdayKey}T10:00:00.000Z`,
          },
          {
            id: 't-overdue',
            courseId: 'c-lock',
            dayNumber: 1,
            weekNumber: 1,
            orderIndex: 1,
            dueDate: yesterdayKey,
            title: 'Overdue Today',
            details: '',
            estMinutes: 20,
            kind: 'practice',
            doneAt: null,
            updatedAt: `${yesterdayKey}T00:00:00.000Z`,
          },
        ],
        createdAt: `${yesterdayKey}T00:00:00.000Z`,
        updatedAt: `${yesterdayKey}T00:00:00.000Z`,
      },
    ];

    await useAppStore.getState().hydrate();

    // Yesterday's unmarked habit is recorded as missed on rollover
    const missedLog = useAppStore.getState().logs.find((l) => l.id === `h1_${yesterdayKey}`);
    expect(missedLog?.status).toBe('missed');

    // Past date cannot be edited
    await expect(
      useAppStore.getState().toggleHabitComplete(memoryState.habits[0], yesterdayKey),
    ).rejects.toThrow('Day is locked after midnight');

    // Today can switch Partial -> Completed
    await useAppStore.getState().markHabitPartial(memoryState.habits[0], todayKey);
    expect(useAppStore.getState().logs.find((l) => l.id === `h1_${todayKey}`)?.status).toBe('partial');
    await useAppStore.getState().toggleHabitComplete(memoryState.habits[0], todayKey);
    expect(useAppStore.getState().logs.find((l) => l.id === `h1_${todayKey}`)?.status).toBe('completed');

    // Past completed course task cannot be changed, overdue task can be completed dated today
    await expect(useAppStore.getState().toggleCourseTask('t-past-done', false)).rejects.toThrow(
      'Past completions cannot be changed',
    );
    await useAppStore.getState().toggleCourseTask('t-overdue', true);
    const completedOverdue = useAppStore
      .getState()
      .courses[0].tasks.find((t) => t.id === 't-overdue');
    expect(toLocalDateKeyInTimezone('Asia/Kolkata', new Date(completedOverdue!.doneAt!))).toBe(todayKey);
  });

  it('updates Walking status automatically from steps, respects Skip, and locks at midnight', async () => {
    const todayKey = toLocalDateKeyInTimezone('Asia/Kolkata');
    const yesterdayKey = addDays(todayKey, -1);
    await useAppStore.getState().hydrate();

    await useAppStore.getState().setStepTrackingEnabled(true);
    expect(useAppStore.getState().stepTrackingEnabled).toBe(true);

    await useAppStore
      .getState()
      .recordWalkingSteps(memoryState.habits[0], todayKey, 1500, 'accelerometer', { flushNow: true });
    let walkLog = useAppStore.getState().logs.find((l) => l.id === `h1_${todayKey}`);
    expect(walkLog?.status).toBe('partial');
    expect(walkLog?.source).toBe('accelerometer');

    await useAppStore
      .getState()
      .recordWalkingSteps(memoryState.habits[0], todayKey, 6500, 'health_connect', { flushNow: true });
    walkLog = useAppStore.getState().logs.find((l) => l.id === `h1_${todayKey}`);
    expect(walkLog?.status).toBe('completed');
    expect(walkLog?.value).toBe(6500);

    // Skip pauses step updates for today
    await useAppStore.getState().skipHabit(memoryState.habits[0], todayKey);
    await useAppStore
      .getState()
      .recordWalkingSteps(memoryState.habits[0], todayKey, 7000, 'health_connect', { flushNow: true });
    walkLog = useAppStore.getState().logs.find((l) => l.id === `h1_${todayKey}`);
    expect(walkLog?.status).toBe('skipped');

    // Past day stays locked
    await expect(
      useAppStore
        .getState()
        .recordWalkingSteps(memoryState.habits[0], yesterdayKey, 3000, 'pedometer', { flushNow: true }),
    ).rejects.toThrow('Day is locked after midnight');
  });

  it('syncs native background steps recorded while app was closed into SQLite on open', async () => {
    const todayKey = toLocalDateKeyInTimezone('Asia/Kolkata');
    const yesterdayKey = addDays(todayKey, -1);
    memoryState.habits[0].createdAt = `${yesterdayKey}T06:00:00.000Z`;

    await useAppStore.getState().hydrate();
    await useAppStore.getState().syncNativeDailySteps({
      [yesterdayKey]: 4200,
      [todayKey]: 6100,
    });

    const yLog = useAppStore.getState().logs.find((l) => l.id === `h1_${yesterdayKey}`);
    const tLog = useAppStore.getState().logs.find((l) => l.id === `h1_${todayKey}`);
    expect(yLog?.value).toBe(4200);
    expect(yLog?.status).toBe('partial');
    expect(tLog?.value).toBe(6100);
    expect(tLog?.status).toBe('completed');
  });

  it('applies server habit_log deletion tombstones for past dates without triggering midnight lock error', async () => {
    await useAppStore.getState().hydrate();
    serverOnline = true;
    await useAppStore.getState().flushSync();
    expect(useAppStore.getState().syncError).toBeNull();
    expect(useAppStore.getState().logs.some((l) => l.id === 'stale-deleted-log')).toBe(false);
  });

  it("resets today's walking steps to 0, deletes server log so sync cannot restore it, and recalculates status", async () => {
    const todayKey = toLocalDateKeyInTimezone('Asia/Kolkata');
    await useAppStore.getState().hydrate();

    await useAppStore
      .getState()
      .recordWalkingSteps(memoryState.habits[0], todayKey, 76994, 'pedometer', { flushNow: true });
    expect(useAppStore.getState().logs.find((l) => l.id === `h1_${todayKey}`)?.status).toBe('completed');

    await useAppStore.getState().resetWalkingSteps(memoryState.habits[0], todayKey);
    expect(useAppStore.getState().logs.find((l) => l.id === `h1_${todayKey}`)).toBeUndefined();
    expect(useAppStore.getState().outboxCount).toBeGreaterThan(0);

    serverOnline = true;
    await useAppStore.getState().flushSync();
    expect(
      serverCalls.some(
        (m) => m.entity === 'habit_log' && m.action === 'delete' && m.payload.id === `h1_${todayKey}`,
      ),
    ).toBe(true);
    expect(useAppStore.getState().logs.find((l) => l.id === `h1_${todayKey}`)).toBeUndefined();

    // Even if server returns an older walking log from before the reset, sync blocks restoring it
    serverExtraLogs = [
      {
        id: `h1_${todayKey}`,
        userId: 'u1',
        habitId: 'h1',
        localDate: todayKey,
        value: 76994,
        status: 'completed',
        source: 'pedometer',
        updatedAt: new Date(Date.now() - 60_000).toISOString(),
      },
    ];
    await useAppStore.getState().flushSync();
    expect(useAppStore.getState().logs.find((l) => l.id === `h1_${todayKey}`)).toBeUndefined();
  });
});
