export type HabitType = 'walking' | 'workout' | 'aptitude' | 'leetcode' | 'custom';

export type LogStatus = 'completed' | 'skipped' | 'partial' | 'pending';

export type CourseLevel = 'beginner' | 'intermediate' | 'advanced';

export type ThemePreference = 'light' | 'dark' | 'system';

export type TextScale = 'standard' | 'large' | 'xlarge';

export type ActiveTab = 'today' | 'courses' | 'progress' | 'profile';

/** Validation constants mirrored verbatim in firebase-blueprint.json and firestore.rules */
export const LIMITS = {
  ID_PATTERN: '^[a-zA-Z0-9_\\-]+$',
  HABIT_NAME_MAX: 80,
  UNIT_MAX: 24,
  TIME_PATTERN: '^([01]\\d|2[0-3]):[0-5]\\d$',
  DATE_PATTERN: '^\\d{4}-\\d{2}-\\d{2}$',
  COURSE_TITLE_MAX: 100,
  TASK_TITLE_MAX: 120,
  TASK_NOTE_MAX: 280,
  USERNAME_MAX: 40,
  MAX_TARGET: 100000,
  MIN_TARGET: 1,
  MAX_COURSE_DAYS: 90,
  MAX_MINUTES_PER_DAY: 360,
  MAX_REPEAT_DAYS: 7,
  MAX_COURSE_TASKS: 90,
} as const;

export interface Habit {
  id: string;
  ownerId: string;
  name: string;
  type: HabitType;
  target: number;
  unit: string;
  /** 0 = Sunday, 1 = Monday, ..., 6 = Saturday */
  repeatDays: number[];
  reminderTime: string; // HH:mm
  reminderEnabled: boolean;
  archived?: boolean;
  createdAt: string;
}

export interface HabitLog {
  id: string; // `${habitId}_${date}`
  ownerId: string;
  habitId: string;
  date: string; // YYYY-MM-DD
  status: Exclude<LogStatus, 'pending'>;
  value: number;
  updatedAt: string;
}

export interface CourseTask {
  id: string;
  dayNumber: number;
  weekNumber: number;
  title: string;
  minutes: number;
  note: string;
  dueDate: string; // YYYY-MM-DD
  completed: boolean;
  completedAt?: string;
}

export interface Course {
  id: string;
  ownerId: string;
  title: string;
  level: CourseLevel;
  totalDays: number;
  minutesPerDay: number;
  startDate: string; // YYYY-MM-DD
  coverUrl?: string;
  tasks: CourseTask[];
  createdAt: string;
  updatedAt: string;
}

export interface UserSettings {
  ownerId: string;
  remindersEnabled: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string; // HH:mm
  quietHoursEnd: string; // HH:mm
  leetcodeUsername: string;
  theme: ThemePreference;
  textScale: TextScale;
  onboardingCompleted: boolean;
  updatedAt: string;
}

export interface CoursePlanDraft {
  title: string;
  level: CourseLevel;
  totalDays: number;
  minutesPerDay: number;
  startDate: string;
  tasks: CourseTask[];
}

export type OutboxOperation =
  | { id: string; entity: 'habit'; action: 'upsert'; payload: Habit; createdAt: string; retries: number }
  | { id: string; entity: 'habit'; action: 'delete'; payload: { id: string }; createdAt: string; retries: number }
  | { id: string; entity: 'log'; action: 'upsert'; payload: HabitLog; createdAt: string; retries: number }
  | { id: string; entity: 'log'; action: 'delete'; payload: { id: string }; createdAt: string; retries: number }
  | { id: string; entity: 'course'; action: 'upsert'; payload: Course; createdAt: string; retries: number }
  | { id: string; entity: 'course'; action: 'delete'; payload: { id: string }; createdAt: string; retries: number }
  | { id: string; entity: 'settings'; action: 'upsert'; payload: UserSettings; createdAt: string; retries: number };

export interface UndoAction {
  id: string;
  label: string;
  expiresAt: number;
  revert: () => void;
}

export interface LeetCodeCheckResult {
  username: string;
  found: boolean;
  totalSolved: number;
  easySolved: number;
  mediumSolved: number;
  hardSolved: number;
  recentAcceptedToday: number;
  checkedAt: string;
}
