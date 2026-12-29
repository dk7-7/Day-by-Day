export type HabitType = 'walking' | 'workout' | 'aptitude' | 'leetcode' | 'custom';

export type LogStatus = 'completed' | 'skipped' | 'partial' | 'pending' | 'missed';

export type LogSource = 'manual' | 'pedometer' | 'health_connect' | 'timer' | 'leetcode' | 'accelerometer';

export type CourseLevel = 'beginner' | 'intermediate' | 'advanced';

export type CourseStatus = 'active' | 'completed' | 'archived';

export type ThemePreference = 'light' | 'dark' | 'system';

export type TextScale = 'standard' | 'large' | 'xlarge';

export const LIMITS = {
  HABIT_NAME_MAX: 80,
  UNIT_MAX: 24,
  TIME_PATTERN: /^([01]\d|2[0-3]):[0-5]\d$/,
  DATE_PATTERN: /^\d{4}-\d{2}-\d{2}$/,
  COURSE_TITLE_MAX: 100,
  TASK_TITLE_MAX: 140,
  TASK_DETAILS_MAX: 400,
  USERNAME_MAX: 40,
  MIN_TARGET: 1,
  MAX_TARGET: 100000,
  MIN_COURSE_DAYS: 1,
  MAX_COURSE_DAYS: 90,
  MIN_MINUTES_PER_DAY: 5,
  MAX_MINUTES_PER_DAY: 360,
  MIN_DAILY_BUDGET: 10,
  MAX_DAILY_BUDGET: 480,
} as const;

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  timezone: string;
  leetcodeUsername: string;
  dailyStudyBudgetMinutes: number;
  remindersEnabled: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  theme: ThemePreference;
  textScale: TextScale;
  onboardingCompleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Habit {
  id: string;
  userId: string;
  name: string;
  type: HabitType;
  target: number;
  unit: string;
  /** 0 = Sunday, 1 = Monday, ..., 6 = Saturday */
  repeatDays: number[];
  reminderTime: string; // HH:mm
  reminderEnabled: boolean;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface HabitLog {
  id: string; // `${habitId}_${localDate}`
  userId: string;
  habitId: string;
  localDate: string; // YYYY-MM-DD
  value: number;
  status: Exclude<LogStatus, 'pending'>;
  source: LogSource;
  updatedAt: string;
}

export interface CourseTask {
  id: string;
  courseId: string;
  dayNumber: number;
  weekNumber: number;
  orderIndex: number;
  dueDate: string; // YYYY-MM-DD
  title: string;
  details: string;
  estMinutes: number;
  kind: 'learn' | 'practice' | 'review';
  doneAt: string | null;
  updatedAt: string;
}

export interface Course {
  id: string;
  userId: string;
  title: string;
  days: number;
  minutesPerDay: number;
  level: CourseLevel;
  startDate: string; // YYYY-MM-DD
  status: CourseStatus;
  tasks: CourseTask[];
  createdAt: string;
  updatedAt: string;
}

export interface CourseDraftTask {
  id: string;
  dayNumber: number;
  orderIndex: number;
  title: string;
  details: string;
  estMinutes: number;
}

export interface CourseDraft {
  editingCourseId?: string;
  step: 1 | 2;
  title: string;
  level: CourseLevel;
  days: number;
  minutesPerDay: number;
  startDate: string;
  tasks: CourseDraftTask[];
  updatedAt: string;
}

export interface SyncDeletions {
  habits: string[];
  habitLogs: string[];
  courses: string[];
  courseTasks: string[];
}

export type SyncMutation =
  | {
      mutationId: string;
      entity: 'habit';
      action: 'upsert';
      clientUpdatedAt: string;
      baseUpdatedAt?: string;
      payload: Omit<Habit, 'userId'>;
    }
  | {
      mutationId: string;
      entity: 'habit_log';
      action: 'upsert';
      clientUpdatedAt: string;
      baseUpdatedAt?: string;
      payload: Omit<HabitLog, 'userId'>;
    }
  | {
      mutationId: string;
      entity: 'habit_log';
      action: 'delete';
      clientUpdatedAt: string;
      baseUpdatedAt?: string;
      payload: { id: string; habitId: string; localDate: string };
    }
  | {
      mutationId: string;
      entity: 'course';
      action: 'upsert';
      clientUpdatedAt: string;
      baseUpdatedAt?: string;
      payload: Omit<Course, 'userId'>;
    }
  | {
      mutationId: string;
      entity: 'course';
      action: 'patch';
      clientUpdatedAt: string;
      baseUpdatedAt?: string;
      payload: {
        id: string;
        title?: string;
        level?: CourseLevel;
        days?: number;
        minutesPerDay?: number;
        startDate?: string;
        status?: CourseStatus;
      };
    }
  | {
      mutationId: string;
      entity: 'course';
      action: 'delete';
      clientUpdatedAt: string;
      baseUpdatedAt?: string;
      payload: { id: string };
    }
  | {
      mutationId: string;
      entity: 'course_task';
      action: 'upsert';
      clientUpdatedAt: string;
      baseUpdatedAt?: string;
      payload: CourseTask;
    }
  | {
      mutationId: string;
      entity: 'course_task';
      action: 'patch';
      clientUpdatedAt: string;
      baseUpdatedAt?: string;
      payload: {
        id: string;
        doneAt?: string | null;
        dueDate?: string;
        title?: string;
        details?: string;
        estMinutes?: number;
        dayNumber?: number;
        orderIndex?: number;
      };
    }
  | {
      mutationId: string;
      entity: 'course_task';
      action: 'delete';
      clientUpdatedAt: string;
      baseUpdatedAt?: string;
      payload: { id: string; courseId: string };
    }
  | {
      mutationId: string;
      entity: 'profile';
      action: 'patch';
      clientUpdatedAt: string;
      baseUpdatedAt?: string;
      payload: Partial<
        Pick<
          UserProfile,
          | 'timezone'
          | 'leetcodeUsername'
          | 'dailyStudyBudgetMinutes'
          | 'remindersEnabled'
          | 'quietHoursEnabled'
          | 'quietHoursStart'
          | 'quietHoursEnd'
          | 'theme'
          | 'textScale'
          | 'onboardingCompleted'
        >
      >;
    };

export interface LeetCodeCheckResult {
  username: string;
  found: boolean;
  recentAcceptedToday: number;
  acceptedTitlesToday: string[];
  totalSolved: number;
  easySolved: number;
  mediumSolved: number;
  hardSolved: number;
  checkedAt: string;
  fromCache: boolean;
}
