import { and, desc, eq, gte, inArray } from 'drizzle-orm';
import {
  addDays,
  findArchivedHabitByName,
  findDuplicateActiveHabit,
  isHabitLogMutationAllowed,
  makeLogId,
  toLocalDateKeyInTimezone,
  type Course,
  type CourseLevel,
  type CourseStatus,
  type CourseTask,
  type Habit,
  type HabitLog,
  type LeetCodeCheckResult,
  rescheduleCourseTasks,
  type SyncDeletions,
  type SyncMutation,
  type UserProfile,
} from '@cadence/shared';
import type { CadenceDb } from './index.js';
import {
  courses,
  courseTasks,
  habitLogs,
  habits,
  leetcodeCache,
  refreshTokens,
  syncDeletions,
  syncMutations,
  users,
} from './schema.js';

export interface UpsertGoogleUserInput {
  googleSub: string;
  email: string;
  displayName: string;
  timezone?: string;
}

export interface CadenceRepository {
  upsertUserByGoogleSub(input: UpsertGoogleUserInput): Promise<UserProfile>;
  getUserById(userId: string): Promise<UserProfile | null>;
  updateUser(userId: string, patch: Partial<UserProfile>): Promise<UserProfile | null>;
  deleteUser(userId: string): Promise<boolean>;

  saveRefreshToken(id: string, userId: string, tokenHash: string, expiresAt: Date): Promise<void>;
  findValidRefreshToken(tokenHash: string): Promise<{ id: string; userId: string } | null>;
  revokeRefreshToken(id: string): Promise<void>;
  revokeRefreshTokenByHash(userId: string, tokenHash: string): Promise<void>;
  revokeAllUserRefreshTokens(userId: string): Promise<void>;

  listHabits(userId: string, includeArchived?: boolean): Promise<Habit[]>;
  upsertHabit(userId: string, habit: Omit<Habit, 'userId'>): Promise<Habit>;
  getHabitById(userId: string, habitId: string): Promise<Habit | null>;
  deleteHabit(userId: string, habitId: string): Promise<boolean>;

  listHabitLogs(userId: string, since?: string): Promise<HabitLog[]>;
  listHabitLogsForDate(userId: string, localDate: string): Promise<HabitLog[]>;
  upsertHabitLog(userId: string, log: Omit<HabitLog, 'userId'>): Promise<HabitLog>;
  deleteHabitLog(userId: string, logId: string): Promise<boolean>;

  listCourses(userId: string): Promise<Course[]>;
  getCourseById(userId: string, courseId: string): Promise<Course | null>;
  upsertCourse(userId: string, course: Omit<Course, 'userId'>): Promise<Course>;
  updateCourse(
    userId: string,
    courseId: string,
    patch: {
      title?: string;
      level?: CourseLevel;
      days?: number;
      minutesPerDay?: number;
      startDate?: string;
      status?: CourseStatus;
    },
  ): Promise<Course | null>;
  deleteCourse(userId: string, courseId: string): Promise<boolean>;
  upsertCourseTask(userId: string, task: CourseTask): Promise<CourseTask | null>;
  getTaskById(
    userId: string,
    taskId: string,
  ): Promise<{ course: Course; task: CourseTask } | null>;
  patchTask(
    userId: string,
    taskId: string,
    patch: {
      doneAt?: string | null;
      dueDate?: string;
      title?: string;
      details?: string;
      estMinutes?: number;
      dayNumber?: number;
      orderIndex?: number;
    },
  ): Promise<CourseTask | null>;
  deleteCourseTask(userId: string, taskId: string): Promise<boolean>;
  rescheduleCourse(
    userId: string,
    courseId: string,
    anchorDate: string,
  ): Promise<{ updatedCount: number; course: Course } | null>;

  hasProcessedMutation(mutationId: string): Promise<boolean>;
  recordProcessedMutation(userId: string, mutationId: string, entity: string): Promise<void>;
  applySyncBatch(
    userId: string,
    mutations: SyncMutation[],
    since?: string,
  ): Promise<{
    appliedIds: string[];
    skippedIds: string[];
    habits: Habit[];
    logs: HabitLog[];
    courses: Course[];
    deletions: SyncDeletions;
    profile: UserProfile | null;
    serverTime: string;
  }>;

