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
  it('handles Google auth, refresh rotation, and /me', async () => {
    const { app, accessToken, refreshToken } = await setupTestApp();

    const meRes = await app.inject({
      method: 'GET',
      url: '/me',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json().user.timezone).toBe('Asia/Kolkata');

    const refreshRes = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken },
    });
    expect(refreshRes.statusCode).toBe(200);
    expect(refreshRes.json().accessToken).toBeTruthy();

    const replayRes = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken },
    });
    expect(replayRes.statusCode).toBe(401);
  });

  it('creates habits, applies idempotent offline sync, and computes /today & /stats', async () => {
    const { app, accessToken } = await setupTestApp();

    const createHabitRes = await app.inject({
      method: 'POST',
      url: '/habits',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        id: 'h-walk',
        name: 'Walking',
        type: 'walking',
        target: 6000,
        unit: 'steps',
        repeatDays: [0, 1, 2, 3, 4, 5, 6],
        reminderTime: '08:00',
        reminderEnabled: true,
      },
    });
    expect(createHabitRes.statusCode).toBe(201);

    const syncPayload = {
      mutations: [
        {
          mutationId: 'mut-1',
          entity: 'habit_log',
          action: 'upsert',
          clientUpdatedAt: '2026-12-27T09:00:00.000Z',
          payload: {
            id: 'h-walk_2026-12-27',
            habitId: 'h-walk',
            localDate: '2026-12-27',
            value: 6200,
            status: 'completed',
            source: 'health_connect',
            updatedAt: '2026-12-27T09:00:00.000Z',
          },
        },
      ],
    };

    const sync1 = await app.inject({
      method: 'POST',
      url: '/sync',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: syncPayload,
    });
    expect(sync1.statusCode).toBe(200);
    expect(sync1.json().appliedIds).toEqual(['mut-1']);

    const sync2 = await app.inject({
      method: 'POST',
      url: '/sync',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: syncPayload,
    });
    expect(sync2.statusCode).toBe(200);
    expect(sync2.json().skippedIds).toEqual(['mut-1']);

    const todayRes = await app.inject({
      method: 'GET',
      url: '/today?date=2026-12-27',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(todayRes.statusCode).toBe(200);
    expect(todayRes.json().progress.completed).toBe(1);
    expect(todayRes.json().progress.percent).toBe(100);

    const statsRes = await app.inject({
      method: 'GET',
      url: '/stats',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(statsRes.statusCode).toBe(200);
    expect(statsRes.json().weeklyBars).toHaveLength(7);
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
});
