import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { InMemoryRepository } from '../src/db/memoryRepository.js';

async function setupTestApp() {
  const repo = new InMemoryRepository();
  const config = loadConfig({ nodeEnv: 'test' });

  const app = await buildApp({
    config,
    repo,
    enableRateLimit: false,
    verifyGoogle: async (token) => ({
      sub: `sub-${token}`,
      email: `${token}@example.com`,
      name: token,
    }),
    leetCodeFetcher: async (username) => ({
      username,
      found: true,
      recentAcceptedToday: 2,
      acceptedTitlesToday: ['Two Sum', 'Valid Parentheses'],
      totalSolved: 150,
      easySolved: 80,
      mediumSolved: 60,
      hardSolved: 10,
      checkedAt: new Date().toISOString(),
      fromCache: false,
    }),
  });

  const authRes = await app.inject({
    method: 'POST',
    url: '/auth/google',
    payload: { idToken: 'alice-token-1234', timezone: 'Asia/Kolkata' },
  });
  const authBody = authRes.json();

  return {
    app,
    repo,
    accessToken: authBody.accessToken as string,
    refreshToken: authBody.refreshToken as string,
  };
}

describe('Cadence Fastify API', () => {
  it('refuses to start in production when ALLOW_DEV_AUTH_BYPASS=true', async () => {
    const repo = new InMemoryRepository();
    const config = loadConfig({
      nodeEnv: 'production',
      allowDevAuthBypass: true,
    });
    await expect(buildApp({ config, repo, enableRateLimit: false })).rejects.toThrow(
      /ALLOW_DEV_AUTH_BYPASS=true/,
    );
  });

  it('handles Google auth, refresh rotation, and single-device logout', async () => {
    const { app, accessToken, refreshToken: deviceARefresh } = await setupTestApp();

    // Sign in on Device B with the same Google user
    const deviceBAuth = await app.inject({
      method: 'POST',
      url: '/auth/google',
      payload: { idToken: 'alice-token-1234', timezone: 'Asia/Kolkata' },
    });
    const deviceBRefresh = deviceBAuth.json().refreshToken as string;

    const meRes = await app.inject({
      method: 'GET',
      url: '/me',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json().user.timezone).toBe('Asia/Kolkata');

    // Device A logs out -> only Device A's refresh token is revoked
    const logoutRes = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { refreshToken: deviceARefresh },
    });
    expect(logoutRes.statusCode).toBe(200);

    const deviceARefreshAttempt = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: deviceARefresh },
    });
    expect(deviceARefreshAttempt.statusCode).toBe(401);

    // Device B's refresh token still works!
    const deviceBRefreshAttempt = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: deviceBRefresh },
    });
    expect(deviceBRefreshAttempt.statusCode).toBe(200);
    const rotatedB = deviceBRefreshAttempt.json().refreshToken as string;

    // Replay of old Device B refresh token is rejected
    const replayRes = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: deviceBRefresh },
    });
    expect(replayRes.statusCode).toBe(401);
    expect(rotatedB).toBeTruthy();
  });

  it('handles offline-to-online sync, clock-skew clamping, and delete tombstones', async () => {
    const { app, accessToken } = await setupTestApp();

    // Device A creates a habit with a skewed future clock (2099-01-01)
    const syncFutureRes = await app.inject({
      method: 'POST',
      url: '/sync',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        mutations: [
          {
            mutationId: 'mut-future-habit',
            entity: 'habit',
            action: 'upsert',
            clientUpdatedAt: '2099-01-01T00:00:00.000Z',
            payload: {
              id: 'h-walk',
              name: 'Walking',
              type: 'walking',
              target: 6000,
              unit: 'steps',
              repeatDays: [0, 1, 2, 3, 4, 5, 6],
              reminderTime: '08:00',
              reminderEnabled: true,
              archived: false,
              createdAt: '2026-12-27T00:00:00.000Z',
              updatedAt: '2099-01-01T00:00:00.000Z',
            },
          },
        ],
      },
    });
    expect(syncFutureRes.statusCode).toBe(200);
    const serverTime1 = syncFutureRes.json().serverTime as string;
    // Server clamped updatedAt to serverNowIso (not 2099!)
    expect(syncFutureRes.json().habits[0].updatedAt <= serverTime1).toBe(true);

    // Device B can now update the habit without being blocked by the 2099 clock
    const syncNormalUpdate = await app.inject({
      method: 'POST',
      url: '/sync',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        since: serverTime1,
        mutations: [
          {
            mutationId: 'mut-update-habit',
            entity: 'habit',
            action: 'upsert',
            clientUpdatedAt: new Date(Date.now() + 5000).toISOString(),
            baseUpdatedAt: syncFutureRes.json().habits[0].updatedAt,
            payload: {
              id: 'h-walk',
              name: 'Brisk Walking',
              type: 'walking',
              target: 7000,
              unit: 'steps',
              repeatDays: [0, 1, 2, 3, 4, 5, 6],
              reminderTime: '08:00',
              reminderEnabled: true,
              archived: false,
              createdAt: '2026-12-27T00:00:00.000Z',
              updatedAt: new Date().toISOString(),
            },
          },
        ],
      },
    });
    expect(syncNormalUpdate.statusCode).toBe(200);
    expect(syncNormalUpdate.json().habits[0].name).toBe('Brisk Walking');

    // Sync a habit_log, then delete it and verify delete tombstone is returned on delta pull
    const todayKey = new Date().toISOString().slice(0, 10);
    const logId = `h-walk_${todayKey}`;
    const logMut = {
      mutationId: 'mut-log-1',
      entity: 'habit_log',
      action: 'upsert',
      clientUpdatedAt: new Date().toISOString(),
      payload: {
        id: logId,
        habitId: 'h-walk',
        localDate: todayKey,
        value: 7000,
        status: 'completed',
        source: 'health_connect',
        updatedAt: new Date().toISOString(),
      },
    };
    const syncLog = await app.inject({
      method: 'POST',
      url: '/sync',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { mutations: [logMut] },
    });
    const beforeDeleteTime = syncLog.json().serverTime as string;

    const delSync = await app.inject({
      method: 'POST',
      url: '/sync',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        since: beforeDeleteTime,
        mutations: [
          {
            mutationId: 'mut-log-del-1',
            entity: 'habit_log',
            action: 'delete',
            clientUpdatedAt: new Date().toISOString(),
            payload: {
              id: logId,
              habitId: 'h-walk',
              localDate: todayKey,
            },
          },
        ],
      },
    });
    expect(delSync.statusCode).toBe(200);
    expect(delSync.json().deletions.habitLogs).toContain(logId);

    // Repeating same mutation is skipped idempotently
    const replayDel = await app.inject({
      method: 'POST',
      url: '/sync',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        since: beforeDeleteTime,
        mutations: [
          {
            mutationId: 'mut-log-del-1',
            entity: 'habit_log',
            action: 'delete',
            clientUpdatedAt: new Date().toISOString(),
            payload: {
              id: logId,
              habitId: 'h-walk',
              localDate: todayKey,
            },
          },
        ],
      },
    });
    expect(replayDel.json().skippedIds).toEqual(['mut-log-del-1']);
  });

  it('creates manual courses, adds/edits tasks, syncs course mutations, and reschedules overdue tasks', async () => {
    const { app, accessToken } = await setupTestApp();

    const createRes = await app.inject({
      method: 'POST',
      url: '/courses',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        title: 'Python Basics',
        level: 'beginner',
        days: 5,
        minutesPerDay: 30,
        startDate: '2026-12-24',
        tasks: [
          {
            dayNumber: 1,
            orderIndex: 0,
            title: 'Variables & Types',
            details: 'Read chapter 1',
            estMinutes: 25,
          },
          {
            dayNumber: 3,
            orderIndex: 0,
            title: 'Loops & Functions',
            details: '',
            estMinutes: 30,
          },
        ],
      },
    });
    expect(createRes.statusCode).toBe(201);
    const course = createRes.json().course;
    expect(course.tasks).toHaveLength(2);
    expect(course.tasks[0].dueDate).toBe('2026-12-24');
    expect(course.tasks[1].dueDate).toBe('2026-12-26');

    const patchCourseRes = await app.inject({
      method: 'PATCH',
      url: `/courses/${course.id}`,
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { title: 'Python Foundations' },
    });
    expect(patchCourseRes.statusCode).toBe(200);
    expect(patchCourseRes.json().course.title).toBe('Python Foundations');

    const addTaskRes = await app.inject({
      method: 'POST',
      url: `/courses/${course.id}/tasks`,
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        dayNumber: 4,
        orderIndex: 0,
        title: 'Lists & Dicts',
        details: 'Practice 5 problems',
        estMinutes: 30,
      },
    });
    expect(addTaskRes.statusCode).toBe(201);
    expect(addTaskRes.json().task.dueDate).toBe('2026-12-27');

    // Sync a course_task patch idempotently
    const syncCourseRes = await app.inject({
      method: 'POST',
      url: '/sync',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        mutations: [
          {
            mutationId: 'mut-task-1',
            entity: 'course_task',
            action: 'patch',
            clientUpdatedAt: '2026-12-27T09:10:00.000Z',
            payload: {
              id: course.tasks[0].id,
              title: 'Variables, Types & Casting',
            },
          },
        ],
      },
    });
    expect(syncCourseRes.statusCode).toBe(200);
    expect(syncCourseRes.json().appliedIds).toEqual(['mut-task-1']);

    // Reschedule overdue tasks to 2026-12-27
    const reschedRes = await app.inject({
      method: 'POST',
      url: `/courses/${course.id}/reschedule`,
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { anchorDate: '2026-12-27' },
    });
    expect(reschedRes.statusCode).toBe(200);
    expect(reschedRes.json().updatedCount).toBe(3);
    expect(reschedRes.json().course.tasks[0].dueDate).toBe('2026-12-27');
  });

  it('checks LeetCode username and supports account export & deletion', async () => {
    const { app, accessToken } = await setupTestApp();

    const lcRes = await app.inject({
      method: 'GET',
      url: '/leetcode/check?username=neal_wu',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(lcRes.statusCode).toBe(200);
    expect(lcRes.json().result.recentAcceptedToday).toBe(2);

    const delRes = await app.inject({
      method: 'DELETE',
      url: '/me',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(delRes.statusCode).toBe(200);

    const meAfter = await app.inject({
      method: 'GET',
      url: '/me',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(meAfter.statusCode).toBe(404);
  });

  it('blocks duplicate habit names (409), restores removed habits, and merges /sync duplicates', async () => {
    const { app, accessToken } = await setupTestApp();

    // Create initial habit
    const h1Res = await app.inject({
      method: 'POST',
      url: '/habits',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        id: 'h-orig',
        name: 'Walking',
        type: 'walking',
        target: 6000,
        unit: 'steps',
        repeatDays: [0, 1, 2, 3, 4, 5, 6],
        reminderTime: '08:00',
        reminderEnabled: true,
      },
    });
    expect(h1Res.statusCode).toBe(201);

    // Duplicate create with different case and spaces -> 409
    const dupCreateRes = await app.inject({
      method: 'POST',
      url: '/habits',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        name: '  walking  ',
        type: 'walking',
        target: 8000,
        unit: 'steps',
        repeatDays: [1, 2],
        reminderTime: '09:00',
        reminderEnabled: false,
      },
    });
    expect(dupCreateRes.statusCode).toBe(409);

    // Create second habit and try renaming it to "  WALKING " -> 409
    const h2Res = await app.inject({
      method: 'POST',
      url: '/habits',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        id: 'h-two',
        name: 'Reading',
        type: 'custom',
        target: 20,
        unit: 'min',
        repeatDays: [0, 1, 2, 3, 4, 5, 6],
        reminderTime: '21:00',
        reminderEnabled: true,
      },
    });
    expect(h2Res.statusCode).toBe(201);

    const dupRenameRes = await app.inject({
      method: 'PATCH',
      url: '/habits/h-two',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { name: '  WALKING ' },
    });
    expect(dupRenameRes.statusCode).toBe(409);

    // Remove (archive) Reading, then re-add " reading " -> restores h-two
    await app.inject({
      method: 'PATCH',
      url: '/habits/h-two',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { archived: true },
    });
    const restoreRes = await app.inject({
      method: 'POST',
      url: '/habits',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        name: ' reading ',
        type: 'custom',
        target: 30,
        unit: 'min',
        repeatDays: [0, 1, 2, 3, 4, 5, 6],
        reminderTime: '21:00',
        reminderEnabled: true,
      },
    });
    expect(restoreRes.statusCode).toBe(200);
    expect(restoreRes.json().habit.id).toBe('h-two');
    expect(restoreRes.json().habit.archived).toBe(false);
    expect(restoreRes.json().habit.target).toBe(30);

    // Another device syncs a duplicate "  walking " habit with a different ID and logs
    const mergeSyncRes = await app.inject({
      method: 'POST',
      url: '/sync',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        mutations: [
          {
            mutationId: 'mut-dup-hab',
            entity: 'habit',
            action: 'upsert',
            clientUpdatedAt: '2026-12-27T10:00:00.000Z',
            payload: {
              id: 'h-other-device',
              name: '  walking ',
              type: 'walking',
              target: 6000,
              unit: 'steps',
              repeatDays: [0, 1, 2, 3, 4, 5, 6],
              reminderTime: '08:00',
              reminderEnabled: true,
              archived: false,
              createdAt: '2026-12-27T09:00:00.000Z',
              updatedAt: '2026-12-27T10:00:00.000Z',
            },
          },
          {
            mutationId: 'mut-dup-log',
            entity: 'habit_log',
            action: 'upsert',
            clientUpdatedAt: '2026-12-27T10:05:00.000Z',
            payload: {
              id: 'h-other-device_2026-12-27',
              habitId: 'h-other-device',
              localDate: '2026-12-27',
              value: 7500,
              status: 'completed',
              source: 'manual',
              updatedAt: '2026-12-27T10:05:00.000Z',
            },
          },
        ],
      },
    });
    expect(mergeSyncRes.statusCode).toBe(200);
    expect(mergeSyncRes.json().appliedIds).toEqual(['mut-dup-hab', 'mut-dup-log']);
    const activeWalks = mergeSyncRes
      .json()
      .habits.filter((h: { name: string; archived: boolean }) => !h.archived && h.name === 'Walking');
    expect(activeWalks).toHaveLength(1);
    const mergedLog = mergeSyncRes
      .json()
      .logs.find((l: { habitId: string; localDate: string }) => l.habitId === 'h-orig' && l.localDate === '2026-12-27');
    expect(mergedLog.value).toBe(7500);
  });

  it('preserves completed task dueDate on course startDate edit and syncs course deletes', async () => {
    const { app, accessToken } = await setupTestApp();

    const createRes = await app.inject({
      method: 'POST',
      url: '/courses',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        id: 'c-edit-1',
        title: 'Algorithms',
        level: 'beginner',
        startDate: '2026-12-20',
        days: 2,
        minutesPerDay: 30,
        tasks: [
          {
            id: 'ce-t1',
            dayNumber: 1,
            orderIndex: 0,
            title: 'Done Day 1',
            details: '',
            estMinutes: 30,
          },
          {
            id: 'ce-t2',
            dayNumber: 2,
            orderIndex: 0,
            title: 'Pending Day 2',
            details: '',
            estMinutes: 30,
          },
        ],
      },
    });
    expect(createRes.statusCode).toBe(201);
    const doneRes = await app.inject({
      method: 'PATCH',
      url: '/tasks/ce-t1',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { doneAt: '2026-12-20T10:00:00.000Z' },
    });
    expect(doneRes.statusCode).toBe(200);
    const beforeDeleteTime = new Date(Date.now() - 1000).toISOString();

    const patchRes = await app.inject({
      method: 'PATCH',
      url: '/courses/c-edit-1',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        title: 'Algorithms II',
        startDate: '2026-12-25',
      },
    });
    expect(patchRes.statusCode).toBe(200);
    const updatedTasks = patchRes.json().course.tasks as Array<{ id: string; dueDate: string; doneAt: string | null }>;
    expect(updatedTasks.find((t) => t.id === 'ce-t1')?.dueDate).toBe('2026-12-20');
    expect(updatedTasks.find((t) => t.id === 'ce-t1')?.doneAt).toBe('2026-12-20T10:00:00.000Z');
    expect(updatedTasks.find((t) => t.id === 'ce-t2')?.dueDate).toBe('2026-12-26');

    const delSync = await app.inject({
      method: 'POST',
      url: '/sync',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        since: beforeDeleteTime,
        mutations: [
          {
            mutationId: 'mut-course-del-1',
            entity: 'course',
            action: 'delete',
            clientUpdatedAt: new Date().toISOString(),
            payload: { id: 'c-edit-1' },
          },
        ],
      },
    });
    expect(delSync.statusCode).toBe(200);
    expect(delSync.json().appliedIds).toContain('mut-course-del-1');
    expect(delSync.json().deletions.courses).toContain('c-edit-1');

    const listRes = await app.inject({
      method: 'GET',
      url: '/courses',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(listRes.json().courses).toHaveLength(0);
  });

  it('accepts pre-midnight offline habit sync, rejects post-midnight edits, and locks past course completions', async () => {
    const { app, accessToken } = await setupTestApp();

    await app.inject({
      method: 'PATCH',
      url: '/me',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { timezone: 'Asia/Kolkata' },
    });

    await app.inject({
      method: 'POST',
      url: '/habits',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        id: 'h-midnight',
        name: 'Reading',
        type: 'custom',
        target: 20,
        unit: 'minutes',
        repeatDays: [0, 1, 2, 3, 4, 5, 6],
        reminderTime: '20:00',
        reminderEnabled: true,
      },
    });

    const syncRes = await app.inject({
      method: 'POST',
      url: '/sync',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        mutations: [
          {
            mutationId: 'mut-before-midnight',
            entity: 'habit_log',
            action: 'upsert',
            // 2026-12-26 23:50 Asia/Kolkata
            clientUpdatedAt: '2026-12-26T18:20:00.000Z',
            payload: {
              id: 'h-midnight_2026-12-26',
              habitId: 'h-midnight',
              localDate: '2026-12-26',
              value: 10,
              status: 'partial',
              source: 'manual',
              updatedAt: '2026-12-26T18:20:00.000Z',
            },
          },
          {
            mutationId: 'mut-after-midnight',
            entity: 'habit_log',
            action: 'upsert',
            // 2026-12-27 00:10 Asia/Kolkata (past midnight for 2026-12-26)
            clientUpdatedAt: '2026-12-26T18:40:00.000Z',
            payload: {
              id: 'h-midnight_2026-12-26',
              habitId: 'h-midnight',
              localDate: '2026-12-26',
              value: 20,
              status: 'completed',
              source: 'manual',
              updatedAt: '2026-12-26T18:40:00.000Z',
            },
          },
        ],
      },
    });
    expect(syncRes.statusCode).toBe(200);
    expect(syncRes.json().appliedIds).toContain('mut-before-midnight');
    expect(syncRes.json().skippedIds).toContain('mut-after-midnight');
    const savedLog = syncRes
      .json()
      .logs.find((l: { id: string }) => l.id === 'h-midnight_2026-12-26');
    expect(savedLog?.status).toBe('partial');

    // Past course task completion cannot be un-completed
    await app.inject({
      method: 'POST',
      url: '/courses',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        id: 'c-lock-1',
        title: 'Lock Test',
        level: 'beginner',
        startDate: '2026-12-20',
        days: 1,
        minutesPerDay: 20,
        tasks: [
          { id: 't-lock-1', dayNumber: 1, orderIndex: 0, title: 'Old Done', details: '', estMinutes: 20 },
        ],
      },
    });
    await app.inject({
      method: 'PATCH',
      url: '/tasks/t-lock-1',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { doneAt: '2026-12-20T10:00:00.000Z' },
    });
    const unlockRes = await app.inject({
      method: 'PATCH',
      url: '/tasks/t-lock-1',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { doneAt: null },
    });
    expect(unlockRes.statusCode).toBe(403);
  });

  it('ignores legacy dailyStudyBudgetMinutes in profile patches and queued syncs, and omits budget from responses', async () => {
    const { app, accessToken } = await setupTestApp();

    const patchOnlyLegacy = await app.inject({
      method: 'PATCH',
      url: '/me',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { dailyStudyBudgetMinutes: 120 },
    });
    expect(patchOnlyLegacy.statusCode).toBe(200);
    expect(patchOnlyLegacy.json().user).not.toHaveProperty('dailyStudyBudgetMinutes');

    const patchMixed = await app.inject({
      method: 'PATCH',
      url: '/me',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { dailyStudyBudgetMinutes: 90, theme: 'dark' },
    });
    expect(patchMixed.statusCode).toBe(200);
    expect(patchMixed.json().user.theme).toBe('dark');
    expect(patchMixed.json().user).not.toHaveProperty('dailyStudyBudgetMinutes');

    const syncRes = await app.inject({
      method: 'POST',
      url: '/sync',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        mutations: [
          {
            mutationId: 'legacy-budget-sync-1',
            entity: 'profile',
            action: 'patch',
            clientUpdatedAt: new Date().toISOString(),
            payload: { dailyStudyBudgetMinutes: 45, textScale: 'large' },
          },
        ],
      },
    });
    expect(syncRes.statusCode).toBe(200);
    expect(syncRes.json().appliedIds).toContain('legacy-budget-sync-1');

    const meRes = await app.inject({
      method: 'GET',
      url: '/me',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json().user.textScale).toBe('large');
    expect(meRes.json().user).not.toHaveProperty('dailyStudyBudgetMinutes');

    const todayRes = await app.inject({
      method: 'GET',
      url: '/today',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(todayRes.statusCode).toBe(200);
    expect(todayRes.json()).not.toHaveProperty('budget');

    const coursesRes = await app.inject({
      method: 'GET',
      url: '/courses',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(coursesRes.statusCode).toBe(200);
    expect(coursesRes.json()).not.toHaveProperty('budget');
  });
});
