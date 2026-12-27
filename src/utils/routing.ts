import type { ActiveTab } from '../types';

export interface ParsedRoute {
  tab: ActiveTab;
  courseId: string | null;
}

export function parseRoute(pathname: string): ParsedRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';

  if (clean.startsWith('/courses/')) {
    const rawId = clean.slice('/courses/'.length);
    if (rawId && !rawId.includes('/')) {
      try {
        const decoded = decodeURIComponent(rawId).trim();
        if (decoded) {
          return { tab: 'courses', courseId: decoded };
        }
      } catch {
        return { tab: 'courses', courseId: rawId };
      }
    }
    return { tab: 'courses', courseId: null };
  }

  if (clean === '/courses') return { tab: 'courses', courseId: null };
  if (clean === '/progress') return { tab: 'progress', courseId: null };
  if (clean === '/profile') return { tab: 'profile', courseId: null };
  return { tab: 'today', courseId: null };
}

export function getPathForRoute(tab: ActiveTab, courseId?: string | null): string {
  if (tab === 'courses' && courseId) {
    return `/courses/${encodeURIComponent(courseId)}`;
  }
  if (tab === 'courses') return '/courses';
  if (tab === 'progress') return '/progress';
  if (tab === 'profile') return '/profile';
  return '/';
}

export function pushRoutePath(path: string, replace: boolean = false): void {
  if (typeof window === 'undefined') return;
  if (window.location.pathname === path) return;
  if (replace) {
    window.history.replaceState(null, '', path);
  } else {
    window.history.pushState(null, '', path);
  }
}
