import { z } from 'zod';
import { LIMITS } from './types.js';

export const dateKeySchema = z.string().regex(LIMITS.DATE_PATTERN, 'Expected YYYY-MM-DD date');
export const timeHHMMSchema = z.string().regex(LIMITS.TIME_PATTERN, 'Expected HH:MM 24-hour time');
export const habitTypeSchema = z.enum(['walking', 'workout', 'aptitude', 'leetcode', 'custom']);
export const logStatusSchema = z.enum(['completed', 'skipped', 'partial', 'missed']);
export const logSourceSchema = z.enum(['manual', 'pedometer', 'health_connect', 'timer', 'leetcode', 'accelerometer']);
export const courseLevelSchema = z.enum(['beginner', 'intermediate', 'advanced']);
export const courseStatusSchema = z.enum(['active', 'completed', 'archived']);
export const taskKindSchema = z.enum(['learn', 'practice', 'review']);
export const themeSchema = z.enum(['light', 'dark', 'system']);
export const textScaleSchema = z.enum(['standard', 'large', 'xlarge']);

export const googleAuthSchema = z.object({
  idToken: z.string().min(10),
  timezone: z.string().min(1).max(64).optional(),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(10),
});

export const createHabitSchema = z.object({
  id: z.string().min(1).max(80).optional(),
  name: z.string().trim().min(1).max(LIMITS.HABIT_NAME_MAX),
  type: habitTypeSchema,
  target: z.number().int().min(LIMITS.MIN_TARGET).max(LIMITS.MAX_TARGET),
  unit: z.string().trim().min(1).max(LIMITS.UNIT_MAX),
  repeatDays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  reminderTime: timeHHMMSchema.default('08:00'),
  reminderEnabled: z.boolean().default(true),
});

export const updateHabitSchema = createHabitSchema.partial().extend({
  archived: z.boolean().optional(),
});

export const updateProfileSchema = z.object({
  timezone: z.string().min(1).max(64).optional(),
  leetcodeUsername: z.string().trim().max(LIMITS.USERNAME_MAX).optional(),
  dailyStudyBudgetMinutes: z.number().int().min(LIMITS.MIN_DAILY_BUDGET).max(LIMITS.MAX_DAILY_BUDGET).optional(),
  remindersEnabled: z.boolean().optional(),
  quietHoursEnabled: z.boolean().optional(),
  quietHoursStart: timeHHMMSchema.optional(),
  quietHoursEnd: timeHHMMSchema.optional(),
  theme: themeSchema.optional(),
  textScale: textScaleSchema.optional(),
  onboardingCompleted: z.boolean().optional(),
});

export const createCourseTaskSchema = z.object({
  id: z.string().min(1).max(80).optional(),
  dayNumber: z.number().int().min(LIMITS.MIN_COURSE_DAYS).max(LIMITS.MAX_COURSE_DAYS),
  orderIndex: z.number().int().min(0).max(500).default(0),
  title: z.string().trim().min(1).max(LIMITS.TASK_TITLE_MAX),
  details: z.string().trim().max(LIMITS.TASK_DETAILS_MAX).default(''),
  estMinutes: z.number().int().min(1).max(LIMITS.MAX_MINUTES_PER_DAY),
  kind: taskKindSchema.default('learn'),
});

export const createCourseSchema = z.object({
  id: z.string().min(1).max(80).optional(),
  title: z.string().trim().min(1).max(LIMITS.COURSE_TITLE_MAX),
  level: courseLevelSchema.default('intermediate'),
  days: z.number().int().min(LIMITS.MIN_COURSE_DAYS).max(LIMITS.MAX_COURSE_DAYS),
  minutesPerDay: z.number().int().min(LIMITS.MIN_MINUTES_PER_DAY).max(LIMITS.MAX_MINUTES_PER_DAY),
  startDate: dateKeySchema,
  tasks: z.array(createCourseTaskSchema).min(1, 'Add at least one to-do'),
});

export const updateCourseSchema = z.object({
  title: z.string().trim().min(1).max(LIMITS.COURSE_TITLE_MAX).optional(),
  level: courseLevelSchema.optional(),
  days: z.number().int().min(LIMITS.MIN_COURSE_DAYS).max(LIMITS.MAX_COURSE_DAYS).optional(),
  minutesPerDay: z.number().int().min(LIMITS.MIN_MINUTES_PER_DAY).max(LIMITS.MAX_MINUTES_PER_DAY).optional(),
  startDate: dateKeySchema.optional(),
  status: courseStatusSchema.optional(),
});

export const patchTaskSchema = z.object({
  doneAt: z.string().nullable().optional(),
  dueDate: dateKeySchema.optional(),
  title: z.string().trim().min(1).max(LIMITS.TASK_TITLE_MAX).optional(),
  details: z.string().trim().max(LIMITS.TASK_DETAILS_MAX).optional(),
  estMinutes: z.number().int().min(1).max(LIMITS.MAX_MINUTES_PER_DAY).optional(),
  dayNumber: z.number().int().min(LIMITS.MIN_COURSE_DAYS).max(LIMITS.MAX_COURSE_DAYS).optional(),
  orderIndex: z.number().int().min(0).max(500).optional(),
});

export const rescheduleCourseSchema = z.object({
  anchorDate: dateKeySchema.optional(),
});

