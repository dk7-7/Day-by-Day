import type { FastifyInstance } from 'fastify';
import {
  addDays,
  computeDailyCourseMinutes,
  createCourseSchema,
  createCourseTaskSchema,
  patchTaskSchema,
  rescheduleCourseSchema,
  toLocalDateKeyInTimezone,
  updateCourseSchema,
} from '@cadence/shared';
import type { CadenceRepository } from '../db/repository.js';

export function registerCourseRoutes(app: FastifyInstance, repo: CadenceRepository) {
  app.get('/courses', async (req, reply) => {
    const userId = req.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
    const user = await repo.getUserById(userId);
    const courses = await repo.listCourses(userId);
    const todayKey = toLocalDateKeyInTimezone(user?.timezone || 'UTC');
    const budgetUsage = computeDailyCourseMinutes(courses, todayKey);
    return reply.send({
      courses,
      budget: {
        dailyStudyBudgetMinutes: user?.dailyStudyBudgetMinutes ?? 60,
        scheduledTodayMinutes: budgetUsage.totalMinutes,
      },
    });
  });

  app.post('/courses', async (req, reply) => {
    const userId = req.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
    const parsed = createCourseSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message || 'Invalid course input' });
    }

    const now = new Date().toISOString();
    const courseId = parsed.data.id || crypto.randomUUID();
    const tasks = parsed.data.tasks.map((t, idx) => ({
      id: t.id || crypto.randomUUID(),
      courseId,
      dayNumber: t.dayNumber,
      weekNumber: Math.ceil(t.dayNumber / 7),
      orderIndex: t.orderIndex ?? idx,
      dueDate: addDays(parsed.data.startDate, t.dayNumber - 1),
      title: t.title,
      details: t.details ?? '',
      estMinutes: t.estMinutes,
      kind: t.kind ?? 'learn',
      doneAt: null,
      updatedAt: now,
    }));

    const course = await repo.upsertCourse(userId, {
      id: courseId,
      title: parsed.data.title,
      days: parsed.data.days,
      minutesPerDay: parsed.data.minutesPerDay,
      level: parsed.data.level,
      startDate: parsed.data.startDate,
      status: 'active',
      tasks,
      createdAt: now,
      updatedAt: now,
    });

    return reply.status(201).send({ course });
  });

  app.get('/courses/:id', async (req, reply) => {
    const userId = req.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
    const { id } = req.params as { id: string };
    const course = await repo.getCourseById(userId, id);
    if (!course) return reply.status(404).send({ error: 'Course not found' });
    return reply.send({ course });
  });

  app.patch('/courses/:id', async (req, reply) => {
    const userId = req.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
    const { id } = req.params as { id: string };
    const parsed = updateCourseSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message || 'Invalid course update' });
    }
    const course = await repo.updateCourse(userId, id, parsed.data);
    if (!course) return reply.status(404).send({ error: 'Course not found' });
    return reply.send({ course });
  });

  app.delete('/courses/:id', async (req, reply) => {
    const userId = req.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
    const { id } = req.params as { id: string };
    const deleted = await repo.deleteCourse(userId, id);
    if (!deleted) return reply.status(404).send({ error: 'Course not found' });
    return reply.send({ deleted: true });
  });

  app.post('/courses/:id/tasks', async (req, reply) => {
    const userId = req.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
    const { id } = req.params as { id: string };
    const course = await repo.getCourseById(userId, id);
    if (!course) return reply.status(404).send({ error: 'Course not found' });

    const parsed = createCourseTaskSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message || 'Invalid task input' });
    }

    const now = new Date().toISOString();
    const task = await repo.upsertCourseTask(userId, {
      id: parsed.data.id || crypto.randomUUID(),
      courseId: id,
      dayNumber: parsed.data.dayNumber,
      weekNumber: Math.ceil(parsed.data.dayNumber / 7),
      orderIndex: parsed.data.orderIndex ?? course.tasks.length,
      dueDate: addDays(course.startDate, parsed.data.dayNumber - 1),
      title: parsed.data.title,
      details: parsed.data.details ?? '',
      estMinutes: parsed.data.estMinutes,
      kind: parsed.data.kind ?? 'learn',
      doneAt: null,
      updatedAt: now,
    });
    if (!task) return reply.status(404).send({ error: 'Course not found' });
    return reply.status(201).send({ task });
  });

  app.patch('/tasks/:id', async (req, reply) => {
    const userId = req.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
    const { id } = req.params as { id: string };
    const parsed = patchTaskSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message || 'Invalid task patch' });
    }
    const [user, existing] = await Promise.all([
      repo.getUserById(userId),
      repo.getTaskById(userId, id),
    ]);
    if (!existing) return reply.status(404).send({ error: 'Task not found' });
    if (existing.task.doneAt && parsed.data.doneAt !== undefined && parsed.data.doneAt !== existing.task.doneAt) {
      const tz = user?.timezone || 'UTC';
      const todayKey = toLocalDateKeyInTimezone(tz);
      if (toLocalDateKeyInTimezone(tz, new Date(existing.task.doneAt)) < todayKey) {
        return reply.status(403).send({ error: 'Past completions cannot be changed' });
      }
    }
    const task = await repo.patchTask(userId, id, parsed.data);
    if (!task) return reply.status(404).send({ error: 'Task not found' });
    return reply.send({ task });
  });

  app.delete('/tasks/:id', async (req, reply) => {
    const userId = req.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
    const { id } = req.params as { id: string };
    const deleted = await repo.deleteCourseTask(userId, id);
    if (!deleted) return reply.status(404).send({ error: 'Task not found' });
    return reply.send({ deleted: true });
  });

  app.post('/courses/:id/reschedule', async (req, reply) => {
    const userId = req.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
    const { id } = req.params as { id: string };
    const parsed = rescheduleCourseSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid anchorDate' });
    }
    const user = await repo.getUserById(userId);
    const anchorDate = parsed.data.anchorDate || toLocalDateKeyInTimezone(user?.timezone || 'UTC');
    const result = await repo.rescheduleCourse(userId, id, anchorDate);
    if (!result) return reply.status(404).send({ error: 'Course not found' });
    return reply.send(result);
  });
}