  getCachedLeetCode(username: string): Promise<{ payload: LeetCodeCheckResult; fetchedAt: string } | null>;
  setCachedLeetCode(username: string, payload: LeetCodeCheckResult): Promise<void>;
}

function mapUser(row: typeof users.$inferSelect): UserProfile {
  return {
    id: row.id,
    email: row.email,
    displayName: row.displayName,
    timezone: row.timezone,
    leetcodeUsername: row.leetcodeUsername,
    dailyStudyBudgetMinutes: row.dailyStudyBudgetMinutes,
    remindersEnabled: row.remindersEnabled,
    quietHoursEnabled: row.quietHoursEnabled,
    quietHoursStart: row.quietHoursStart,
    quietHoursEnd: row.quietHoursEnd,
    theme: row.theme as UserProfile['theme'],
    textScale: row.textScale as UserProfile['textScale'],
    onboardingCompleted: row.onboardingCompleted,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapHabit(row: typeof habits.$inferSelect): Habit {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    type: row.type as Habit['type'],
    target: row.target,
    unit: row.unit,
    repeatDays: row.repeatDays,
    reminderTime: row.reminderTime,
    reminderEnabled: row.reminderEnabled,
    archived: row.archived,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapHabitLog(row: typeof habitLogs.$inferSelect): HabitLog {
  return {
    id: row.id,
    userId: row.userId,
    habitId: row.habitId,
    localDate: row.localDate,
    value: row.value,
    status: row.status as HabitLog['status'],
    source: row.source as HabitLog['source'],
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapCourseTask(row: typeof courseTasks.$inferSelect): CourseTask {
  return {
    id: row.id,
    courseId: row.courseId,
    dayNumber: row.dayNumber,
    weekNumber: row.weekNumber,
    orderIndex: row.orderIndex,
    dueDate: row.dueDate,
    title: row.title,
    details: row.details,
    estMinutes: row.estMinutes,
    kind: row.kind as CourseTask['kind'],
    doneAt: row.doneAt ? row.doneAt.toISOString() : null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export class PostgresRepository implements CadenceRepository {
  constructor(private readonly db: CadenceDb) {}

  async upsertUserByGoogleSub(input: UpsertGoogleUserInput): Promise<UserProfile> {
    const existing = await this.db
      .select()
      .from(users)
      .where(eq(users.googleSub, input.googleSub))
      .limit(1);

    if (existing[0]) {
      const [updated] = await this.db
        .update(users)
        .set({
          email: input.email,
          displayName: input.displayName,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing[0].id))
        .returning();
      return mapUser(updated);
    }

    const id = crypto.randomUUID();
    const [created] = await this.db
      .insert(users)
      .values({
        id,
        googleSub: input.googleSub,
        email: input.email,
        displayName: input.displayName,
        timezone: input.timezone || 'UTC',
      })
      .returning();
    return mapUser(created);
  }

  async getUserById(userId: string): Promise<UserProfile | null> {
    const rows = await this.db.select().from(users).where(eq(users.id, userId)).limit(1);
    return rows[0] ? mapUser(rows[0]) : null;
  }

  async updateUser(userId: string, patch: Partial<UserProfile>): Promise<UserProfile | null> {
    const [updated] = await this.db
      .update(users)
      .set({
        ...(patch.timezone !== undefined ? { timezone: patch.timezone } : {}),
        ...(patch.leetcodeUsername !== undefined ? { leetcodeUsername: patch.leetcodeUsername } : {}),
        ...(patch.dailyStudyBudgetMinutes !== undefined
          ? { dailyStudyBudgetMinutes: patch.dailyStudyBudgetMinutes }
          : {}),
        ...(patch.remindersEnabled !== undefined ? { remindersEnabled: patch.remindersEnabled } : {}),
        ...(patch.quietHoursEnabled !== undefined ? { quietHoursEnabled: patch.quietHoursEnabled } : {}),
        ...(patch.quietHoursStart !== undefined ? { quietHoursStart: patch.quietHoursStart } : {}),
        ...(patch.quietHoursEnd !== undefined ? { quietHoursEnd: patch.quietHoursEnd } : {}),
        ...(patch.theme !== undefined ? { theme: patch.theme } : {}),
        ...(patch.textScale !== undefined ? { textScale: patch.textScale } : {}),
        ...(patch.onboardingCompleted !== undefined
          ? { onboardingCompleted: patch.onboardingCompleted }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();
    return updated ? mapUser(updated) : null;
  }

  async deleteUser(userId: string): Promise<boolean> {
    const res = await this.db.delete(users).where(eq(users.id, userId)).returning({ id: users.id });
    return res.length > 0;
  }

  async saveRefreshToken(id: string, userId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    await this.db.insert(refreshTokens).values({ id, userId, tokenHash, expiresAt });
  }

  async findValidRefreshToken(tokenHash: string): Promise<{ id: string; userId: string } | null> {
    const rows = await this.db
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, tokenHash))
      .limit(1);
    const row = rows[0];
    if (!row || row.revokedAt || row.expiresAt.getTime() < Date.now()) {
      return null;
    }
    return { id: row.id, userId: row.userId };
  }

  async revokeRefreshToken(id: string): Promise<void> {
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(eq(refreshTokens.id, id));
  }

  async revokeRefreshTokenByHash(userId: string, tokenHash: string): Promise<void> {
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.userId, userId), eq(refreshTokens.tokenHash, tokenHash)));
  }

  async revokeAllUserRefreshTokens(userId: string): Promise<void> {
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(eq(refreshTokens.userId, userId));
  }

  async listHabits(userId: string, includeArchived = true): Promise<Habit[]> {
    const rows = includeArchived
      ? await this.db.select().from(habits).where(eq(habits.userId, userId))
      : await this.db
          .select()
          .from(habits)
          .where(and(eq(habits.userId, userId), eq(habits.archived, false)));
    return rows.map(mapHabit);
  }

  async upsertHabit(userId: string, habit: Omit<Habit, 'userId'>): Promise<Habit> {
    const [row] = await this.db
      .insert(habits)
      .values({
        id: habit.id,
        userId,
        name: habit.name,
        type: habit.type,
        target: habit.target,
        unit: habit.unit,
        repeatDays: habit.repeatDays,
        reminderTime: habit.reminderTime,
        reminderEnabled: habit.reminderEnabled,
        archived: habit.archived,
        createdAt: new Date(habit.createdAt),
        updatedAt: new Date(habit.updatedAt),
      })
      .onConflictDoUpdate({
        target: habits.id,
        set: {
          name: habit.name,
          type: habit.type,
          target: habit.target,
          unit: habit.unit,
          repeatDays: habit.repeatDays,
          reminderTime: habit.reminderTime,
          reminderEnabled: habit.reminderEnabled,
          archived: habit.archived,
          updatedAt: new Date(habit.updatedAt),
        },
        where: eq(habits.userId, userId),
      })
      .returning();
    return mapHabit(row);
  }

  async getHabitById(userId: string, habitId: string): Promise<Habit | null> {
    const rows = await this.db
      .select()
      .from(habits)
      .where(and(eq(habits.id, habitId), eq(habits.userId, userId)))
      .limit(1);
    return rows[0] ? mapHabit(rows[0]) : null;
  }

  private async recordDeletion(userId: string, entity: string, recordId: string): Promise<void> {
    await this.db.insert(syncDeletions).values({
      id: crypto.randomUUID(),
      userId,
      entity,
      recordId,
      deletedAt: new Date(),
    });
  }

  async deleteHabit(userId: string, habitId: string): Promise<boolean> {
    const res = await this.db
      .delete(habits)
      .where(and(eq(habits.id, habitId), eq(habits.userId, userId)))
      .returning({ id: habits.id });
    if (res.length > 0) {
      await this.recordDeletion(userId, 'habit', habitId);
      return true;
    }
    return false;
  }

  async listHabitLogs(userId: string, since?: string): Promise<HabitLog[]> {
    const rows = since
      ? await this.db
          .select()
          .from(habitLogs)
          .where(and(eq(habitLogs.userId, userId), gte(habitLogs.updatedAt, new Date(since))))
      : await this.db.select().from(habitLogs).where(eq(habitLogs.userId, userId));
    return rows.map(mapHabitLog);
  }

  async listHabitLogsForDate(userId: string, localDate: string): Promise<HabitLog[]> {
    const rows = await this.db
      .select()
      .from(habitLogs)
      .where(and(eq(habitLogs.userId, userId), eq(habitLogs.localDate, localDate)));
    return rows.map(mapHabitLog);
  }

  async upsertHabitLog(userId: string, log: Omit<HabitLog, 'userId'>): Promise<HabitLog> {
    const [row] = await this.db
      .insert(habitLogs)
      .values({
        id: log.id,
        userId,
        habitId: log.habitId,
        localDate: log.localDate,
        value: log.value,
        status: log.status,
        source: log.source,
        updatedAt: new Date(log.updatedAt),
      })
      .onConflictDoUpdate({
        target: [habitLogs.habitId, habitLogs.localDate],
        set: {
          value: log.value,
          status: log.status,
          source: log.source,
          updatedAt: new Date(log.updatedAt),
        },
        where: eq(habitLogs.userId, userId),
      })
      .returning();
    return mapHabitLog(row);
  }

  async deleteHabitLog(userId: string, logId: string): Promise<boolean> {
    const res = await this.db
      .delete(habitLogs)
      .where(and(eq(habitLogs.id, logId), eq(habitLogs.userId, userId)))
      .returning({ id: habitLogs.id });
    if (res.length > 0) {
      await this.recordDeletion(userId, 'habit_log', logId);
      return true;
    }
    return false;
  }

  async listCourses(userId: string): Promise<Course[]> {
    const courseRows = await this.db
      .select()
      .from(courses)
      .where(eq(courses.userId, userId))
      .orderBy(desc(courses.createdAt));

    if (courseRows.length === 0) return [];
    const courseIds = courseRows.map((c) => c.id);
    const taskRows = await this.db
      .select()
      .from(courseTasks)
      .where(inArray(courseTasks.courseId, courseIds));

    const tasksByCourse = new Map<string, CourseTask[]>();
    for (const row of taskRows) {
      const list = tasksByCourse.get(row.courseId) ?? [];
      list.push(mapCourseTask(row));
      tasksByCourse.set(row.courseId, list);
    }

    return courseRows.map((c) => ({
      id: c.id,
      userId: c.userId,
      title: c.title,
      days: c.days,
      minutesPerDay: c.minutesPerDay,
      level: c.level as Course['level'],
      startDate: c.startDate,
      status: c.status as Course['status'],
      tasks: (tasksByCourse.get(c.id) ?? []).sort(
        (a, b) => a.dayNumber - b.dayNumber || a.orderIndex - b.orderIndex,
      ),
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    }));
  }

  async getCourseById(userId: string, courseId: string): Promise<Course | null> {
    const rows = await this.db
      .select()
      .from(courses)
      .where(and(eq(courses.id, courseId), eq(courses.userId, userId)))
      .limit(1);
    const c = rows[0];
    if (!c) return null;
    const taskRows = await this.db
      .select()
      .from(courseTasks)
      .where(eq(courseTasks.courseId, c.id));
    return {
      id: c.id,
      userId: c.userId,
      title: c.title,
      days: c.days,
      minutesPerDay: c.minutesPerDay,
      level: c.level as Course['level'],
      startDate: c.startDate,
      status: c.status as Course['status'],
      tasks: taskRows
        .map(mapCourseTask)
        .sort((a, b) => a.dayNumber - b.dayNumber || a.orderIndex - b.orderIndex),
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    };
  }

  async upsertCourse(userId: string, course: Omit<Course, 'userId'>): Promise<Course> {
    await this.db.transaction(async (tx) => {
      await tx
        .insert(courses)
        .values({
          id: course.id,
          userId,
          title: course.title,
          days: course.days,
          minutesPerDay: course.minutesPerDay,
          level: course.level,
          startDate: course.startDate,
          status: course.status,
          createdAt: new Date(course.createdAt),
          updatedAt: new Date(course.updatedAt),
        })
        .onConflictDoUpdate({
          target: courses.id,
          set: {
            title: course.title,
            days: course.days,
            minutesPerDay: course.minutesPerDay,
            level: course.level,
            startDate: course.startDate,
            status: course.status,
            updatedAt: new Date(course.updatedAt),
          },
          where: eq(courses.userId, userId),
        });

      await tx.delete(courseTasks).where(eq(courseTasks.courseId, course.id));
      if (course.tasks.length > 0) {
        await tx.insert(courseTasks).values(
          course.tasks.map((t) => ({
            id: t.id,
            courseId: course.id,
            dayNumber: t.dayNumber,
            weekNumber: t.weekNumber,
            orderIndex: t.orderIndex,
            dueDate: t.dueDate,
            title: t.title,
            details: t.details,
            estMinutes: t.estMinutes,
            kind: t.kind,
            doneAt: t.doneAt ? new Date(t.doneAt) : null,
            updatedAt: new Date(t.updatedAt),
          })),
        );
      }
    });

    const saved = await this.getCourseById(userId, course.id);
    if (!saved) throw new Error('Failed to load saved course');
    return saved;
  }

  async updateCourse(
    userId: string,
    courseId: string,
    patch: {
      title?: string;
      level?: CourseLevel;
      days?: number;
      minutesPerDay?: number;
      startDate?: string;
      status?: CourseStatus;
    },
  ): Promise<Course | null> {
    const existing = await this.getCourseById(userId, courseId);
    if (!existing) return null;

    await this.db.transaction(async (tx) => {
      await tx
        .update(courses)
        .set({
          ...(patch.title !== undefined ? { title: patch.title } : {}),
          ...(patch.level !== undefined ? { level: patch.level } : {}),
          ...(patch.days !== undefined ? { days: patch.days } : {}),
          ...(patch.minutesPerDay !== undefined ? { minutesPerDay: patch.minutesPerDay } : {}),
          ...(patch.startDate !== undefined ? { startDate: patch.startDate } : {}),
          ...(patch.status !== undefined ? { status: patch.status } : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(courses.id, courseId), eq(courses.userId, userId)));

      if (patch.startDate && patch.startDate !== existing.startDate) {
        for (const t of existing.tasks) {
          if (t.doneAt) continue;
          await tx
            .update(courseTasks)
            .set({
              dueDate: addDays(patch.startDate, t.dayNumber - 1),
              updatedAt: new Date(),
            })
            .where(eq(courseTasks.id, t.id));
        }
      }
    });

    return this.getCourseById(userId, courseId);
  }

  async deleteCourse(userId: string, courseId: string): Promise<boolean> {
    const res = await this.db
      .delete(courses)
      .where(and(eq(courses.id, courseId), eq(courses.userId, userId)))
      .returning({ id: courses.id });
    if (res.length > 0) {
      await this.recordDeletion(userId, 'course', courseId);
      return true;
    }
    return false;
  }

  async upsertCourseTask(userId: string, task: CourseTask): Promise<CourseTask | null> {
    const course = await this.getCourseById(userId, task.courseId);
    if (!course) return null;
    const [row] = await this.db
      .insert(courseTasks)
      .values({
        id: task.id,
        courseId: task.courseId,
        dayNumber: task.dayNumber,
        weekNumber: task.weekNumber,
        orderIndex: task.orderIndex,
        dueDate: task.dueDate,
        title: task.title,
        details: task.details,
        estMinutes: task.estMinutes,
        kind: task.kind,
        doneAt: task.doneAt ? new Date(task.doneAt) : null,
        updatedAt: new Date(task.updatedAt),
      })
      .onConflictDoUpdate({
        target: courseTasks.id,
        set: {
          dayNumber: task.dayNumber,
          weekNumber: task.weekNumber,
          orderIndex: task.orderIndex,
          dueDate: task.dueDate,
          title: task.title,
          details: task.details,
          estMinutes: task.estMinutes,
          kind: task.kind,
          doneAt: task.doneAt ? new Date(task.doneAt) : null,
          updatedAt: new Date(task.updatedAt),
        },
      })
      .returning();
    return row ? mapCourseTask(row) : null;
  }

  async getTaskById(
    userId: string,
    taskId: string,
  ): Promise<{ course: Course; task: CourseTask } | null> {
    const rows = await this.db
      .select()
      .from(courseTasks)
      .where(eq(courseTasks.id, taskId))
      .limit(1);
    const taskRow = rows[0];
    if (!taskRow) return null;
    const course = await this.getCourseById(userId, taskRow.courseId);
    if (!course) return null;
    return { course, task: mapCourseTask(taskRow) };
  }

  async patchTask(
    userId: string,
    taskId: string,
    patch: {
      doneAt?: string | null;
      dueDate?: string;
      title?: string;
      details?: string;
      estMinutes?: number;
      dayNumber?: number;
      orderIndex?: number;
    },
  ): Promise<CourseTask | null> {
    const found = await this.getTaskById(userId, taskId);
    if (!found) return null;

    const nextDay = patch.dayNumber ?? found.task.dayNumber;
    const nextWeek = patch.dayNumber !== undefined ? Math.ceil(nextDay / 7) : undefined;
    const nextDue =
      patch.dueDate !== undefined
        ? patch.dueDate
        : patch.dayNumber !== undefined
          ? addDays(found.course.startDate, nextDay - 1)
          : undefined;

    const [updated] = await this.db
      .update(courseTasks)
      .set({
        ...(patch.doneAt !== undefined
          ? { doneAt: patch.doneAt ? new Date(patch.doneAt) : null }
          : {}),
        ...(nextDue !== undefined ? { dueDate: nextDue } : {}),
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.details !== undefined ? { details: patch.details } : {}),
        ...(patch.estMinutes !== undefined ? { estMinutes: patch.estMinutes } : {}),
        ...(patch.dayNumber !== undefined ? { dayNumber: nextDay, weekNumber: nextWeek } : {}),
        ...(patch.orderIndex !== undefined ? { orderIndex: patch.orderIndex } : {}),
        updatedAt: new Date(),
      })
      .where(eq(courseTasks.id, taskId))
      .returning();
    return updated ? mapCourseTask(updated) : null;
  }

  async deleteCourseTask(userId: string, taskId: string): Promise<boolean> {
    const found = await this.getTaskById(userId, taskId);
    if (!found) return false;
    const res = await this.db
      .delete(courseTasks)
      .where(eq(courseTasks.id, taskId))
      .returning({ id: courseTasks.id });
    if (res.length > 0) {
      await this.recordDeletion(userId, 'course_task', taskId);
      return true;
    }
    return false;
  }

  async rescheduleCourse(
    userId: string,
    courseId: string,
    anchorDate: string,
  ): Promise<{ updatedCount: number; course: Course } | null> {
    const course = await this.getCourseById(userId, courseId);
    if (!course) return null;
    const updates = rescheduleCourseTasks(course.tasks, anchorDate);
    if (updates.length === 0) return { updatedCount: 0, course };

    await this.db.transaction(async (tx) => {
      for (const u of updates) {
        await tx
          .update(courseTasks)
          .set({ dueDate: u.dueDate, updatedAt: new Date() })
          .where(eq(courseTasks.id, u.id));
      }
      await tx.update(courses).set({ updatedAt: new Date() }).where(eq(courses.id, courseId));
    });

    const refreshed = await this.getCourseById(userId, courseId);
    return refreshed ? { updatedCount: updates.length, course: refreshed } : null;
  }

  async hasProcessedMutation(mutationId: string): Promise<boolean> {
    const rows = await this.db
      .select({ mutationId: syncMutations.mutationId })
      .from(syncMutations)
      .where(eq(syncMutations.mutationId, mutationId))
      .limit(1);
    return rows.length > 0;
  }

  async recordProcessedMutation(userId: string, mutationId: string, entity: string): Promise<void> {
    await this.db
      .insert(syncMutations)
      .values({ mutationId, userId, entity })
      .onConflictDoNothing();
  }

  private async listDeletionsSince(userId: string, since?: string): Promise<SyncDeletions> {
    const empty: SyncDeletions = { habits: [], habitLogs: [], courses: [], courseTasks: [] };
    if (!since) return empty;
    const rows = await this.db
      .select()
      .from(syncDeletions)
      .where(and(eq(syncDeletions.userId, userId), gte(syncDeletions.deletedAt, new Date(since))));
    for (const r of rows) {
      if (r.entity === 'habit') empty.habits.push(r.recordId);
      else if (r.entity === 'habit_log') empty.habitLogs.push(r.recordId);
      else if (r.entity === 'course') empty.courses.push(r.recordId);
      else if (r.entity === 'course_task') empty.courseTasks.push(r.recordId);
    }
    return empty;
  }

  private async mergeHabitLogsInto(
    userId: string,
    sourceHabitId: string,
    targetHabitId: string,
  ): Promise<void> {
    if (sourceHabitId === targetHabitId) return;
    const allLogs = await this.listHabitLogs(userId);
    const sourceLogs = allLogs.filter((l) => l.habitId === sourceHabitId);
    const targetByDate = new Map(
      allLogs.filter((l) => l.habitId === targetHabitId).map((l) => [l.localDate, l]),
    );

    for (const src of sourceLogs) {
      const existing = targetByDate.get(src.localDate);
      if (!existing || src.updatedAt > existing.updatedAt) {
        await this.upsertHabitLog(userId, {
          id: makeLogId(targetHabitId, src.localDate),
          habitId: targetHabitId,
          localDate: src.localDate,
          value: src.value,
          status: src.status,
          source: src.source,
          updatedAt: src.updatedAt,
        });
      }
      await this.db.delete(habitLogs).where(eq(habitLogs.id, src.id));
    }
  }

  async applySyncBatch(userId: string, mutations: SyncMutation[], since?: string) {
    const appliedIds: string[] = [];
    const skippedIds: string[] = [];
    const serverNowIso = new Date().toISOString();
    const user = await this.getUserById(userId);
    const tz = user?.timezone || 'UTC';
    const todayKey = toLocalDateKeyInTimezone(tz);
    const clampTs = (ts: string) => (ts > serverNowIso ? serverNowIso : ts);
    const mergedHabitIds = new Map<string, string>();

    for (const m of mutations) {
      if (await this.hasProcessedMutation(m.mutationId)) {
        skippedIds.push(m.mutationId);
        continue;
      }
      const effectiveClientTs = clampTs(m.clientUpdatedAt);
      const canOverwrite = (existingUpdatedAt: string) =>
        m.baseUpdatedAt
          ? m.baseUpdatedAt >= existingUpdatedAt
          : effectiveClientTs >= existingUpdatedAt;

      if (m.entity === 'habit' && m.action === 'upsert') {
        const allHabits = await this.listHabits(userId, true);
        const existingById = allHabits.find((h) => h.id === m.payload.id);
        const dupActive = !m.payload.archived
          ? findDuplicateActiveHabit(allHabits, m.payload.name, m.payload.id)
          : undefined;
        const archivedMatch = !m.payload.archived && !dupActive
          ? findArchivedHabitByName(allHabits, m.payload.name)
          : undefined;

        if (dupActive) {
          await this.mergeHabitLogsInto(userId, m.payload.id, dupActive.id);
          mergedHabitIds.set(m.payload.id, dupActive.id);
          if (existingById) {
            await this.deleteHabit(userId, existingById.id);
          } else {
            await this.recordDeletion(userId, 'habit', m.payload.id);
          }
        } else if (archivedMatch && archivedMatch.id !== m.payload.id) {
          await this.mergeHabitLogsInto(userId, m.payload.id, archivedMatch.id);
          mergedHabitIds.set(m.payload.id, archivedMatch.id);
          await this.upsertHabit(userId, {
            ...m.payload,
            id: archivedMatch.id,
            archived: false,
            createdAt: archivedMatch.createdAt,
            updatedAt: serverNowIso,
          });
          if (existingById) {
            await this.deleteHabit(userId, existingById.id);
          } else {
            await this.recordDeletion(userId, 'habit', m.payload.id);
          }
        } else if (!existingById || canOverwrite(existingById.updatedAt)) {
          await this.upsertHabit(userId, { ...m.payload, updatedAt: serverNowIso });
        }
      } else if (m.entity === 'habit_log') {
        if (
          !isHabitLogMutationAllowed(
            m.payload.localDate,
            m.clientUpdatedAt,
            tz,
            m.action === 'upsert' ? m.payload.status : undefined,
          )
        ) {
          skippedIds.push(m.mutationId);
          continue;
        }
        const targetHabitId = mergedHabitIds.get(m.payload.habitId) ?? m.payload.habitId;
        const targetLogId = makeLogId(targetHabitId, m.payload.localDate);
        if (m.action === 'delete') {
          await this.deleteHabitLog(userId, targetLogId);
        } else if (m.action === 'upsert') {
          const logsForDate = await this.listHabitLogsForDate(userId, m.payload.localDate);
          const existingLog = logsForDate.find((l) => l.habitId === targetHabitId);
          if (!existingLog || canOverwrite(existingLog.updatedAt)) {
            await this.upsertHabitLog(userId, {
              id: targetLogId,
              habitId: targetHabitId,
              localDate: m.payload.localDate,
              value: m.payload.value,
              status: m.payload.status,
              source: m.payload.source,
              updatedAt: serverNowIso,
            });
          }
        }
      } else if (m.entity === 'course') {
        if (m.action === 'upsert') {
          const existing = await this.getCourseById(userId, m.payload.id);
          if (!existing || canOverwrite(existing.updatedAt)) {
            await this.upsertCourse(userId, {
              ...m.payload,
              updatedAt: serverNowIso,
              tasks: m.payload.tasks.map((t) => ({ ...t, updatedAt: serverNowIso })),
            });
          }
        } else if (m.action === 'patch') {
          const existing = await this.getCourseById(userId, m.payload.id);
          if (existing && canOverwrite(existing.updatedAt)) {
            await this.updateCourse(userId, m.payload.id, m.payload);
          }
        } else if (m.action === 'delete') {
          await this.deleteCourse(userId, m.payload.id);
        }
      } else if (m.entity === 'course_task') {
        if (m.action === 'upsert') {
          await this.upsertCourseTask(userId, { ...m.payload, updatedAt: serverNowIso });
        } else if (m.action === 'patch') {
          const existing = await this.getTaskById(userId, m.payload.id);
          const pastDoneLocked =
            existing?.task.doneAt &&
            toLocalDateKeyInTimezone(tz, new Date(existing.task.doneAt)) < todayKey &&
            m.payload.doneAt !== undefined &&
            m.payload.doneAt !== existing.task.doneAt;
          if (pastDoneLocked) {
            skippedIds.push(m.mutationId);
            continue;
          }
          if (existing && canOverwrite(existing.task.updatedAt)) {
            await this.patchTask(userId, m.payload.id, m.payload);
          }
        } else if (m.action === 'delete') {
          await this.deleteCourseTask(userId, m.payload.id);
        }
      } else if (m.entity === 'profile' && m.action === 'patch') {
        await this.updateUser(userId, m.payload);
      }

      await this.recordProcessedMutation(userId, m.mutationId, m.entity);
      appliedIds.push(m.mutationId);
    }

    const [allHabits, logs, allCourses, deletions, profile] = await Promise.all([
      this.listHabits(userId, true),
      this.listHabitLogs(userId, since),
      this.listCourses(userId),
      this.listDeletionsSince(userId, since),
      this.getUserById(userId),
    ]);

    return {
      appliedIds,
      skippedIds,
      habits: allHabits,
      logs,
      courses: allCourses,
      deletions,
      profile,
      serverTime: serverNowIso,
    };
  }

  async getCachedLeetCode(username: string) {
    const rows = await this.db
      .select()
      .from(leetcodeCache)
      .where(eq(leetcodeCache.username, username.toLowerCase()))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      payload: row.payload as LeetCodeCheckResult,
      fetchedAt: row.fetchedAt.toISOString(),
    };
  }

  async setCachedLeetCode(username: string, payload: LeetCodeCheckResult): Promise<void> {
    await this.db
      .insert(leetcodeCache)
      .values({
        username: username.toLowerCase(),
        payload,
        fetchedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: leetcodeCache.username,
        set: { payload, fetchedAt: new Date() },
      });
  }
}
