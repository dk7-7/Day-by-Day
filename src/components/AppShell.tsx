import React from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarCheck2,
  ListPlus,
  Plus,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import type { ActiveTab } from '../types';
import { useAppStore } from '../store/useAppStore';
import { ThemeToggle } from './ThemeToggle';

const NAV_ITEMS: Array<{ id: ActiveTab; label: string; icon: React.ElementType }> = [
  { id: 'today', label: 'Today', icon: CalendarCheck2 },
  { id: 'courses', label: 'Courses', icon: BookOpen },
  { id: 'progress', label: 'Progress', icon: BarChart3 },
  { id: 'profile', label: 'Profile', icon: User },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const addMenuOpen = useAppStore((s) => s.addMenuOpen);
  const setAddMenuOpen = useAppStore((s) => s.setAddMenuOpen);
  const openAddHabit = useAppStore((s) => s.openAddHabit);
  const setPlanCourseOpen = useAppStore((s) => s.setPlanCourseOpen);
  const outboxCount = useAppStore((s) => s.outbox.length);
  const isOnline = useAppStore((s) => s.isOnline);
  const user = useAppStore((s) => s.user);

  const pageTitle = NAV_ITEMS.find((n) => n.id === activeTab)?.label ?? 'Today';

  return (
    <div className="min-h-screen bg-[#F5F6F8] dark:bg-[#0F1216] text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-white dark:bg-[#171C23] border-r border-slate-200/80 dark:border-slate-800/80 px-5 py-6 justify-between">
        <div className="space-y-8">
          <div className="px-2">
            <span className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              Cadence
            </span>
          </div>

          <nav aria-label="Primary" className="space-y-1">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full min-h-[48px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" strokeWidth={active ? 2.2 : 1.8} />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          <div className="pt-2 space-y-2">
            <button
              type="button"
              onClick={openAddHabit}
              className="w-full min-h-[48px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add habit
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('courses');
                setPlanCourseOpen(true);
              }}
              className="w-full min-h-[48px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <BookOpen className="w-4 h-4" />
              Plan a course
            </button>
          </div>
        </div>

        <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800/80">
          <ThemeToggle variant="row" />
          <div className="px-2 text-xs text-slate-500 dark:text-slate-400 space-y-1">
            <p className="truncate font-medium text-slate-700 dark:text-slate-300">
              {user ? user.displayName || user.email || 'Signed in' : 'Local workspace'}
            </p>
            <p>
              {!isOnline
                ? `Offline · ${outboxCount} queued`
                : user
                  ? outboxCount > 0
                    ? `Syncing · ${outboxCount} pending`
                    : 'Cloud synced'
                  : 'Stored on this device'}
            </p>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Mobile Top App Bar (52px height) */}
        <header className="lg:hidden sticky top-0 z-30 h-[52px] px-4 flex items-center justify-between gap-2 bg-[#F5F6F8]/90 dark:bg-[#0F1216]/90 backdrop-blur-md border-b border-slate-200/70 dark:border-slate-800/70">
          <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
            Cadence
          </span>
          <span className="text-sm font-medium text-slate-600 dark:text-slate-300 truncate">
            {pageTitle}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {!isOnline ? 'Offline' : outboxCount > 0 ? `${outboxCount} queued` : user ? 'Synced' : 'Local'}
            </span>
            <ThemeToggle variant="icon" />
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 pt-5 pb-28 lg:py-8">
          {children}
        </main>
      </div>

      {/* Quick Add Menu Scrim (Mobile) */}
      {addMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-30 bg-black/40 backdrop-blur-[2px]"
          onClick={() => setAddMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Quick Add Popover Actions (Mobile, thumb reach above FAB) */}
      {addMenuOpen && (
        <div className="lg:hidden fixed bottom-36 right-4 z-40 flex flex-col items-end gap-2.5">
          <button
            type="button"
            onClick={() => {
              setAddMenuOpen(false);
              setActiveTab('courses');
              setPlanCourseOpen(true);
            }}
            className="min-h-[48px] px-4 rounded-2xl bg-white dark:bg-[#1E242D] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-sm font-medium flex items-center gap-2.5 whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            Plan a course
          </button>
          <button
            type="button"
            onClick={openAddHabit}
            className="min-h-[48px] px-4 rounded-2xl bg-white dark:bg-[#1E242D] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-sm font-medium flex items-center gap-2.5 whitespace-nowrap"
          >
            <ListPlus className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            New habit
          </button>
        </div>
      )}

      {/* Floating Add Button (Mobile thumb zone right above bottom nav) */}
      <button
        type="button"
        onClick={() => setAddMenuOpen(!addMenuOpen)}
        aria-label={addMenuOpen ? 'Close quick add menu' : 'Add habit or course'}
        aria-expanded={addMenuOpen}
        className="lg:hidden fixed bottom-20 right-4 z-40 w-14 h-14 rounded-full bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white flex items-center justify-center active:scale-95 transition-transform shadow-md shadow-teal-950/20"
      >
        {addMenuOpen ? <X className="w-6 h-6" /> : <Plus className="w-6 h-6" />}
      </button>

      {/* Fixed Mobile Bottom Navigation Bar (4 tabs, 64px height) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-16 pb-safe bg-white/95 dark:bg-[#171C23]/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800/80 grid grid-cols-4 items-center"
      >
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              aria-current={active ? 'page' : undefined}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active
                  ? 'text-teal-700 dark:text-teal-400'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-[22px] h-[22px]" strokeWidth={active ? 2.4 : 1.8} />
              <span className="text-[11px] font-medium leading-none tracking-tight">{label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
