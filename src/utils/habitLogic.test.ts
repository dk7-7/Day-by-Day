import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  computeCourseProgress,
  computeDailyProgress,
  computeHabitStreak,
  computeHeatMap,
  computeWeeklyBars,
  formatLogsAsCsv,
  getHabitsDueOnDate,
  getMissedYesterdayItems,
  isTimeInQuietHours,
  logsArrayToMap,
  makeLogId,
  validateHabitInput,
} from './habitLogic';
import type { Course, Habit, HabitLog } from '../types';

const dailyHabit: Habit = {
  id: 'h1',
  ownerId: 'u1',
  name: 'Walking',
  type: 'walking',
  target: 6000,
  unit: 'steps',
  repeatDays: [0, 1, 2, 3, 4, 5, 6],
  reminderTime: '08:00',
  reminderEnabled: true,
  createdAt: '2026-12-01T00:00:00Z',
};

const weekdayHabit: Habit = {
  id: 'h2',
  ownerId: 'u1',
  name: 'LeetCode',
  type: 'leetcode',
  target: 2,
  unit: 'problems',
  repeatDays: [1, 2, 3, 4, 5],
  reminderTime: '20:00',
  reminderEnabled: true,
  createdAt: '2026-12-01T00:00:00Z',
};

test('getHabitsDueOnDate filters by weekday correctly', () => {
  // 2026-12-26 is Saturday (6)
  const satDue = getHabitsDueOnDate([dailyHabit, weekdayHabit], '2026-12-26');
  assert.equal(satDue.length, 1);
  assert.equal(satDue[0].id, 'h1');

  // 2026-12-28 is Monday (1)
  const monDue = getHabitsDueOnDate([dailyHabit, weekdayHabit], '2026-12-28');
  assert.equal(monDue.length, 2);
});

test('computeDailyProgress excludes skipped habits from effective denominator', () => {
  const dateKey = '2026-12-28';
  const logs: HabitLog[] = [
    {
      id: makeLogId('h1', dateKey),
      ownerId: 'u1',
      habitId: 'h1',
      date: dateKey,
      status: 'completed',
      value: 6000,
      updatedAt: '2026-12-28T10:00:00Z',
    },
    {
      id: makeLogId('h2', dateKey),
      ownerId: 'u1',
      habitId: 'h2',
      date: dateKey,
      status: 'skipped',
      value: 0,
      updatedAt: '2026-12-28T11:00:00Z',
    },
  ];
  const summary = computeDailyProgress([dailyHabit, weekdayHabit], [], logsArrayToMap(logs), dateKey);
  assert.equal(summary.completed, 1);
  assert.equal(summary.skipped, 1);
  assert.equal(summary.effectiveTotal, 1);
  assert.equal(summary.percent, 100);
});

test('computeHabitStreak preserves streak on skipped days and pending today', () => {
  const today = '2026-12-26';
  const logs: HabitLog[] = [
    {
      id: makeLogId('h1', addDays(today, -1)),
      ownerId: 'u1',
      habitId: 'h1',
      date: addDays(today, -1),
      status: 'completed',
      value: 6200,
      updatedAt: '2026-12-25T10:00:00Z',
    },
    {
      id: makeLogId('h1', addDays(today, -2)),
      ownerId: 'u1',
      habitId: 'h1',
      date: addDays(today, -2),
      status: 'skipped',
      value: 0,
      updatedAt: '2026-12-24T10:00:00Z',
    },
    {
      id: makeLogId('h1', addDays(today, -3)),
      ownerId: 'u1',
      habitId: 'h1',
      date: addDays(today, -3),
      status: 'completed',
      value: 6500,
      updatedAt: '2026-12-23T10:00:00Z',
    },
  ];
  const streak = computeHabitStreak(dailyHabit, logsArrayToMap(logs), today, 14);
  assert.equal(streak.current, 2);
  assert.equal(streak.best, 2);
});

test('computeWeeklyBars returns 7 ordered days ending today', () => {
  const today = '2026-12-26';
  const logs: HabitLog[] = [
    {
      id: makeLogId('h1', today),
      ownerId: 'u1',
      habitId: 'h1',
      date: today,
      status: 'completed',
      value: 6000,
      updatedAt: '2026-12-26T10:00:00Z',
    },
  ];
  const bars = computeWeeklyBars([dailyHabit], logsArrayToMap(logs), today);
  assert.equal(bars.length, 7);
  assert.equal(bars[6].dateKey, today);
  assert.equal(bars[6].percent, 100);
  assert.equal(bars[6].isToday, true);
});

