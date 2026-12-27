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
import type { CadenceRepository, UpsertGoogleUserInput } from './repository.js';

export class InMemoryRepository implements CadenceRepository {
  private users = new Map<string, UserProfile & { googleSub: string }>();
  private refreshTokens = new Map<
    string,
    { id: string; userId: string; tokenHash: string; expiresAt: Date; revokedAt: Date | null }
  >();
  private habits = new Map<string, Habit>();
  private logs = new Map<string, HabitLog>();
  private courses = new Map<string, Course>();
  private processedMutations = new Set<string>();
  private deletions: Array<{ userId: string; entity: string; recordId: string; deletedAt: string }> = [];
  private leetcodeCache = new Map<string, { payload: LeetCodeCheckResult; fetchedAt: string }>();

  async upsertUserByGoogleSub(input: UpsertGoogleUserInput): Promise<UserProfile> {
    const now = new Date().toISOString();
    for (const user of this.users.values()) {
      if (user.googleSub === input.googleSub) {
        user.email = input.email;
        user.displayName = input.displayName;
        user.updatedAt = now;
        const { googleSub: _sub, ...profile } = user;
        return profile;
      }
    }
    const id = crypto.randomUUID();
    const created: UserProfile & { googleSub: string } = {
      id,
      googleSub: input.googleSub,
      email: input.email,
      displayName: input.displayName,
      timezone: input.timezone || 'UTC',
      leetcodeUsername: '',
      dailyStudyBudgetMinutes: 60,
      remindersEnabled: true,
      quietHoursEnabled: true,
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
      theme: 'system',
      textScale: 'standard',
      onboardingCompleted: false,
      createdAt: now,
      updatedAt: now,
    };
    this.users.set(id, created);
    const { googleSub: _sub, ...profile } = created;
    return profile;
  }

  async getUserById(userId: string): Promise<UserProfile | null> {
    const u = this.users.get(userId);
    if (!u) return null;
    const { googleSub: _sub, ...profile } = u;
    return profile;
  }

  async updateUser(userId: string, patch: Partial<UserProfile>): Promise<UserProfile | null> {
    const u = this.users.get(userId);
    if (!u) return null;
    Object.assign(u, patch, { updatedAt: new Date().toISOString() });
    const { googleSub: _sub, ...profile } = u;
    return profile;
  }

  async deleteUser(userId: string): Promise<boolean> {
    if (!this.users.has(userId)) return false;
    this.users.delete(userId);
    for (const [k, h] of this.habits) if (h.userId === userId) this.habits.delete(k);
    for (const [k, l] of this.logs) if (l.userId === userId) this.logs.delete(k);
    for (const [k, c] of this.courses) if (c.userId === userId) this.courses.delete(k);
    return true;
  }

  async saveRefreshToken(id: string, userId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    this.refreshTokens.set(tokenHash, { id, userId, tokenHash, expiresAt, revokedAt: null });
  }

  async findValidRefreshToken(tokenHash: string): Promise<{ id: string; userId: string } | null> {
    const row = this.refreshTokens.get(tokenHash);
    if (!row || row.revokedAt || row.expiresAt.getTime() < Date.now()) return null;
    return { id: row.id, userId: row.userId };
  }

  async revokeRefreshToken(id: string): Promise<void> {
    for (const row of this.refreshTokens.values()) {
      if (row.id === id) row.revokedAt = new Date();
    }
  }

  async revokeRefreshTokenByHash(userId: string, tokenHash: string): Promise<void> {
    const row = this.refreshTokens.get(tokenHash);
    if (row && row.userId === userId) {
      row.revokedAt = new Date();
    }
  }

  async revokeAllUserRefreshTokens(userId: string): Promise<void> {
    for (const row of this.refreshTokens.values()) {
      if (row.userId === userId) row.revokedAt = new Date();
    }
  }

  async listHabits(userId: string, includeArchived = true): Promise<Habit[]> {
    return Array.from(this.habits.values()).filter(
      (h) => h.userId === userId && (includeArchived || !h.archived),
    );
  }

  async upsertHabit(userId: string, habit: Omit<Habit, 'userId'>): Promise<Habit> {
    const full: Habit = { ...habit, userId };
    this.habits.set(habit.id, full);
    return full;
  }

  async getHabitById(userId: string, habitId: string): Promise<Habit | null> {
    const h = this.habits.get(habitId);
    return h && h.userId === userId ? h : null;
  }

  private recordDeletion(userId: string, entity: string, recordId: string) {
    this.deletions.push({ userId, entity, recordId, deletedAt: new Date().toISOString() });
  }

  async deleteHabit(userId: string, habitId: string): Promise<boolean> {
    const h = this.habits.get(habitId);
    if (!h || h.userId !== userId) return false;
    this.habits.delete(habitId);
    this.recordDeletion(userId, 'habit', habitId);
    return true;
  }

  async listHabitLogs(userId: string, since?: string): Promise<HabitLog[]> {
    return Array.from(this.logs.values()).filter(
      (l) => l.userId === userId && (!since || l.updatedAt >= since),
    );
  }

  async listHabitLogsForDate(userId: string, localDate: string): Promise<HabitLog[]> {
    return Array.from(this.logs.values()).filter(
      (l) => l.userId === userId && l.localDate === localDate,
    );
  }

  async upsertHabitLog(userId: string, log: Omit<HabitLog, 'userId'>): Promise<HabitLog> {
    const full: HabitLog = { ...log, userId };
    this.logs.set(log.id, full);
    return full;
  }