const syncCourseTaskPayloadSchema = z.object({
  id: z.string().min(1).max(80),
  courseId: z.string().min(1).max(80),
  dayNumber: z.number().int().min(LIMITS.MIN_COURSE_DAYS).max(LIMITS.MAX_COURSE_DAYS),
  weekNumber: z.number().int().min(1).max(20),
  orderIndex: z.number().int().min(0).max(500),
  dueDate: dateKeySchema,
  title: z.string().trim().min(1).max(LIMITS.TASK_TITLE_MAX),
  details: z.string().trim().max(LIMITS.TASK_DETAILS_MAX),
  estMinutes: z.number().int().min(1).max(LIMITS.MAX_MINUTES_PER_DAY),
  kind: taskKindSchema,
  doneAt: z.string().nullable(),
  updatedAt: z.string(),
});

export const syncMutationSchema = z.union([
  z.object({
    mutationId: z.string().min(1).max(100),
    entity: z.literal('habit'),
    action: z.literal('upsert'),
    clientUpdatedAt: z.string().min(1),
    baseUpdatedAt: z.string().optional(),
    payload: z.object({
      id: z.string().min(1).max(80),
      name: z.string().trim().min(1).max(LIMITS.HABIT_NAME_MAX),
      type: habitTypeSchema,
      target: z.number().int().min(LIMITS.MIN_TARGET).max(LIMITS.MAX_TARGET),
      unit: z.string().trim().min(1).max(LIMITS.UNIT_MAX),
      repeatDays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
      reminderTime: timeHHMMSchema,
      reminderEnabled: z.boolean(),
      archived: z.boolean().default(false),
      createdAt: z.string(),
      updatedAt: z.string(),
    }),
  }),
  z.object({
    mutationId: z.string().min(1).max(100),
    entity: z.literal('habit_log'),
    action: z.literal('upsert'),
    clientUpdatedAt: z.string().min(1),
    baseUpdatedAt: z.string().optional(),
    payload: z.object({
      id: z.string().min(1).max(120),
      habitId: z.string().min(1).max(80),
      localDate: dateKeySchema,
      value: z.number().int().min(0).max(LIMITS.MAX_TARGET * 10),
      status: logStatusSchema,
      source: logSourceSchema,
      updatedAt: z.string(),
    }),
  }),
  z.object({
    mutationId: z.string().min(1).max(100),
    entity: z.literal('habit_log'),
    action: z.literal('delete'),
    clientUpdatedAt: z.string().min(1),
    baseUpdatedAt: z.string().optional(),
    payload: z.object({
      id: z.string().min(1).max(120),
      habitId: z.string().min(1).max(80),
      localDate: dateKeySchema,
    }),
  }),
  z.object({
    mutationId: z.string().min(1).max(100),
    entity: z.literal('course'),
    action: z.literal('upsert'),
    clientUpdatedAt: z.string().min(1),
    baseUpdatedAt: z.string().optional(),
    payload: z.object({
      id: z.string().min(1).max(80),
      title: z.string().trim().min(1).max(LIMITS.COURSE_TITLE_MAX),
      days: z.number().int().min(LIMITS.MIN_COURSE_DAYS).max(LIMITS.MAX_COURSE_DAYS),
      minutesPerDay: z.number().int().min(LIMITS.MIN_MINUTES_PER_DAY).max(LIMITS.MAX_MINUTES_PER_DAY),
      level: courseLevelSchema,
      startDate: dateKeySchema,
      status: courseStatusSchema,
      tasks: z.array(syncCourseTaskPayloadSchema).min(1),
      createdAt: z.string(),
      updatedAt: z.string(),
    }),
  }),
  z.object({
    mutationId: z.string().min(1).max(100),
    entity: z.literal('course'),
    action: z.literal('patch'),
    clientUpdatedAt: z.string().min(1),
    baseUpdatedAt: z.string().optional(),
    payload: updateCourseSchema.extend({ id: z.string().min(1).max(80) }),
  }),
  z.object({
    mutationId: z.string().min(1).max(100),
    entity: z.literal('course'),
    action: z.literal('delete'),
    clientUpdatedAt: z.string().min(1),
    baseUpdatedAt: z.string().optional(),
    payload: z.object({ id: z.string().min(1).max(80) }),
  }),
  z.object({
    mutationId: z.string().min(1).max(100),
    entity: z.literal('course_task'),
    action: z.literal('upsert'),
    clientUpdatedAt: z.string().min(1),
    baseUpdatedAt: z.string().optional(),
    payload: syncCourseTaskPayloadSchema,
  }),
  z.object({
    mutationId: z.string().min(1).max(100),
    entity: z.literal('course_task'),
    action: z.literal('patch'),
    clientUpdatedAt: z.string().min(1),
    baseUpdatedAt: z.string().optional(),
    payload: patchTaskSchema.extend({ id: z.string().min(1).max(80) }),
  }),
  z.object({
    mutationId: z.string().min(1).max(100),
    entity: z.literal('course_task'),
    action: z.literal('delete'),
    clientUpdatedAt: z.string().min(1),
    baseUpdatedAt: z.string().optional(),
    payload: z.object({
      id: z.string().min(1).max(80),
      courseId: z.string().min(1).max(80),
    }),
  }),
  z.object({
    mutationId: z.string().min(1).max(100),
    entity: z.literal('profile'),
    action: z.literal('patch'),
    clientUpdatedAt: z.string().min(1),
    baseUpdatedAt: z.string().optional(),
    payload: updateProfileSchema,
  }),
]);

export const syncRequestSchema = z.object({
  since: z.string().optional(),
  mutations: z.array(syncMutationSchema).max(200),
});
