import type { Course, CourseTask, Habit, HabitLog, LogStatus } from './types.js';
import { LIMITS } from './types.js';

export const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const DAY_SHORT = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;

export function toDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function toLocalDateKeyInTimezone(timeZone: string, date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to local system date if timezone string is invalid
  }
  return toDateKey(date);
}

export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export function addDays(dateKey: string, delta: number): string {
  const date = parseDateKey(dateKey);
  date.setDate(date.getDate() + delta);
  return toDateKey(date);
}

export function diffDays(fromDateKey: string, toDateKeyStr: string): number {
  const a = parseDateKey(fromDateKey).getTime();
  const b = parseDateKey(toDateKeyStr).getTime();
  return Math.round((b - a) / 86_400_000);
}

export function getWeekday(dateKey: string): number {
  return parseDateKey(dateKey).getDay();
}

export function formatReadableDate(dateKey: string, todayKey: string = toDateKey()): string {
  if (dateKey === todayKey) return 'Today';
  if (dateKey === addDays(todayKey, -1)) return 'Yesterday';
  if (dateKey === addDays(todayKey, 1)) return 'Tomorrow';
  const date = parseDateKey(dateKey);
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

export function formatNumber(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

export function normalizeHabitName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function findDuplicateActiveHabit(
  habits: Habit[],
  name: string,
  excludeHabitId?: string,
): Habit | undefined {
  const normalized = normalizeHabitName(name);
  if (!normalized) return undefined;
  return habits.find(
    (h) => !h.archived && h.id !== excludeHabitId && normalizeHabitName(h.name) === normalized,
  );
}

export function findArchivedHabitByName(habits: Habit[], name: string): Habit | undefined {
  const normalized = normalizeHabitName(name);
  if (!normalized) return undefined;
  return habits.find((h) => h.archived && normalizeHabitName(h.name) === normalized);
}

export function makeLogId(habitId: string, localDate: string): string {
  return `${habitId}_${localDate}`;
}

export function getHabitsDueOnDate(habits: Habit[], dateKey: string): Habit[] {
  const weekday = getWeekday(dateKey);
  return habits.filter((h) => !h.archived && h.repeatDays.includes(weekday));
}

export function getCourseTasksDueOnDate(
  courses: Course[],
  dateKey: string,
): Array<{ course: Course; task: CourseTask }> {
  const out: Array<{ course: Course; task: CourseTask }> = [];
  for (const course of courses) {
    if (course.status === 'archived') continue;
    for (const task of course.tasks) {
      if (task.dueDate === dateKey) {
        out.push({ course, task });
      }
    }
  }
  return out.sort((a, b) => a.task.orderIndex - b.task.orderIndex);
}

export function computeDailyCourseMinutes(
  courses: Course[],
  dateKey: string,
): { totalMinutes: number; pendingMinutes: number } {
  const due = getCourseTasksDueOnDate(courses, dateKey);
  let totalMinutes = 0;
  let pendingMinutes = 0;
  for (const { task } of due) {
    totalMinutes += task.estMinutes;
    if (!task.doneAt) pendingMinutes += task.estMinutes;
  }
  return { totalMinutes, pendingMinutes };
}

export function getLogStatus(log?: HabitLog): LogStatus {
  if (!log) return 'pending';
  return log.status;
}

export interface DailyProgressSummary {
  completed: number;
  skipped: number;
  pending: number;
  total: number;
  effectiveTotal: number;
  percent: number;
}

export function computeDailyProgress(
  habitsDue: Habit[],
  courseTasksDue: Array<{ course: Course; task: CourseTask }>,
  logsByKey: Map<string, HabitLog>,
  dateKey: string,
): DailyProgressSummary {
  let completed = 0;
  let skipped = 0;

  for (const habit of habitsDue) {
    const status = getLogStatus(logsByKey.get(makeLogId(habit.id, dateKey)));
    if (status === 'completed') completed += 1;
    else if (status === 'partial') completed += 0.5;
    else if (status === 'skipped') skipped += 1;
  }

  for (const item of courseTasksDue) {
    if (item.task.doneAt) completed += 1;
  }

  const total = habitsDue.length + courseTasksDue.length;
  const effectiveTotal = Math.max(0, total - skipped);
  const pending = Math.max(0, total - completed - skipped);
  const percent =
    total === 0
      ? 0
      : effectiveTotal === 0
        ? 100
        : Math.min(100, Math.round((completed / effectiveTotal) * 100));

  return { completed, skipped, pending, total, effectiveTotal, percent };
}

export function computeHabitStreak(
  habit: Habit,
  logsByKey: Map<string, HabitLog>,
  todayKey: string,
  maxLookbackDays: number = 120,
): { current: number; best: number; completionRate14d: number } {
  let current = 0;
  let breaking = false;

  for (let i = 0; i < maxLookbackDays; i++) {
    const key = addDays(todayKey, -i);
    if (!habit.repeatDays.includes(getWeekday(key))) continue;
    const log = logsByKey.get(makeLogId(habit.id, key));
    if (log?.status === 'completed') {
      if (!breaking) current += 1;
    } else if (log?.status === 'skipped') {
      continue;
    } else if (i === 0) {
      continue;
    } else {
      breaking = true;
    }
  }

  let best = 0;
  let running = 0;
  let due14 = 0;
  let done14 = 0;

  for (let i = maxLookbackDays - 1; i >= 0; i--) {
    const key = addDays(todayKey, -i);
    if (!habit.repeatDays.includes(getWeekday(key))) continue;
    const log = logsByKey.get(makeLogId(habit.id, key));
    if (i < 14) {
      if (log?.status !== 'skipped') due14 += 1;
      if (log?.status === 'completed') done14 += 1;
    }
    if (log?.status === 'completed') {
      running += 1;
      if (running > best) best = running;
    } else if (log?.status === 'skipped') {
      continue;
    } else if (i !== 0) {
      running = 0;
    }
  }

  const completionRate14d = due14 === 0 ? 100 : Math.round((done14 / due14) * 100);
  return { current, best: Math.max(best, current), completionRate14d };
}

export function computeOverallStreaks(
  habits: Habit[],
  logsByKey: Map<string, HabitLog>,
  todayKey: string,
  maxLookbackDays: number = 120,
): { current: number; best: number; weekRate: number; totalCompleted: number } {
  const active = habits.filter((h) => !h.archived);
  if (active.length === 0) {
    return { current: 0, best: 0, weekRate: 0, totalCompleted: 0 };
  }

  let current = 0;
  let currentBroken = false;
  let best = 0;
  let running = 0;

  for (let i = maxLookbackDays - 1; i >= 0; i--) {
    const key = addDays(todayKey, -i);
    const due = getHabitsDueOnDate(active, key);
    if (due.length === 0) continue;
    const anyDone = due.some((h) => logsByKey.get(makeLogId(h.id, key))?.status === 'completed');
    const allSkipped = due.every((h) => logsByKey.get(makeLogId(h.id, key))?.status === 'skipped');
    if (anyDone) {
      running += 1;
      if (running > best) best = running;
    } else if (allSkipped) {
      continue;
    } else if (i !== 0) {
      running = 0;
    }
  }

  for (let i = 0; i < maxLookbackDays; i++) {
    const key = addDays(todayKey, -i);
    const due = getHabitsDueOnDate(active, key);
    if (due.length === 0) continue;
    const anyDone = due.some((h) => logsByKey.get(makeLogId(h.id, key))?.status === 'completed');
    const allSkipped = due.every((h) => logsByKey.get(makeLogId(h.id, key))?.status === 'skipped');
    if (anyDone) {
      if (!currentBroken) current += 1;
    } else if (allSkipped) {
      continue;
    } else if (i === 0) {
      continue;
    } else {
      currentBroken = true;
    }
  }

  let weekDue = 0;
  let weekDone = 0;
  for (let i = 0; i < 7; i++) {
    const key = addDays(todayKey, -i);
    const due = getHabitsDueOnDate(active, key);
    for (const h of due) {
      const status = logsByKey.get(makeLogId(h.id, key))?.status;
      if (status !== 'skipped') weekDue += 1;
      if (status === 'completed') weekDone += 1;
    }
  }

  let totalCompleted = 0;
  for (const log of logsByKey.values()) {
    if (log.status === 'completed') totalCompleted += 1;
  }

  const weekRate = weekDue === 0 ? 0 : Math.round((weekDone / weekDue) * 100);
  return { current, best: Math.max(best, current), weekRate, totalCompleted };
}

export interface WeeklyBarPoint {
  dateKey: string;
  label: string;
  completed: number;
  total: number;
  percent: number;
  isToday: boolean;
}

export function computeWeeklyBars(
  habits: Habit[],
  logsByKey: Map<string, HabitLog>,
  todayKey: string,
): WeeklyBarPoint[] {
  const points: WeeklyBarPoint[] = [];
  for (let i = 6; i >= 0; i--) {
    const dateKey = addDays(todayKey, -i);
    const due = getHabitsDueOnDate(habits, dateKey);
    let completed = 0;
    let skipped = 0;
    for (const h of due) {
      const s = logsByKey.get(makeLogId(h.id, dateKey))?.status;
      if (s === 'completed') completed += 1;
      else if (s === 'partial') completed += 0.5;
      else if (s === 'skipped') skipped += 1;
    }
    const effective = Math.max(0, due.length - skipped);
    const percent =
      due.length === 0 ? 0 : effective === 0 ? 100 : Math.min(100, Math.round((completed / effective) * 100));
    points.push({
      dateKey,
      label: DAY_LABELS[getWeekday(dateKey)],
      completed,
      total: effective,
      percent,
      isToday: dateKey === todayKey,
    });
  }
  return points;
}

export interface HeatMapCell {
  dateKey: string;
  completed: number;
  total: number;
  percent: number;
  level: 0 | 1 | 2 | 3 | 4;
  isToday: boolean;
  isFuture: boolean;
}

export function computeHeatMap(
  habits: Habit[],
  logsByKey: Map<string, HabitLog>,
  todayKey: string,
  weeks: number = 10,
): HeatMapCell[][] {
  const today = parseDateKey(todayKey);
  const endOffset = 6 - today.getDay();
  const totalDays = weeks * 7;
  const startKey = addDays(todayKey, endOffset - totalDays + 1);
  const grid: HeatMapCell[][] = [];

  for (let w = 0; w < weeks; w++) {
    const col: HeatMapCell[] = [];
    for (let d = 0; d < 7; d++) {
      const dateKey = addDays(startKey, w * 7 + d);
      const isFuture = dateKey > todayKey;
      const due = isFuture ? [] : getHabitsDueOnDate(habits, dateKey);
      let completed = 0;
      let skipped = 0;
      for (const h of due) {
        const s = logsByKey.get(makeLogId(h.id, dateKey))?.status;
        if (s === 'completed') completed += 1;
        else if (s === 'partial') completed += 0.5;
        else if (s === 'skipped') skipped += 1;
      }
      const effective = Math.max(0, due.length - skipped);
      const percent =
        isFuture || effective === 0 ? 0 : Math.min(100, Math.round((completed / effective) * 100));
      let level: 0 | 1 | 2 | 3 | 4 = 0;
      if (!isFuture && completed > 0) {
        if (percent >= 100) level = 4;
        else if (percent >= 70) level = 3;
        else if (percent >= 40) level = 2;
        else level = 1;
      }
      col.push({
        dateKey,
        completed,
        total: effective,
        percent,
        level,
        isToday: dateKey === todayKey,
        isFuture,
      });
    }
    grid.push(col);
  }
  return grid;
}

export function getMissedYesterdayItems(
  habits: Habit[],
  courses: Course[],
  logsByKey: Map<string, HabitLog>,
  todayKey: string,
): {
  yesterdayKey: string;
  habits: Habit[];
  tasks: Array<{ course: Course; task: CourseTask }>;
} {
  const yesterdayKey = addDays(todayKey, -1);
  const dueHabits = getHabitsDueOnDate(habits, yesterdayKey);
  const missedHabits = dueHabits.filter((h) => {
    const s = logsByKey.get(makeLogId(h.id, yesterdayKey))?.status;
    return s !== 'completed' && s !== 'skipped';
  });
  const missedTasks = getCourseTasksDueOnDate(courses, yesterdayKey).filter(
    (item) => !item.task.doneAt,
  );
  return { yesterdayKey, habits: missedHabits, tasks: missedTasks };
}

export function computeCourseProgress(course: Course): {
  completed: number;
  total: number;
  percent: number;
  nextTask: CourseTask | null;
} {
  const total = course.tasks.length;
  const completed = course.tasks.filter((t) => Boolean(t.doneAt)).length;
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
  const sortedPending = course.tasks
    .filter((t) => !t.doneAt)
    .sort((a, b) => a.dayNumber - b.dayNumber || a.orderIndex - b.orderIndex);
  return {
    completed,
    total,
    percent,
    nextTask: sortedPending[0] ?? null,
  };
}

/**
 * Re-anchor the earliest unfinished task to `anchorDate` (default: today)
 * and shift all remaining unfinished tasks sequentially preserving original day gaps.
 */
export function rescheduleCourseTasks(
  tasks: CourseTask[],
  anchorDate: string,
): Array<{ id: string; dueDate: string }> {
  const unfinished = tasks
    .filter((t) => !t.doneAt)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.dayNumber - b.dayNumber || a.orderIndex - b.orderIndex);

  if (unfinished.length === 0) return [];
  const earliestDue = unfinished[0].dueDate;
  if (earliestDue >= anchorDate) return [];

  const shiftDays = diffDays(earliestDue, anchorDate);
  if (shiftDays <= 0) return [];

  return unfinished.map((t) => ({
    id: t.id,
    dueDate: addDays(t.dueDate, shiftDays),
  }));
}

export function groupTasksByWeek(tasks: CourseTask[]): Array<{ week: number; tasks: CourseTask[] }> {
  const map = new Map<number, CourseTask[]>();
  for (const task of tasks) {
    const list = map.get(task.weekNumber) ?? [];
    list.push(task);
    map.set(task.weekNumber, list);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a - b)
    .map(([week, list]) => ({
      week,
      tasks: list.sort((a, b) => a.dayNumber - b.dayNumber || a.orderIndex - b.orderIndex),
    }));
}

export function isTimeInQuietHours(timeHHMM: string, startHHMM: string, endHHMM: string): boolean {
  const toMinutes = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return (h ?? 0) * 60 + (m ?? 0);
  };
  const current = toMinutes(timeHHMM);
  const start = toMinutes(startHHMM);
  const end = toMinutes(endHHMM);
  if (start === end) return false;
  if (start < end) {
    return current >= start && current < end;
  }
  return current >= start || current < end;
}