  async deleteHabitLog(userId: string, logId: string): Promise<boolean> {
    const l = this.logs.get(logId);
    if (!l || l.userId !== userId) return false;
    this.logs.delete(logId);
    this.recordDeletion(userId, 'habit_log', logId);
    return true;
  }

  async listCourses(userId: string): Promise<Course[]> {
    return Array.from(this.courses.values()).filter((c) => c.userId === userId);
  }

  async getCourseById(userId: string, courseId: string): Promise<Course | null> {
    const c = this.courses.get(courseId);
    return c && c.userId === userId ? c : null;
  }

  async upsertCourse(userId: string, course: Omit<Course, 'userId'>): Promise<Course> {
    const full: Course = {
      ...course,
      userId,
      tasks: [...course.tasks].sort((a, b) => a.dayNumber - b.dayNumber || a.orderIndex - b.orderIndex),
    };
    this.courses.set(course.id, full);
    return full;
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
    const c = await this.getCourseById(userId, courseId);
    if (!c) return null;
    const prevStart = c.startDate;
    Object.assign(c, patch, { updatedAt: new Date().toISOString() });
    if (patch.startDate && patch.startDate !== prevStart) {
      for (const t of c.tasks) {
        if (t.doneAt) continue;
        t.dueDate = addDays(patch.startDate, t.dayNumber - 1);
        t.updatedAt = c.updatedAt;
      }
    }
    return c;
  }

  async deleteCourse(userId: string, courseId: string): Promise<boolean> {
    const c = this.courses.get(courseId);
    if (!c || c.userId !== userId) return false;
    this.courses.delete(courseId);
    this.recordDeletion(userId, 'course', courseId);
    return true;
  }

  async upsertCourseTask(userId: string, task: CourseTask): Promise<CourseTask | null> {
    const course = await this.getCourseById(userId, task.courseId);
    if (!course) return null;
    const idx = course.tasks.findIndex((t) => t.id === task.id);
    if (idx >= 0) course.tasks[idx] = task;
    else course.tasks.push(task);
    course.tasks.sort((a, b) => a.dayNumber - b.dayNumber || a.orderIndex - b.orderIndex);
    return task;
  }

  async getTaskById(userId: string, taskId: string): Promise<{ course: Course; task: CourseTask } | null> {
    for (const c of this.courses.values()) {
      if (c.userId !== userId) continue;
      const task = c.tasks.find((t) => t.id === taskId);
      if (task) return { course: c, task };
    }
    return null;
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
    Object.assign(found.task, patch, { updatedAt: new Date().toISOString() });
    if (patch.dayNumber !== undefined) {
      found.task.weekNumber = Math.ceil(patch.dayNumber / 7);
      if (!patch.dueDate) {
        found.task.dueDate = addDays(found.course.startDate, patch.dayNumber - 1);
      }
    }
    return found.task;
  }

  async deleteCourseTask(userId: string, taskId: string): Promise<boolean> {
    const found = await this.getTaskById(userId, taskId);
    if (!found) return false;
    found.course.tasks = found.course.tasks.filter((t) => t.id !== taskId);
    this.recordDeletion(userId, 'course_task', taskId);
    return true;
  }

  async rescheduleCourse(userId: string, courseId: string, anchorDate: string) {
    const course = await this.getCourseById(userId, courseId);
    if (!course) return null;
    const updates = rescheduleCourseTasks(course.tasks, anchorDate);
    const map = new Map(updates.map((u) => [u.id, u.dueDate]));
    const now = new Date().toISOString();
    for (const t of course.tasks) {
      const nextDue = map.get(t.id);
      if (nextDue) {
        t.dueDate = nextDue;
        t.updatedAt = now;
      }
    }
    course.updatedAt = now;
    return { updatedCount: updates.length, course };
  }

  async hasProcessedMutation(mutationId: string): Promise<boolean> {
    return this.processedMutations.has(mutationId);
  }

  async recordProcessedMutation(_userId: string, mutationId: string): Promise<void> {
    this.processedMutations.add(mutationId);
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
      this.logs.delete(src.id);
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
      if (this.processedMutations.has(m.mutationId)) {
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
            this.recordDeletion(userId, 'habit', m.payload.id);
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
            this.recordDeletion(userId, 'habit', m.payload.id);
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

      this.processedMutations.add(m.mutationId);
      appliedIds.push(m.mutationId);
    }

    const deletions: SyncDeletions = { habits: [], habitLogs: [], courses: [], courseTasks: [] };
    if (since) {
      for (const d of this.deletions) {
        if (d.userId !== userId || d.deletedAt < since) continue;
        if (d.entity === 'habit') deletions.habits.push(d.recordId);
        else if (d.entity === 'habit_log') deletions.habitLogs.push(d.recordId);
        else if (d.entity === 'course') deletions.courses.push(d.recordId);
        else if (d.entity === 'course_task') deletions.courseTasks.push(d.recordId);
      }
    }

    return {
      appliedIds,
      skippedIds,
      habits: await this.listHabits(userId, true),
      logs: await this.listHabitLogs(userId, since),
      courses: await this.listCourses(userId),
      deletions,
      profile: await this.getUserById(userId),
      serverTime: serverNowIso,
    };
  }

  async getCachedLeetCode(username: string) {
    return this.leetcodeCache.get(username.toLowerCase()) ?? null;
  }

  async setCachedLeetCode(username: string, payload: LeetCodeCheckResult): Promise<void> {
    this.leetcodeCache.set(username.toLowerCase(), {
      payload,
      fetchedAt: new Date().toISOString(),
    });
  }
}
