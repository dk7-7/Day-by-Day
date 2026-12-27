import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  googleSub: text('google_sub').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull(),
  timezone: text('timezone').notNull().default('UTC'),
  leetcodeUsername: text('leetcode_username').notNull().default(''),
  dailyStudyBudgetMinutes: integer('daily_study_budget_minutes').notNull().default(60),
  remindersEnabled: boolean('reminders_enabled').notNull().default(true),
  quietHoursEnabled: boolean('quiet_hours_enabled').notNull().default(true),
  quietHoursStart: text('quiet_hours_start').notNull().default('22:00'),
  quietHoursEnd: text('quiet_hours_end').notNull().default('07:00'),
  theme: text('theme').notNull().default('system'),
  textScale: text('text_scale').notNull().default('standard'),
  onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('refresh_tokens_user_idx').on(table.userId)],
);

export const habits = pgTable(
  'habits',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    type: text('type').notNull(),
    target: integer('target').notNull(),
    unit: text('unit').notNull(),
    repeatDays: jsonb('repeat_days').$type<number[]>().notNull(),
    reminderTime: text('reminder_time').notNull().default('08:00'),
    reminderEnabled: boolean('reminder_enabled').notNull().default(true),
    archived: boolean('archived').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('habits_user_idx').on(table.userId)],
);

export const habitLogs = pgTable(
  'habit_logs',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    habitId: text('habit_id')
      .notNull()
      .references(() => habits.id, { onDelete: 'cascade' }),
    localDate: text('local_date').notNull(),
    value: integer('value').notNull().default(0),
    status: text('status').notNull(),
    source: text('source').notNull().default('manual'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('habit_logs_habit_date_uq').on(table.habitId, table.localDate),
    index('habit_logs_user_date_idx').on(table.userId, table.localDate),
  ],
);

export const courses = pgTable(
  'courses',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    days: integer('days').notNull(),
    minutesPerDay: integer('minutes_per_day').notNull(),
    level: text('level').notNull(),
    startDate: text('start_date').notNull(),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('courses_user_idx').on(table.userId)],
);

export const courseTasks = pgTable(
  'course_tasks',
  {
    id: text('id').primaryKey(),
    courseId: text('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    dayNumber: integer('day_number').notNull(),
    weekNumber: integer('week_number').notNull(),
    orderIndex: integer('order_index').notNull(),
    dueDate: text('due_date').notNull(),
    title: text('title').notNull(),
    details: text('details').notNull().default(''),
    estMinutes: integer('est_minutes').notNull(),
    kind: text('kind').notNull().default('learn'),
    doneAt: timestamp('done_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('course_tasks_course_idx').on(table.courseId),
    index('course_tasks_due_idx').on(table.courseId, table.dueDate),
  ],
);

export const syncMutations = pgTable(
  'sync_mutations',
  {
    mutationId: text('mutation_id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    entity: text('entity').notNull(),
    processedAt: timestamp('processed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('sync_mutations_user_idx').on(table.userId)],
);

export const syncDeletions = pgTable(
  'sync_deletions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    entity: text('entity').notNull(),
    recordId: text('record_id').notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('sync_deletions_user_deleted_idx').on(table.userId, table.deletedAt)],
);

export const leetcodeCache = pgTable('leetcode_cache', {
  username: text('username').primaryKey(),
  payload: jsonb('payload').notNull(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
});
