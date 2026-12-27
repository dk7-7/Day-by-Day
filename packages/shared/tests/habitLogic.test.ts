import { describe, expect, it } from 'vitest';
import {
  computeCourseProgress,
  computeDailyCourseMinutes,
  computeDailyProgress,
  computeDashboardSummary,
  computeHabitStreak,
  computeHeatMap,
  computeOverallStreaks,
  computeWeeklyBars,
  findArchivedHabitByName,
  findDuplicateActiveHabit,
  formatLogsAsCsv,
  getHabitLogProgressPercent,
  isHabitLogMutationAllowed,
  isTimeInQuietHours,
  makeLogId,
  migrateHabitLogStatus,
  normalizeHabitName,
  parseBulkCourseTasks,
  rescheduleCourseTasks,
  toLocalDateKeyInTimezone,
  validateHabitInput,
} from '../src/habitLogic.js';
import type { Course, CourseTask, Habit, HabitLog } from '../src/types.js';

const baseHabit: Habit = {
  id: 'h1',
  userId: 'u1',
  name: 'Walking',
  type: 'walking',
  target: 6000,
  unit: 'steps',
  repeatDays: [0, 1, 2, 3, 4, 5, 6],
  reminderTime: '08:00',
  reminderEnabled: true,
  archived: false,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

describe('habitLogic', () => {
  it('computes midnight and timezone local_date boundaries accurately', () => {
    // 2026-12-27T18:35:00Z is 2026-12-28 00:05 in Asia/Kolkata (+05:30)
    // and 2026-12-27 13:35 in America/New_York (-05:00)
    const lateUtc = new Date('2026-12-27T18:35:00.000Z');
    expect(toLocalDateKeyInTimezone('Asia/Kolkata', lateUtc)).toBe('2026-12-28');
    expect(toLocalDateKeyInTimezone('America/New_York', lateUtc)).toBe('2026-12-27');

    // 2026-12-28T04:55:00Z is still 2026-12-27 23:55 in America/New_York
    const nyLateNight = new Date('2026-12-28T04:55:00.000Z');
    expect(toLocalDateKeyInTimezone('America/New_York', nyLateNight)).toBe('2026-12-27');
    expect(toLocalDateKeyInTimezone('UTC', nyLateNight)).toBe('2026-12-28');
  });

  it('computes daily progress with skipped habits excluded from effectiveTotal', () => {
    const logs = new Map<string, HabitLog>([
      [
        makeLogId('h1', '2026-12-27'),
        {
          id: makeLogId('h1', '2026-12-27'),
          userId: 'u1',
          habitId: 'h1',
          localDate: '2026-12-27',
          value: 6000,
          status: 'completed',
          source: 'manual',
          updatedAt: '2026-12-27T10:00:00Z',
        },
      ],
    ]);
    const summary = computeDailyProgress([baseHabit], [], logs, '2026-12-27');
    expect(summary.completed).toBe(1);
    expect(summary.percent).toBe(100);
  });

  it('preserves streak when a day is skipped and across non-scheduled weekdays', () => {
    const mwfHabit: Habit = {
      ...baseHabit,
      id: 'h-mwf',
      repeatDays: [1, 3, 5], // Mon, Wed, Fri
    };
    // 2026-12-28 is Monday, 2026-12-25 is Friday, 2026-12-23 is Wednesday
    const logs = new Map<string, HabitLog>([
      [
        makeLogId('h-mwf', '2026-12-25'),
        {
          id: makeLogId('h-mwf', '2026-12-25'),
          userId: 'u1',
          habitId: 'h-mwf',
          localDate: '2026-12-25',
          value: 0,
          status: 'skipped',
          source: 'manual',
          updatedAt: '2026-12-25T10:00:00Z',
        },
      ],
      [
        makeLogId('h-mwf', '2026-12-23'),
        {
          id: makeLogId('h-mwf', '2026-12-23'),
          userId: 'u1',
          habitId: 'h-mwf',
          localDate: '2026-12-23',
          value: 6000,
          status: 'completed',
          source: 'manual',
          updatedAt: '2026-12-23T10:00:00Z',
        },
      ],
    ]);
    const streak = computeHabitStreak(mwfHabit, logs, '2026-12-28', 14);
    expect(streak.current).toBe(1);
    const overall = computeOverallStreaks([mwfHabit], logs, '2026-12-28', 14);
    expect(overall.current).toBe(1);
  });

  it('builds weekly bars, 10-week heatmap, and CSV export', () => {
    const logs = new Map<string, HabitLog>([
      [
        makeLogId('h1', '2026-12-27'),
        {
          id: makeLogId('h1', '2026-12-27'),
          userId: 'u1',
          habitId: 'h1',
          localDate: '2026-12-27',
          value: 6000,
          status: 'completed',
          source: 'health_connect',
          updatedAt: '2026-12-27T10:00:00Z',
        },
      ],
    ]);
    const bars = computeWeeklyBars([baseHabit], logs, '2026-12-27');
    expect(bars).toHaveLength(7);
    expect(bars[6].isToday).toBe(true);
    expect(bars[6].percent).toBe(100);

    const grid = computeHeatMap([baseHabit], logs, '2026-12-27', 10);
    expect(grid).toHaveLength(10);
    expect(grid[0]).toHaveLength(7);

    const csv = formatLogsAsCsv([baseHabit], Array.from(logs.values()));
    expect(csv).toContain('2026-12-27,Walking,walking,completed,6000,6000,steps,health_connect');
  });

  it('re-anchors earliest overdue task to anchorDate while preserving day gaps', () => {
    const tasks: CourseTask[] = [
      {
        id: 't1',
        courseId: 'c1',
        dayNumber: 1,
        weekNumber: 1,
        orderIndex: 0,
        dueDate: '2026-12-24',
        title: 'Day 1 done',
        details: '',
        estMinutes: 30,
        kind: 'learn',
        doneAt: '2026-12-24T12:00:00Z',
        updatedAt: '2026-12-24T12:00:00Z',
      },
      {
        id: 't2',
        courseId: 'c1',
        dayNumber: 2,
        weekNumber: 1,
        orderIndex: 0,
        dueDate: '2026-12-25',
        title: 'Day 2 missed',
        details: '',
        estMinutes: 30,
        kind: 'practice',
        doneAt: null,
        updatedAt: '2026-12-24T12:00:00Z',
      },
      {
        id: 't3',
        courseId: 'c1',
        dayNumber: 4,
        weekNumber: 1,
        orderIndex: 0,
        dueDate: '2026-12-27',
        title: 'Day 4 upcoming',
        details: '',
        estMinutes: 30,
        kind: 'review',
        doneAt: null,
        updatedAt: '2026-12-24T12:00:00Z',
      },
    ];
    const updates = rescheduleCourseTasks(tasks, '2026-12-27');
    expect(updates).toEqual([
      { id: 't2', dueDate: '2026-12-27' },
      { id: 't3', dueDate: '2026-12-29' },
    ]);
  });

  it('computes shared daily course minutes, course progress, quiet hours, and validation', () => {
    const course: Course = {
      id: 'c1',
      userId: 'u1',
      title: 'DSA',
      days: 14,
      minutesPerDay: 45,
      level: 'intermediate',
      startDate: '2026-12-27',
      status: 'active',
      tasks: [
        {
          id: 't1',
          courseId: 'c1',
          dayNumber: 1,
          weekNumber: 1,
          orderIndex: 0,
          dueDate: '2026-12-27',
          title: 'Arrays',
          details: '',
          estMinutes: 45,
          kind: 'learn',
          doneAt: null,
          updatedAt: '2026-12-27T00:00:00Z',
        },
      ],
      createdAt: '2026-12-27T00:00:00Z',
      updatedAt: '2026-12-27T00:00:00Z',
    };
    expect(computeDailyCourseMinutes([course], '2026-12-27')).toEqual({
      totalMinutes: 45,
      pendingMinutes: 45,
    });
    expect(computeCourseProgress(course).nextTask?.id).toBe('t1');
    expect(isTimeInQuietHours('23:30', '22:00', '07:00')).toBe(true);
    expect(isTimeInQuietHours('09:00', '22:00', '07:00')).toBe(false);
    expect(
      validateHabitInput({
        name: '',
        target: 10,
        unit: 'min',
        repeatDays: [1],
        reminderTime: '08:00',
      }),
    ).toBe('Enter a habit name.');

    expect(
      parseBulkCourseTasks(
        '1. Arrays & Hashing - 30m\n- Two Pointers (25 min) | Practice 3 problems\n* Binary Search',
        20,
      ),
    ).toEqual([
      { title: 'Arrays & Hashing', estMinutes: 30, details: '' },
      { title: 'Two Pointers', estMinutes: 25, details: 'Practice 3 problems' },
      { title: 'Binary Search', estMinutes: 20, details: '' },
    ]);
  });

  it('normalizes habit names and detects active vs archived duplicates', () => {
    expect(normalizeHabitName('  Morning   Walk  ')).toBe('morning walk');
    const archivedHabit: Habit = { ...baseHabit, id: 'h2', name: 'Reading', archived: true };
    const list = [baseHabit, archivedHabit];

    expect(findDuplicateActiveHabit(list, '  walking ')?.id).toBe('h1');
    expect(findDuplicateActiveHabit(list, '  walking ', 'h1')).toBeUndefined();
    expect(findDuplicateActiveHabit(list, 'reading')).toBeUndefined();
    expect(findArchivedHabitByName(list, '  READING  ')?.id).toBe('h2');
  });

  it('computes dashboard summary excluding archived habits and courses and counting overdue tasks', () => {
    const archivedHabit: Habit = { ...baseHabit, id: 'h-arch', name: 'Old Habit', archived: true };
    const activeCourse: Course = {
      id: 'c1',
      userId: 'u1',
      title: 'DSA Prep',
      level: 'beginner',
      startDate: '2026-12-25',
      days: 3,
      minutesPerDay: 45,
      status: 'active',
      tasks: [
        {
          id: 't1',
          courseId: 'c1',
          dayNumber: 1,
          weekNumber: 1,
          orderIndex: 0,
          dueDate: '2026-12-25',
          title: 'Overdue Task',
          details: '',
          estMinutes: 30,
          kind: 'learn',
          doneAt: null,
          updatedAt: '2026-12-25T00:00:00Z',
        },
        {
          id: 't2',
          courseId: 'c1',
          dayNumber: 2,
          weekNumber: 1,
          orderIndex: 0,
          dueDate: '2026-12-26',
          title: 'Finished Yesterday',
          details: '',
          estMinutes: 30,
          kind: 'learn',
          doneAt: '2026-12-26T10:00:00Z',
          updatedAt: '2026-12-26T10:00:00Z',
        },
        {
          id: 't3',
          courseId: 'c1',
          dayNumber: 3,
          weekNumber: 1,
          orderIndex: 0,
          dueDate: '2026-12-27',
          title: 'Today Task',
          details: '',
          estMinutes: 30,
          kind: 'practice',
          doneAt: null,
          updatedAt: '2026-12-27T00:00:00Z',
        },
      ],
      createdAt: '2026-12-25T00:00:00Z',
      updatedAt: '2026-12-25T00:00:00Z',
    };
    const archivedCourse: Course = {
      ...activeCourse,
      id: 'c-arch',
      title: 'Deleted Course',
      status: 'archived',
      tasks: [
        {
          ...activeCourse.tasks[0],
          id: 't-arch',
          courseId: 'c-arch',
        },
      ],
    };
    const logs = new Map<string, HabitLog>([
      [
        makeLogId('h1', '2026-12-27'),
        {
          id: makeLogId('h1', '2026-12-27'),
          userId: 'u1',
          habitId: 'h1',
          localDate: '2026-12-27',
          value: 6000,
          status: 'completed',
          source: 'manual',
          updatedAt: '2026-12-27T08:00:00Z',
        },
      ],
    ]);

    const summary = computeDashboardSummary(
      [baseHabit, archivedHabit],
      [activeCourse, archivedCourse],
      logs,
      '2026-12-27',
    );
    expect(summary.todayHabitsDone).toBe(1);
    expect(summary.todayHabitsTotal).toBe(1);
    expect(summary.todayTasksDone).toBe(0);
    expect(summary.todayTasksTotal).toBe(1);
    expect(summary.overdueTasks.map((x) => x.task.id)).toEqual(['t1']);
    expect(summary.activeCourses).toHaveLength(1);
    expect(summary.activeCourses[0]).toMatchObject({
      completed: 1,
      total: 3,
      percent: 33,
      overdueCount: 1,
    });
    expect(summary.activeCourses[0].nextTask?.id).toBe('t1');
  });

  it('caps progress at 100%, counts partial as 0.5 without streak credit, migrates old logs, and checks midnight lock', () => {
    expect(getHabitLogProgressPercent('pending')).toBe(0);
    expect(getHabitLogProgressPercent('partial')).toBe(50);
    expect(getHabitLogProgressPercent('completed')).toBe(100);
    expect(getHabitLogProgressPercent('skipped')).toBe(0);
    expect(getHabitLogProgressPercent('missed')).toBe(0);

    const partialLogs = new Map<string, HabitLog>([
      [
        makeLogId('h1', '2026-12-27'),
        {
          id: makeLogId('h1', '2026-12-27'),
          userId: 'u1',
          habitId: 'h1',
          localDate: '2026-12-27',
          value: 3000,
          status: 'partial',
          source: 'manual',
          updatedAt: '2026-12-27T10:00:00Z',
        },
      ],
    ]);
    const daily = computeDailyProgress([baseHabit], [], partialLogs, '2026-12-27');
    expect(daily.completed).toBe(0.5);
    expect(daily.percent).toBe(50);

    // Partial does not count toward streak
    const streak = computeHabitStreak(baseHabit, partialLogs, '2026-12-27', 14);
    expect(streak.current).toBe(0);

    // Migrate old numeric logs
    const oldPartial = migrateHabitLogStatus(
      {
        id: 'h1_2026-12-26',
        userId: 'u1',
        habitId: 'h1',
        localDate: '2026-12-26',
        value: 1500,
        status: 'pending',
        source: 'manual',
        updatedAt: '2026-12-26T10:00:00Z',
      },
      6000,
    );
    expect(oldPartial.status).toBe('partial');

    const oldCompleted = migrateHabitLogStatus(
      { ...oldPartial, value: 9000 },
      6000,
    );
    expect(oldCompleted.status).toBe('completed');

    // Midnight lock in Asia/Kolkata (+05:30): 18:20Z is 23:50 local (same day); 18:40Z is 00:10 next day
    expect(isHabitLogMutationAllowed('2026-12-26', '2026-12-26T18:20:00.000Z', 'Asia/Kolkata')).toBe(true);
    expect(isHabitLogMutationAllowed('2026-12-26', '2026-12-26T18:40:00.000Z', 'Asia/Kolkata')).toBe(false);
    expect(isHabitLogMutationAllowed('2026-12-26', '2026-12-26T18:40:00.000Z', 'Asia/Kolkata', 'missed')).toBe(true);
  });
});
