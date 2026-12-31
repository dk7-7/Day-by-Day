import * as SQLite from 'expo-sqlite';
import {
  isHabitLogMutationAllowed,
  migrateHabitLogStatus,
  toLocalDateKeyInTimezone,
  type Course,
  type CourseDraft,
  type CourseTask,
  type Habit,
  type HabitLog,
  type SyncMutation,
  type UserProfile,
} from '@cadence/shared';

async function getProfileTimezone(db: SQLite.SQLiteDatabase): Promise<string> {
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM kv_store WHERE key = ?',
    'profile',
  );
  if (!row) return 'UTC';
  try {
    const profile = JSON.parse(row.value) as UserProfile;
    return profile.timezone || 'UTC';
  } catch {
    return 'UTC';
  }
}

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('cadence.db');
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS kv_store (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS habits (
          id TEXT PRIMARY KEY NOT NULL,
          json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS habit_logs (
          id TEXT PRIMARY KEY NOT NULL,
          json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS courses (
          id TEXT PRIMARY KEY NOT NULL,
          json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS outbox (
          mutation_id TEXT PRIMARY KEY NOT NULL,
          json TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
      `);
      return db;
    })();
  }
  return dbPromise;
}

export const localDb = {
  async loadSnapshot(): Promise<{
    profile: UserProfile | null;
    habits: Habit[];
    logs: HabitLog[];
    courses: Course[];
    outbox: SyncMutation[];
    lastSyncAt: string | null;
    stepTrackingEnabled: boolean;
  }> {
    const db = await getDb();
    const [kvRows, habitRows, logRows, courseRows, outboxRows] = await Promise.all([
      db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM kv_store'),
      db.getAllAsync<{ json: string }>('SELECT json FROM habits'),
      db.getAllAsync<{ json: string }>('SELECT json FROM habit_logs'),
      db.getAllAsync<{ json: string }>('SELECT json FROM courses'),
      db.getAllAsync<{ json: string }>('SELECT json FROM outbox ORDER BY created_at ASC'),
    ]);

    const kv = new Map(kvRows.map((r) => [r.key, r.value]));
    const profileRaw = kv.get('profile');
    let parsedProfile: UserProfile | null = null;
    if (profileRaw) {
      const rawObj = JSON.parse(profileRaw) as UserProfile & { dailyStudyBudgetMinutes?: unknown };
      if ('dailyStudyBudgetMinutes' in rawObj) {
        delete rawObj.dailyStudyBudgetMinutes;
      }
      parsedProfile = rawObj;
    }
    const parsedHabits = habitRows.map((r) => JSON.parse(r.json) as Habit);
    const targetByHabit = new Map(parsedHabits.map((h) => [h.id, h.target]));
    const parsedLogs = logRows.map((r) => JSON.parse(r.json) as HabitLog);
    const migratedLogs: HabitLog[] = [];
    for (const l of parsedLogs) {
      const migrated = migrateHabitLogStatus(l, targetByHabit.get(l.habitId) ?? 1);
      migratedLogs.push(migrated);
      if (migrated !== l) {
        await db.runAsync(
          'INSERT OR REPLACE INTO habit_logs (id, json) VALUES (?, ?)',
          migrated.id,
          JSON.stringify(migrated),
        );
      }
    }
    return {
      profile: parsedProfile,
      habits: parsedHabits,
      logs: migratedLogs,
      courses: courseRows.map((r) => JSON.parse(r.json) as Course),
      outbox: outboxRows.map((r) => JSON.parse(r.json) as SyncMutation),
      lastSyncAt: kv.get('lastSyncAt') ?? null,
      stepTrackingEnabled: kv.get('step_tracking_enabled') === '1',
    };
  },

  async saveProfile(profile: UserProfile | null): Promise<void> {
    const db = await getDb();
    if (!profile) {
      await db.runAsync('DELETE FROM kv_store WHERE key = ?', 'profile');
      return;
    }
    const { dailyStudyBudgetMinutes: _legacyBudget, ...cleanProfile } = profile as UserProfile & {
      dailyStudyBudgetMinutes?: unknown;
    };
    await db.runAsync(
      'INSERT OR REPLACE INTO kv_store (key, value) VALUES (?, ?)',
      'profile',
      JSON.stringify(cleanProfile),
    );
  },

  async loadCourseDraft(): Promise<CourseDraft | null> {
    const db = await getDb();
    const row = await db.getFirstAsync<{ value: string }>(
      'SELECT value FROM kv_store WHERE key = ?',
      'course_draft',
    );
    return row ? (JSON.parse(row.value) as CourseDraft) : null;
  },

  async loadProfilePhotoUri(): Promise<string | null> {
    const db = await getDb();
    const row = await db.getFirstAsync<{ value: string }>(
      'SELECT value FROM kv_store WHERE key = ?',
      'profile_photo_uri',
    );
    return row?.value ?? null;
  },

  async saveProfilePhotoUri(uri: string | null): Promise<void> {
    const db = await getDb();
    if (!uri) {
      await db.runAsync('DELETE FROM kv_store WHERE key = ?', 'profile_photo_uri');
      return;
    }
    await db.runAsync(
      'INSERT OR REPLACE INTO kv_store (key, value) VALUES (?, ?)',
      'profile_photo_uri',
      uri,
    );
  },

  async saveCourseDraft(draft: CourseDraft | null): Promise<void> {
    const db = await getDb();
    if (!draft) {
      await db.runAsync('DELETE FROM kv_store WHERE key = ?', 'course_draft');
      return;
    }
    await db.runAsync(
      'INSERT OR REPLACE INTO kv_store (key, value) VALUES (?, ?)',
      'course_draft',
      JSON.stringify(draft),
    );
  },

  async saveLastSyncAt(iso: string): Promise<void> {
    const db = await getDb();
    await db.runAsync('INSERT OR REPLACE INTO kv_store (key, value) VALUES (?, ?)', 'lastSyncAt', iso);
  },

  async saveStepTrackingEnabled(enabled: boolean): Promise<void> {
    const db = await getDb();
    await db.runAsync(
      'INSERT OR REPLACE INTO kv_store (key, value) VALUES (?, ?)',
      'step_tracking_enabled',
      enabled ? '1' : '0',
    );
  },

  async loadStepDiagLogs(): Promise<string[]> {
    const db = await getDb();
    const row = await db.getFirstAsync<{ value: string }>(
      'SELECT value FROM kv_store WHERE key = ?',
      'step_diag_logs',
    );
    if (!row) return [];
    try {
      return JSON.parse(row.value) as string[];
    } catch {
      return [];
    }
  },

  async appendStepDiagLog(entry: string): Promise<void> {
    const db = await getDb();
    const existing = await this.loadStepDiagLogs();
    const next = [...existing, entry].slice(-200);
    await db.runAsync(
      'INSERT OR REPLACE INTO kv_store (key, value) VALUES (?, ?)',
      'step_diag_logs',
      JSON.stringify(next),
    );
  },

  async loadWalkingResets(): Promise<Record<string, string>> {
    const db = await getDb();
    const row = await db.getFirstAsync<{ value: string }>(
      'SELECT value FROM kv_store WHERE key = ?',
      'walking_resets',
    );
    if (!row) return {};
    try {
      return JSON.parse(row.value) as Record<string, string>;
    } catch {
      return {};
    }
  },

  async saveWalkingResetAt(dateKey: string, iso: string): Promise<void> {
    const db = await getDb();
    const existing = await this.loadWalkingResets();
    existing[dateKey] = iso;
    await db.runAsync(
      'INSERT OR REPLACE INTO kv_store (key, value) VALUES (?, ?)',
      'walking_resets',
      JSON.stringify(existing),
    );
  },

  async upsertHabit(habit: Habit): Promise<void> {
    const db = await getDb();
    await db.runAsync('INSERT OR REPLACE INTO habits (id, json) VALUES (?, ?)', habit.id, JSON.stringify(habit));
  },

  async upsertHabitLog(log: HabitLog): Promise<void> {
    const db = await getDb();
    const tz = await getProfileTimezone(db);
    if (!isHabitLogMutationAllowed(log.localDate, new Date().toISOString(), tz, log.status)) {
      throw new Error('Day is locked after midnight');
    }
    await db.runAsync('INSERT OR REPLACE INTO habit_logs (id, json) VALUES (?, ?)', log.id, JSON.stringify(log));
  },

  async upsertNativeStepLog(log: HabitLog): Promise<void> {
    const db = await getDb();
    const tz = await getProfileTimezone(db);
    if (!isHabitLogMutationAllowed(log.localDate, log.updatedAt, tz, log.status)) {
      throw new Error('Day is locked after midnight');
    }
    await db.runAsync('INSERT OR REPLACE INTO habit_logs (id, json) VALUES (?, ?)', log.id, JSON.stringify(log));
  },

  async deleteHabitLog(id: string, bypassMidnightLock = false): Promise<void> {
    const db = await getDb();
    if (!bypassMidnightLock) {
      const existingRow = await db.getFirstAsync<{ json: string }>('SELECT json FROM habit_logs WHERE id = ?', id);
      if (existingRow) {
        const existing = JSON.parse(existingRow.json) as HabitLog;
        const tz = await getProfileTimezone(db);
        if (!isHabitLogMutationAllowed(existing.localDate, new Date().toISOString(), tz)) {
          throw new Error('Day is locked after midnight');
        }
      }
    }
    await db.runAsync('DELETE FROM habit_logs WHERE id = ?', id);
  },

  async upsertCourse(course: Course): Promise<void> {
    const db = await getDb();
    await db.runAsync('INSERT OR REPLACE INTO courses (id, json) VALUES (?, ?)', course.id, JSON.stringify(course));
  },

  async deleteCourse(courseId: string): Promise<void> {
    const db = await getDb();
    await db.runAsync('DELETE FROM courses WHERE id = ?', courseId);
  },

  async replaceCourses(courses: Course[]): Promise<void> {
    const db = await getDb();
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM courses');
      for (const c of courses) {
        await db.runAsync('INSERT INTO courses (id, json) VALUES (?, ?)', c.id, JSON.stringify(c));
      }
    });
  },

  async replaceHabitsAndLogs(habits: Habit[], logs: HabitLog[]): Promise<void> {
    const db = await getDb();
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM habits');
      for (const h of habits) {
        await db.runAsync('INSERT INTO habits (id, json) VALUES (?, ?)', h.id, JSON.stringify(h));
      }
      for (const l of logs) {
        await db.runAsync('INSERT OR REPLACE INTO habit_logs (id, json) VALUES (?, ?)', l.id, JSON.stringify(l));
      }
    });
  },

  async enqueueOutbox(mutation: SyncMutation): Promise<void> {
    const db = await getDb();
    await db.runAsync(
      'INSERT OR REPLACE INTO outbox (mutation_id, json, created_at) VALUES (?, ?, ?)',
      mutation.mutationId,
      JSON.stringify(mutation),
      mutation.clientUpdatedAt,
    );
  },

  async removeOutboxIds(mutationIds: string[]): Promise<void> {
    if (mutationIds.length === 0) return;
    const db = await getDb();
    await db.withTransactionAsync(async () => {
      for (const id of mutationIds) {
        await db.runAsync('DELETE FROM outbox WHERE mutation_id = ?', id);
      }
    });
  },

  async updateCourseTask(taskId: string, patch: Partial<CourseTask>): Promise<void> {
    const db = await getDb();
    const tz = await getProfileTimezone(db);
    const todayKey = toLocalDateKeyInTimezone(tz);
    const rows = await db.getAllAsync<{ id: string; json: string }>('SELECT id, json FROM courses');
    for (const row of rows) {
      const course = JSON.parse(row.json) as Course;
      const idx = course.tasks.findIndex((t) => t.id === taskId);
      if (idx !== -1) {
        const existing = course.tasks[idx];
        if (
          existing.doneAt &&
          patch.doneAt !== undefined &&
          patch.doneAt !== existing.doneAt &&
          toLocalDateKeyInTimezone(tz, new Date(existing.doneAt)) < todayKey
        ) {
          throw new Error('Past completions cannot be changed');
        }
        course.tasks[idx] = { ...existing, ...patch };
        await db.runAsync('INSERT OR REPLACE INTO courses (id, json) VALUES (?, ?)', course.id, JSON.stringify(course));
        break;
      }
    }
  },

  async clearAll(): Promise<void> {
    const db = await getDb();
    await db.execAsync('DELETE FROM kv_store; DELETE FROM habits; DELETE FROM habit_logs; DELETE FROM courses; DELETE FROM outbox;');
  },
};
