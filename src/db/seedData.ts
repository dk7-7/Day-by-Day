import type { Course, Habit, HabitLog, UserSettings } from '../types';
import { addDays, getWeekday, makeLogId, toDateKey } from '../utils/habitLogic';

export const DSA_COVER = '/src/assets/images/course_dsa_cover_1798340418815.jpg';
export const SYSTEM_DESIGN_COVER = '/src/assets/images/course_system_design_1798340420103.jpg';

export function buildDefaultSettings(ownerId: string = 'local'): UserSettings {
  return {
    ownerId,
    remindersEnabled: false,
    quietHoursEnabled: true,
    quietHoursStart: '22:00',
    quietHoursEnd: '07:00',
    leetcodeUsername: '',
    theme: 'light',
    textScale: 'standard',
    onboardingCompleted: true,
    updatedAt: new Date().toISOString(),
  };
}

export function buildDemoHabits(ownerId: string = 'local'): Habit[] {
  const createdAt = new Date().toISOString();
  return [
    {
      id: 'habit-walking',
      ownerId,
      name: 'Walking',
      type: 'walking',
      target: 6000,
      unit: 'steps',
      repeatDays: [0, 1, 2, 3, 4, 5, 6],
      reminderTime: '08:00',
      reminderEnabled: true,
      createdAt,
    },
    {
      id: 'habit-workout',
      ownerId,
      name: 'Workout',
      type: 'workout',
      target: 30,
      unit: 'min',
      repeatDays: [0, 1, 2, 3, 4, 5, 6],
      reminderTime: '18:00',
      reminderEnabled: true,
      createdAt,
    },
    {
      id: 'habit-aptitude',
      ownerId,
      name: 'Aptitude',
      type: 'aptitude',
      target: 20,
      unit: 'questions',
      repeatDays: [0, 1, 2, 3, 4, 5, 6],
      reminderTime: '10:30',
      reminderEnabled: true,
      createdAt,
    },
    {
      id: 'habit-leetcode',
      ownerId,
      name: 'LeetCode',
      type: 'leetcode',
      target: 2,
      unit: 'problems',
      repeatDays: [0, 1, 2, 3, 4, 5, 6],
      reminderTime: '20:00',
      reminderEnabled: true,
      createdAt,
    },
  ];
}

export function buildDemoLogs(habits: Habit[], ownerId: string = 'local'): HabitLog[] {
  const today = toDateKey();
  const logs: HabitLog[] = [];
  const nowIso = new Date().toISOString();

  // Deterministic pattern over the past 35 days so Progress heat map & streaks feel realistic
  for (let offset = 1; offset <= 35; offset++) {
    const dateKey = addDays(today, -offset);
    const weekday = getWeekday(dateKey);

    for (let hIdx = 0; hIdx < habits.length; hIdx++) {
      const habit = habits[hIdx];
      if (!habit.repeatDays.includes(weekday)) continue;

      // Leave one habit unfinished yesterday so the zero-guilt Reschedule card is visible
      if (offset === 1 && habit.type === 'aptitude') {
        continue;
      }

      // Realistic partial days inside the last week
      if ((offset === 2 && hIdx === 1) || (offset === 4 && (hIdx === 2 || hIdx === 3)) || (offset === 5 && hIdx === 0)) {
        continue;
      }

      const hash = (offset * 7 + hIdx * 13 + weekday * 3) % 11;
      if (hash === 0 || (offset > 10 && hash === 2)) {
        logs.push({
          id: makeLogId(habit.id, dateKey),
          ownerId,
          habitId: habit.id,
          date: dateKey,
          status: 'skipped',
          value: 0,
          updatedAt: nowIso,
        });
      } else if (offset > 6 && hash === 4) {
        continue;
      } else {
        logs.push({
          id: makeLogId(habit.id, dateKey),
          ownerId,
          habitId: habit.id,
          date: dateKey,
          status: 'completed',
          value: habit.target,
          updatedAt: nowIso,
        });
      }
    }
  }

  // Add partial progress on today's Walking and Aptitude so Today shows rich interactive states
  logs.push({
    id: makeLogId('habit-walking', today),
    ownerId,
    habitId: 'habit-walking',
    date: today,
    status: 'partial',
    value: 3400,
    updatedAt: nowIso,
  });
  logs.push({
    id: makeLogId('habit-aptitude', today),
    ownerId,
    habitId: 'habit-aptitude',
    date: today,
    status: 'partial',
    value: 8,
    updatedAt: nowIso,
  });

  return logs;
}

