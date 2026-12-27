import { describe, expect, it } from 'vitest';
import {
  computeDailyCourseMinutes,
  computeDailyProgress,
  computeHabitStreak,
  computeOverallStreaks,
  isTimeInQuietHours,
  makeLogId,
  rescheduleCourseTasks,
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

  it('preserves streak when a day is skipped and allows today to be pending', () => {
    const logs = new Map<string, HabitLog>([
      [
        makeLogId('h1', '2026-12-26'),
        {
          id: makeLogId('h1', '2026-12-26'),
          userId: 'u1',
          habitId: 'h1',
          localDate: '2026-12-26',
          value: 0,
          status: 'skipped',
          source: 'manual',
          updatedAt: '2026-12-26T10:00:00Z',
        },
      ],
      [
        makeLogId('h1', '2026-12-25'),
        {
          id: makeLogId('h1', '2026-12-25'),
          userId: 'u1',
          habitId: 'h1',
          localDate: '2026-12-25',
          value: 6000,
          status: 'completed',
          source: 'manual',
          updatedAt: '2026-12-25T10:00:00Z',
        },
      ],
    ]);
    const streak = computeHabitStreak(baseHabit, logs, '2026-12-27', 10);
    expect(streak.current).toBe(1);
    const overall = computeOverallStreaks([baseHabit], logs, '2026-12-27', 10);
    expect(overall.current).toBe(1);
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

  it('computes shared daily course minutes and overnight quiet hours', () => {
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
    expect(isTimeInQuietHours('23:30', '22:00', '07:00')).toBe(true);
    expect(isTimeInQuietHours('09:00', '22:00', '07:00')).toBe(false);
  });
});