test('computeHeatMap builds grid with correct intensity level', () => {
  const today = '2026-12-26';
  const logs: HabitLog[] = [
    {
      id: makeLogId('h1', today),
      ownerId: 'u1',
      habitId: 'h1',
      date: today,
      status: 'completed',
      value: 6000,
      updatedAt: '2026-12-26T10:00:00Z',
    },
  ];
  const grid = computeHeatMap([dailyHabit], logsArrayToMap(logs), today, 4);
  assert.equal(grid.length, 4);
  assert.equal(grid[0].length, 7);
  const flat = grid.flat();
  const todayCell = flat.find((c) => c.dateKey === today);
  assert.ok(todayCell);
  assert.equal(todayCell.level, 4);
});

test('getMissedYesterdayItems finds only unlogged uncompleted items', () => {
  const today = '2026-12-26';
  const yesterday = addDays(today, -1); // Friday
  const logs: HabitLog[] = [
    {
      id: makeLogId('h1', yesterday),
      ownerId: 'u1',
      habitId: 'h1',
      date: yesterday,
      status: 'completed',
      value: 6000,
      updatedAt: '2026-12-25T10:00:00Z',
    },
  ];
  const missed = getMissedYesterdayItems([dailyHabit, weekdayHabit], [], logsArrayToMap(logs), today);
  assert.equal(missed.habits.length, 1);
  assert.equal(missed.habits[0].id, 'h2');
});

test('computeCourseProgress calculates percent done and picks earliest pending task', () => {
  const course: Course = {
    id: 'c1',
    ownerId: 'u1',
    title: 'DSA Basics',
    level: 'beginner',
    totalDays: 3,
    minutesPerDay: 30,
    startDate: '2026-12-24',
    createdAt: '2026-12-24T00:00:00Z',
    updatedAt: '2026-12-24T00:00:00Z',
    tasks: [
      { id: 't1', dayNumber: 1, weekNumber: 1, title: 'Arrays', minutes: 30, note: '', dueDate: '2026-12-24', completed: true },
      { id: 't3', dayNumber: 3, weekNumber: 1, title: 'Stacks', minutes: 30, note: '', dueDate: '2026-12-26', completed: false },
      { id: 't2', dayNumber: 2, weekNumber: 1, title: 'Hash Maps', minutes: 30, note: '', dueDate: '2026-12-25', completed: false },
    ],
  };
  const prog = computeCourseProgress(course);
  assert.equal(prog.completed, 1);
  assert.equal(prog.total, 3);
  assert.equal(prog.percent, 33);
  assert.equal(prog.nextTask?.id, 't2');
});

test('isTimeInQuietHours handles overnight windows accurately', () => {
  assert.equal(isTimeInQuietHours('23:30', '22:00', '07:00'), true);
  assert.equal(isTimeInQuietHours('06:15', '22:00', '07:00'), true);
  assert.equal(isTimeInQuietHours('14:00', '22:00', '07:00'), false);
  assert.equal(isTimeInQuietHours('10:00', '09:00', '12:00'), true);
  assert.equal(isTimeInQuietHours('13:00', '09:00', '12:00'), false);
});

test('validateHabitInput rejects invalid inputs and accepts valid habit', () => {
  assert.ok(validateHabitInput({ name: '   ', target: 10, unit: 'min', repeatDays: [1], reminderTime: '08:00' }));
  assert.ok(validateHabitInput({ name: 'Run', target: 0, unit: 'km', repeatDays: [1], reminderTime: '08:00' }));
  assert.ok(validateHabitInput({ name: 'Run', target: 5, unit: 'km', repeatDays: [], reminderTime: '08:00' }));
  assert.equal(validateHabitInput({ name: 'Run', target: 5, unit: 'km', repeatDays: [1, 3, 5], reminderTime: '07:30' }), null);
});

test('formatLogsAsCsv outputs header and properly escaped row', () => {
  const csv = formatLogsAsCsv([dailyHabit], [
    {
      id: 'h1_2026-12-26',
      ownerId: 'u1',
      habitId: 'h1',
      date: '2026-12-26',
      status: 'completed',
      value: 6000,
      updatedAt: '2026-12-26T10:00:00Z',
    },
  ]);
  const lines = csv.split('\n');
  assert.equal(lines[0], 'date,habit,type,status,value,target,unit');
  assert.equal(lines[1], '2026-12-26,Walking,walking,completed,6000,6000,steps');
});