export function buildDemoCourses(ownerId: string = 'local'): Course[] {
  const today = toDateKey();
  const nowIso = new Date().toISOString();

  return [
    {
      id: 'course-dsa-14',
      ownerId,
      title: 'Data Structures Sprint',
      level: 'intermediate',
      totalDays: 14,
      minutesPerDay: 45,
      startDate: addDays(today, -3),
      coverUrl: DSA_COVER,
      createdAt: nowIso,
      updatedAt: nowIso,
      tasks: [
        {
          id: 'dsa-d1',
          dayNumber: 1,
          weekNumber: 1,
          title: 'Arrays, Prefix Sums & In-Place Swaps',
          minutes: 45,
          note: 'Solve two prefix-sum problems and write complexity notes.',
          dueDate: addDays(today, -3),
          completed: true,
          completedAt: nowIso,
        },
        {
          id: 'dsa-d2',
          dayNumber: 2,
          weekNumber: 1,
          title: 'Two Pointers & Fast/Slow Pattern',
          minutes: 45,
          note: 'Practice container-with-most-water and cycle detection.',
          dueDate: addDays(today, -2),
          completed: true,
          completedAt: nowIso,
        },
        {
          id: 'dsa-d3',
          dayNumber: 3,
          weekNumber: 1,
          title: 'Sliding Window (Fixed & Variable)',
          minutes: 45,
          note: 'Track window invariants clearly before coding.',
          dueDate: addDays(today, -1),
          completed: true,
          completedAt: nowIso,
        },
        {
          id: 'dsa-d4',
          dayNumber: 4,
          weekNumber: 1,
          title: 'Hash Maps & Frequency Buckets',
          minutes: 45,
          note: 'Build anagram grouping and top-K frequent elements.',
          dueDate: today,
          completed: false,
        },
        {
          id: 'dsa-d5',
          dayNumber: 5,
          weekNumber: 1,
          title: 'Stacks & Monotonic Queue Basics',
          minutes: 45,
          note: 'Solve next greater element in linear time.',
          dueDate: addDays(today, 1),
          completed: false,
        },
        {
          id: 'dsa-d6',
          dayNumber: 6,
          weekNumber: 1,
          title: 'Binary Search on Answer Space',
          minutes: 45,
          note: 'Write clean boundary templates to avoid off-by-one bugs.',
          dueDate: addDays(today, 2),
          completed: false,
        },
        {
          id: 'dsa-d7',
          dayNumber: 7,
          weekNumber: 1,
          title: 'Week 1 Timed Review & Refactor',
          minutes: 45,
          note: 'Redo two toughest problems from scratch without hints.',
          dueDate: addDays(today, 3),
          completed: false,
        },
        {
          id: 'dsa-d8',
          dayNumber: 8,
          weekNumber: 2,
          title: 'Linked List Reversal & Merge',
          minutes: 45,
          note: 'Use dummy head nodes for clean edge-case handling.',
          dueDate: addDays(today, 4),
          completed: false,
        },
        {
          id: 'dsa-d9',
          dayNumber: 9,
          weekNumber: 2,
          title: 'Binary Trees: DFS Traversals',
          minutes: 45,
          note: 'Implement recursive and iterative inorder walks.',
          dueDate: addDays(today, 5),
          completed: false,
        },
        {
          id: 'dsa-d10',
          dayNumber: 10,
          weekNumber: 2,
          title: 'Level-Order BFS & Shortest Path',
          minutes: 45,
          note: 'Solve rotting oranges and binary tree right-side view.',
          dueDate: addDays(today, 6),
          completed: false,
        },
      ],
    },
    {
      id: 'course-sys-design',
      ownerId,
      title: 'System Design Foundations',
      level: 'beginner',
      totalDays: 7,
      minutesPerDay: 30,
      startDate: addDays(today, -1),
      coverUrl: SYSTEM_DESIGN_COVER,
      createdAt: nowIso,
      updatedAt: nowIso,
      tasks: [
        {
          id: 'sys-d1',
          dayNumber: 1,
          weekNumber: 1,
          title: 'Latency, Throughput & Bottlenecks',
          minutes: 30,
          note: 'Sketch a request flow from browser DNS to database read.',
          dueDate: addDays(today, -1),
          completed: true,
          completedAt: nowIso,
        },
        {
          id: 'sys-d2',
          dayNumber: 2,
          weekNumber: 1,
          title: 'Load Balancers & Horizontal Scaling',
          minutes: 30,
          note: 'Compare round-robin, least-connections, and health checks.',
          dueDate: today,
          completed: false,
        },
        {
          id: 'sys-d3',
          dayNumber: 3,
          weekNumber: 1,
          title: 'Caching Strategies & Eviction',
          minutes: 30,
          note: 'Contrast cache-aside vs write-through with TTL trade-offs.',
          dueDate: addDays(today, 1),
          completed: false,
        },
        {
          id: 'sys-d4',
          dayNumber: 4,
          weekNumber: 1,
          title: 'Database Indexing & Read Replicas',
          minutes: 30,
          note: 'Identify which query patterns benefit from composite indexes.',
          dueDate: addDays(today, 2),
          completed: false,
        },
      ],
    },
  ];
}