export function validateHabitInput(input: {
  name: string;
  target: number;
  unit: string;
  repeatDays: number[];
  reminderTime: string;
}): string | null {
  const trimmed = input.name.trim();
  if (!trimmed) return 'Enter a habit name.';
  if (trimmed.length > LIMITS.HABIT_NAME_MAX) {
    return `Keep the name under ${LIMITS.HABIT_NAME_MAX} characters.`;
  }
  if (!Number.isFinite(input.target) || input.target < LIMITS.MIN_TARGET || input.target > LIMITS.MAX_TARGET) {
    return `Target must be between ${LIMITS.MIN_TARGET} and ${formatNumber(LIMITS.MAX_TARGET)}.`;
  }
  if (!input.unit.trim() || input.unit.trim().length > LIMITS.UNIT_MAX) {
    return 'Enter a short unit (e.g., steps, min, problems).';
  }
  if (!Array.isArray(input.repeatDays) || input.repeatDays.length === 0) {
    return 'Choose at least one repeat day.';
  }
  if (!LIMITS.TIME_PATTERN.test(input.reminderTime)) {
    return 'Use a valid 24-hour reminder time (HH:MM).';
  }
  return null;
}

export function logsArrayToMap(logs: HabitLog[]): Map<string, HabitLog> {
  const map = new Map<string, HabitLog>();
  for (const log of logs) {
    map.set(log.id, log);
  }
  return map;
}

