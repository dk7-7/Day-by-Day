import type { FastifyInstance } from 'fastify';
import {
  computeDailyCourseMinutes,
  computeDailyProgress,
  computeHeatMap,
  computeOverallStreaks,
  computeWeeklyBars,
  createHabitSchema,
  dateKeySchema,
  findArchivedHabitByName,
  findDuplicateActiveHabit,
  getCourseTasksDueOnDate,
  getHabitsDueOnDate,
  logsArrayToMap,
  syncRequestSchema,
  toLocalDateKeyInTimezone,
  updateHabitSchema,
} from '@cadence/shared';
import type { CadenceRepository } from '../db/repository.js';

export function registerHabitRoutes(app: FastifyInstance, repo: CadenceRepository) {
  app.get('/habits', async (req, reply) => {
    const userId = req.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
    const habits = await repo.listHabits(userId, true);
    return reply.send({ habits });
  });

  app.post('/habits', async (req, reply) => {
    const userId = req.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
    const parsed = createHabitSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message || 'Invalid habit' });
    }

    const existingHabits = await repo.listHabits(userId, true);
    const duplicate = findDuplicateActiveHabit(existingHabits, parsed.data.name);
    if (duplicate) {
      return reply.status(409).send({ error: 'You already have this habit' });
    }

    const archivedMatch = findArchivedHabitByName(existingHabits, parsed.data.name);
    const now = new Date().toISOString();
    const habit = await repo.upsertHabit(userId, {
      id: archivedMatch?.id || parsed.data.id || crypto.randomUUID(),
      name: parsed.data.name,
      type: parsed.data.type,
      target: parsed.data.target,
      unit: parsed.data.unit,
      repeatDays: Array.from(new Set(parsed.data.repeatDays)).sort((a, b) => a - b),
      reminderTime: parsed.data.reminderTime,
      reminderEnabled: parsed.data.reminderEnabled,
      archived: false,
      createdAt: archivedMatch?.createdAt || now,
      updatedAt: now,
    });
    return reply.status(archivedMatch ? 200 : 201).send({ habit, restored: Boolean(archivedMatch) });
  });

  app.patch('/habits/:id', async (req, reply) => {
    const userId = req.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
    const { id } = req.params as { id: string };
    const existing = await repo.getHabitById(userId, id);
    if (!existing) return reply.status(404).send({ error: 'Habit not found' });

    const parsed = updateHabitSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message || 'Invalid habit update' });
    }

    const nextName = parsed.data.name ?? existing.name;
    const nextArchived = parsed.data.archived ?? existing.archived;
    if (!nextArchived) {
      const allHabits = await repo.listHabits(userId, true);
      const duplicate = findDuplicateActiveHabit(allHabits, nextName, id);
      if (duplicate) {
        return reply.status(409).send({ error: 'You already have this habit' });
      }
    }

    const habit = await repo.upsertHabit(userId, {
      ...existing,
      ...parsed.data,
      repeatDays: parsed.data.repeatDays
        ? Array.from(new Set(parsed.data.repeatDays)).sort((a, b) => a - b)
        : existing.repeatDays,
      updatedAt: new Date().toISOString(),
    });
    return reply.send({ habit });
  });

  app.delete('/habits/:id', async (req, reply) => {
    const userId = req.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
    const { id } = req.params as { id: string };
    const deleted = await repo.deleteHabit(userId, id);
    if (!deleted) return reply.status(404).send({ error: 'Habit not found' });
    return reply.send({ deleted: true });
  });

  app.get('/today', async (req, reply) => {
    const userId = req.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
    const user = await repo.getUserById(userId);
    if (!user) return reply.status(404).send({ error: 'User not found' });

    const queryDate = (req.query as { date?: string }).date;
    let dateKey = toLocalDateKeyInTimezone(user.timezone);
    if (queryDate) {
      const valid = dateKeySchema.safeParse(queryDate);
      if (!valid.success) {
        return reply.status(400).send({ error: 'Invalid date query parameter (expected YYYY-MM-DD)' });
      }
      dateKey = valid.data;
    }

    const [allHabits, logsForDate, allCourses] = await Promise.all([
      repo.listHabits(userId, false),
      repo.listHabitLogsForDate(userId, dateKey),
      repo.listCourses(userId),
    ]);

    const habitsDue = getHabitsDueOnDate(allHabits, dateKey);
    const courseTasksDue = getCourseTasksDueOnDate(allCourses, dateKey);
    const logsMap = logsArrayToMap(logsForDate);
    const progress = computeDailyProgress(habitsDue, courseTasksDue, logsMap, dateKey);
    const courseBudget = computeDailyCourseMinutes(allCourses, dateKey);

    return reply.send({
      date: dateKey,
      habits: habitsDue,
      logs: logsForDate,
      courseTasks: courseTasksDue.map((item) => ({
        courseId: item.course.id,
        courseTitle: item.course.title,
        task: item.task,
      })),
      progress,
      budget: {
        dailyStudyBudgetMinutes: user.dailyStudyBudgetMinutes,
        scheduledCourseMinutes: courseBudget.totalMinutes,
        pendingCourseMinutes: courseBudget.pendingMinutes,
        overBudget: courseBudget.totalMinutes > user.dailyStudyBudgetMinutes,
      },
    });
  });

  app.post('/sync', async (req, reply) => {
    const userId = req.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
    const parsed = syncRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message || 'Invalid sync payload' });
    }
    const result = await repo.applySyncBatch(userId, parsed.data.mutations, parsed.data.since);
    return reply.send(result);
  });

  app.get('/stats', async (req, reply) => {
    const userId = req.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
    const user = await repo.getUserById(userId);
    if (!user) return reply.status(404).send({ error: 'User not found' });

    const todayKey = toLocalDateKeyInTimezone(user.timezone);
    const [habits, logs] = await Promise.all([
      repo.listHabits(userId, false),
      repo.listHabitLogs(userId),
    ]);
    const logsMap = logsArrayToMap(logs);

    return reply.send({
      today: todayKey,
      streaks: computeOverallStreaks(habits, logsMap, todayKey),
      weeklyBars: computeWeeklyBars(habits, logsMap, todayKey),
      heatMap: computeHeatMap(habits, logsMap, todayKey, 10),
    });
  });
}
