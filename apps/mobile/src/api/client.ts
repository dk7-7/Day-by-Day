import * as SecureStore from 'expo-secure-store';
import type {
  Course,
  CourseLevel,
  CourseStatus,
  Habit,
  HabitLog,
  LeetCodeCheckResult,
  SyncDeletions,
  SyncMutation,
  UserProfile,
} from '@cadence/shared';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://10.0.2.2:3000';
const ACCESS_KEY = 'cadence_access_token';
const REFRESH_KEY = 'cadence_refresh_token';

export async function saveTokens(accessToken: string, refreshToken: string): Promise<void> {
  await Promise.all([
    SecureStore.setItemAsync(ACCESS_KEY, accessToken),
    SecureStore.setItemAsync(REFRESH_KEY, refreshToken),
  ]);
}

export async function clearTokens(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(ACCESS_KEY),
    SecureStore.deleteItemAsync(REFRESH_KEY),
  ]);
}

export async function hasStoredSession(): Promise<boolean> {
  const token = await SecureStore.getItemAsync(REFRESH_KEY);
  return Boolean(token);
}

async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = await SecureStore.getItemAsync(REFRESH_KEY);
  if (!refreshToken) return null;

  const res = await fetch(`${API_BASE}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });

  if (!res.ok) {
    await clearTokens();
    return null;
  }
  const data = (await res.json()) as { accessToken: string; refreshToken: string };
  await saveTokens(data.accessToken, data.refreshToken);
  return data.accessToken;
}

async function apiFetch<T>(path: string, init: RequestInit = {}, retryOn401 = true): Promise<T> {
  let token = await SecureStore.getItemAsync(ACCESS_KEY);
  if (!token) {
    token = await refreshAccessToken();
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (res.status === 401 && retryOn401) {
    const nextToken = await refreshAccessToken();
    if (nextToken) {
      return apiFetch<T>(path, init, false);
    }
  }

  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || `Request failed (${res.status})`);
  }

  return res.json() as Promise<T>;
}

export const api = {
  async signInWithGoogle(idToken: string, timezone: string) {
    const res = await fetch(`${API_BASE}/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken, timezone }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(body.error || 'Google sign-in failed');
    }
    const data = (await res.json()) as {
      user: UserProfile;
      accessToken: string;
      refreshToken: string;
    };
    await saveTokens(data.accessToken, data.refreshToken);
    return data.user;
  },

  async logout() {
    try {
      const refreshToken = await SecureStore.getItemAsync(REFRESH_KEY);
      await apiFetch(
        '/auth/logout',
        { method: 'POST', body: JSON.stringify(refreshToken ? { refreshToken } : {}) },
        false,
      );
    } finally {
      await clearTokens();
    }
  },

  getMe() {
    return apiFetch<{ user: UserProfile }>('/me');
  },

  patchMe(patch: Partial<UserProfile>) {
    return apiFetch<{ user: UserProfile }>('/me', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  exportMyData() {
    return apiFetch<{
      exportedAt: string;
      user: UserProfile;
      habits: Habit[];
      habitLogs: HabitLog[];
      courses: Course[];
    }>('/me/export');
  },

  async deleteAccount() {
    await apiFetch('/me', { method: 'DELETE' });
    await clearTokens();
  },

  sync(mutations: SyncMutation[], since?: string) {
    return apiFetch<{
      appliedIds: string[];
      skippedIds: string[];
      habits: Habit[];
      logs: HabitLog[];
      courses: Course[];
      deletions: SyncDeletions;
      profile: UserProfile | null;
      serverTime: string;
    }>('/sync', {
      method: 'POST',
      body: JSON.stringify({ mutations, since }),
    });
  },

  createCourse(input: {
    id?: string;
    title: string;
    level: CourseLevel;
    days: number;
    minutesPerDay: number;
    startDate: string;
    tasks: Array<{
      id?: string;
      dayNumber: number;
      orderIndex: number;
      title: string;
      details: string;
      estMinutes: number;
    }>;
  }) {
    return apiFetch<{ course: Course }>('/courses', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  patchCourse(
    courseId: string,
    patch: {
      title?: string;
      level?: CourseLevel;
      days?: number;
      minutesPerDay?: number;
      startDate?: string;
      status?: CourseStatus;
    },
  ) {
    return apiFetch<{ course: Course }>(`/courses/${courseId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  listCourses() {
    return apiFetch<{
      courses: Course[];
      budget: { dailyStudyBudgetMinutes: number; scheduledTodayMinutes: number };
    }>('/courses');
  },

  patchTask(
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
  ) {
    return apiFetch<{ task: Course['tasks'][number] }>(`/tasks/${taskId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  rescheduleCourse(courseId: string, anchorDate?: string) {
    return apiFetch<{ updatedCount: number; course: Course }>(`/courses/${courseId}/reschedule`, {
      method: 'POST',
      body: JSON.stringify({ anchorDate }),
    });
  },

  deleteCourse(courseId: string) {
    return apiFetch<{ deleted: boolean }>(`/courses/${courseId}`, { method: 'DELETE' });
  },

  checkLeetCode(username?: string) {
    const qs = username ? `?username=${encodeURIComponent(username)}` : '';
    return apiFetch<{ result: LeetCodeCheckResult }>(`/leetcode/check${qs}`);
  },
};