export function formatLogsAsCsv(habits: Habit[], logs: HabitLog[]): string {
  const habitMap = new Map(habits.map((h) => [h.id, h]));
  const escape = (val: string | number) => {
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const header = ['date', 'habit', 'type', 'status', 'value', 'target', 'unit', 'source'].join(',');
  const rows = [...logs]
    .sort((a, b) => b.localDate.localeCompare(a.localDate))
    .map((log) => {
      const habit = habitMap.get(log.habitId);
      return [
        log.localDate,
        habit?.name ?? log.habitId,
        habit?.type ?? 'custom',
        log.status,
        log.value,
        habit?.target ?? '',
        habit?.unit ?? '',
        log.source,
      ]
        .map(escape)
        .join(',');
    });
  return [header, ...rows].join('\n');
}

export function formatTimerSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export interface ParsedBulkTask {
  title: string;
  estMinutes: number;
  details: string;
}

/**
 * Parses multiline pasted text into course to-dos.
 * Supports formats like:
 * - "Arrays & Hashing - 30m"
 * - "1. Two Pointers (25 min) | Practice 3 problems"
 * - "* Binary Search"
 */
export interface DashboardCourseRow {
  course: Course;
  completed: number;
  total: number;
  percent: number;
  nextTask: CourseTask | null;
  overdueCount: number;
}

export interface DashboardSummary {
  todayHabitsDone: number;
  todayHabitsTotal: number;
  todayTasksDone: number;
  todayTasksTotal: number;
  overdueTasks: Array<{ course: Course; task: CourseTask }>;
  activeCourses: DashboardCourseRow[];
}

export function computeDashboardSummary(
  habits: Habit[],
  courses: Course[],
  logsByKey: Map<string, HabitLog>,
  todayKey: string,
): DashboardSummary {
  const activeHabits = habits.filter((h) => !h.archived);
  const habitsDue = getHabitsDueOnDate(activeHabits, todayKey);
  const todayHabitsDone = habitsDue.reduce((sum, h) => {
    const s = logsByKey.get(makeLogId(h.id, todayKey))?.status;
    if (s === 'completed') return sum + 1;
    if (s === 'partial') return sum + 0.5;
    return sum;
  }, 0);

  const activeCourseList = courses.filter((c) => c.status !== 'archived');
  const tasksDue = getCourseTasksDueOnDate(activeCourseList, todayKey);
  const todayTasksDone = tasksDue.filter((item) => Boolean(item.task.doneAt)).length;

  const overdueTasks: Array<{ course: Course; task: CourseTask }> = [];
  const activeCourses: DashboardCourseRow[] = [];

  for (const course of activeCourseList) {
    const stats = computeCourseProgress(course);
    let overdueCount = 0;
    for (const task of course.tasks) {
      if (!task.doneAt && task.dueDate < todayKey) {
        overdueCount += 1;
        overdueTasks.push({ course, task });
      }
    }
    activeCourses.push({
      course,
      ...stats,
      overdueCount,
    });
  }

  overdueTasks.sort(
    (a, b) => a.task.dueDate.localeCompare(b.task.dueDate) || a.task.dayNumber - b.task.dayNumber,
  );

  return {
    todayHabitsDone,
    todayHabitsTotal: habitsDue.length,
    todayTasksDone,
    todayTasksTotal: tasksDue.length,
    overdueTasks,
    activeCourses,
  };
}

export function parseBulkCourseTasks(rawText: string, defaultMinutes: number = 20): ParsedBulkTask[] {
  const safeDefault = Math.max(1, Math.min(LIMITS.MAX_MINUTES_PER_DAY, Math.round(defaultMinutes)));
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const results: ParsedBulkTask[] = [];
  for (const rawLine of lines) {
    // Strip leading bullets or numbering ("- ", "* ", "• ", "1. ", "1) ")
    let line = rawLine.replace(/^(?:[-*•]+|\d+[.)])\s+/, '').trim();
    if (!line) continue;

    let details = '';
    const pipeIdx = line.indexOf('|');
    if (pipeIdx !== -1) {
      details = line.slice(pipeIdx + 1).trim().slice(0, LIMITS.TASK_DETAILS_MAX);
      line = line.slice(0, pipeIdx).trim();
    }

    let estMinutes = safeDefault;
    // Match trailing duration like "- 30m", "(25 min)", "45 mins", "20m"
    const durMatch = line.match(/(?:[-–—]\s*|\(\s*)?(\d{1,3})\s*(?:min(?:ute)?s?|m)\)?$/i);
    if (durMatch) {
      const parsedMins = Number(durMatch[1]);
      if (Number.isFinite(parsedMins) && parsedMins >= 1 && parsedMins <= LIMITS.MAX_MINUTES_PER_DAY) {
        estMinutes = parsedMins;
      }
      line = line.slice(0, durMatch.index).replace(/[-–—\s]+$/, '').trim();
    }

    const title = line.slice(0, LIMITS.TASK_TITLE_MAX).trim();
    if (!title) continue;
    results.push({ title, estMinutes, details });
  }
  return results;
}

export function getHabitLogProgressPercent(status: LogStatus): 0 | 50 | 100 {
  if (status === 'completed') return 100;
  if (status === 'partial') return 50;
  return 0;
}

export function migrateHabitLogStatus(log: HabitLog, target: number): HabitLog {
  if (log.status === 'skipped' || log.status === 'missed') {
    return log;
  }
  if (log.value >= target && target > 0) {
    return log.status === 'completed' ? log : { ...log, status: 'completed' };
  }
  if (log.value > 0) {
    return log.status === 'partial' ? log : { ...log, status: 'partial' };
  }
  return log;
}

export function isHabitLogMutationAllowed(
  localDate: string,
  actionTimestampIso: string,
  timezone: string,
  status?: LogStatus,
): boolean {
  const parsed = new Date(actionTimestampIso);
  if (Number.isNaN(parsed.getTime())) return false;
  const actionDateKey = toLocalDateKeyInTimezone(timezone || 'UTC', parsed);
  if (status === 'missed') {
    return actionDateKey >= localDate;
  }
  return actionDateKey === localDate;
}
