import { useMemo } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarPlus,
  Check,
  CloudOff,
  Plus,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import {
  addDays,
  computeDailyProgress,
  DAY_SHORT,
  formatReadableDate,
  getCourseTasksDueOnDate,
  getHabitsDueOnDate,
  getMissedYesterdayItems,
  getWeekday,
  logsArrayToMap,
  makeLogId,
  parseDateKey,
  toDateKey,
} from '../../utils/habitLogic';
import { HabitProgressRing } from './HabitProgressRing';
import { HabitRow } from './HabitRow';

export function TodayScreen() {
  const habits = useAppStore((s) => s.habits);
  const logs = useAppStore((s) => s.logs);
  const courses = useAppStore((s) => s.courses);
  const selectedDate = useAppStore((s) => s.selectedDate);
  const setSelectedDate = useAppStore((s) => s.setSelectedDate);
  const openAddHabit = useAppStore((s) => s.openAddHabit);
  const setOnboardingOpen = useAppStore((s) => s.setOnboardingOpen);
  const toggleCourseTask = useAppStore((s) => s.toggleCourseTask);
  const rescheduleMissedItems = useAppStore((s) => s.rescheduleMissedItems);
  const dismissedMissedBannerFor = useAppStore((s) => s.dismissedMissedBannerFor);
  const dismissMissedBanner = useAppStore((s) => s.dismissMissedBanner);
  const isOnline = useAppStore((s) => s.isOnline);
  const outboxCount = useAppStore((s) => s.outbox.length);
  const isSyncing = useAppStore((s) => s.isSyncing);
  const syncError = useAppStore((s) => s.syncError);
  const flushOutbox = useAppStore((s) => s.flushOutbox);
  const hasSeedPrompt = useAppStore((s) => s.hasSeedPrompt);
  const loadDemoDataIntoCloud = useAppStore((s) => s.loadDemoDataIntoCloud);

  const todayKey = toDateKey();
  const logsByKey = useMemo(() => logsArrayToMap(logs), [logs]);

  const dateStrip = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(todayKey, i - 5)),
    [todayKey],
  );

  const dueHabits = useMemo(
    () => getHabitsDueOnDate(habits, selectedDate),
    [habits, selectedDate],
  );

  const dueCourseTasks = useMemo(
    () => getCourseTasksDueOnDate(courses, selectedDate),
    [courses, selectedDate],
  );

  const summary = useMemo(
    () => computeDailyProgress(dueHabits, dueCourseTasks, logsByKey, selectedDate),
    [dueHabits, dueCourseTasks, logsByKey, selectedDate],
  );

  const missed = useMemo(
    () => getMissedYesterdayItems(habits, courses, logsByKey, todayKey),
    [habits, courses, logsByKey, todayKey],
  );

  const showMissedBanner =
    selectedDate === todayKey &&
    dismissedMissedBannerFor !== todayKey &&
    (missed.habits.length > 0 || missed.tasks.length > 0);

  const dateLabel = formatReadableDate(selectedDate, todayKey);
  const readableFull = parseDateKey(selectedDate).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const isLoading = isSyncing && habits.length === 0;

  if (isLoading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading today's habits"
        className="space-y-6 animate-pulse"
      >
        <div className="space-y-2">
          <div className="h-3.5 w-32 rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-8 w-40 rounded-lg bg-slate-200 dark:bg-slate-800" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl bg-white dark:bg-[#171C23] border border-slate-200/80 dark:border-slate-800/80 p-5 flex items-center gap-5">
              <div className="w-[116px] h-[116px] sm:w-[148px] sm:h-[148px] rounded-full border-[12px] border-slate-200 dark:border-slate-800 shrink-0" />
              <div className="flex-1 space-y-3">
                <div className="h-3 w-16 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-5 w-3/4 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="grid grid-cols-3 gap-2 pt-2">
                  <div className="h-8 rounded bg-slate-100 dark:bg-slate-800/70" />
                  <div className="h-8 rounded bg-slate-100 dark:bg-slate-800/70" />
                  <div className="h-8 rounded bg-slate-100 dark:bg-slate-800/70" />
                </div>
              </div>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: 7 }).map((_, i) => (
                <div key={i} className="h-[56px] rounded-xl bg-slate-200/80 dark:bg-slate-800/80" />
              ))}
            </div>
          </div>
          <div className="lg:col-span-7 space-y-3">
            <div className="h-5 w-24 rounded bg-slate-200 dark:bg-slate-800" />
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="rounded-2xl bg-white dark:bg-[#171C23] border border-slate-200/80 dark:border-slate-800/80 p-4 flex items-center gap-3"
              >
                <div className="w-12 h-12 rounded-xl bg-slate-200 dark:bg-slate-800 shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-36 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-3 w-24 rounded bg-slate-100 dark:bg-slate-800/70" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{readableFull}</p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
            {dateLabel}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setOnboardingOpen(true)}
          className="min-h-[48px] px-3.5 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-[#171C23] border border-transparent hover:border-slate-200 dark:hover:border-slate-800 flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          Setup wizard
        </button>
      </div>

      {/* Offline / Outbox / Sync Error States */}
      {!isOnline && (
        <div
          role="status"
          className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 px-4 py-3 flex items-center gap-3 text-sm text-amber-900 dark:text-amber-200"
        >
          <CloudOff className="w-4 h-4 shrink-0" />
          <span>
            You are offline. Changes are saved locally{outboxCount > 0 ? ` (${outboxCount} queued)` : ''} and will sync when you reconnect.
          </span>
        </div>
      )}

      {syncError && (
        <div
          role="alert"
          className="rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 px-4 py-3 flex items-center justify-between gap-3 text-sm text-red-800 dark:text-red-200"
        >
          <span className="truncate">{syncError}</span>
          <button
            type="button"
            onClick={() => void flushOutbox()}
            className="min-h-[48px] px-4 rounded-xl bg-red-600 text-white text-xs font-medium flex items-center gap-1.5 shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {hasSeedPrompt && (
        <div className="rounded-2xl bg-white dark:bg-[#171C23] border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              Your cloud account is empty
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Load starter habits and sample courses, or create your own from scratch.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadDemoDataIntoCloud()}
            disabled={isSyncing}
            className="min-h-[48px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium whitespace-nowrap disabled:opacity-60"
          >
            {isSyncing ? 'Saving...' : 'Load starter data'}
          </button>
        </div>
      )}

      {/* Responsive 2-column layout on desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Progress Ring + Date Strip + Reschedule Card */}
        <div className="lg:col-span-5 space-y-4">
          <HabitProgressRing summary={summary} dateLabel={dateLabel} />

          {/* 7-day Horizontal Date Scroller */}
          <div
            role="tablist"
            aria-label="Choose day"
            className="grid grid-cols-7 gap-1.5"
          >
            {dateStrip.map((dk) => {
              const dt = parseDateKey(dk);
              const isSelected = dk === selectedDate;
              const isCurrent = dk === todayKey;
              return (
                <button
                  key={dk}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-label={formatReadableDate(dk, todayKey)}
                  onClick={() => setSelectedDate(dk)}
                  className={`min-h-[56px] rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors ${
                    isSelected
                      ? 'bg-slate-900 dark:bg-teal-500 text-white dark:text-slate-950'
                      : 'bg-white dark:bg-[#171C23] border border-slate-200/80 dark:border-slate-800/80 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <span className="text-[11px] font-medium opacity-80">
                    {DAY_SHORT[getWeekday(dk)]}
                  </span>
                  <span className="font-mono tabular-nums text-sm font-semibold">
                    {dt.getDate()}
                  </span>
                  {isCurrent && !isSelected && (
                    <span className="text-[9px] font-semibold text-teal-700 dark:text-teal-400 leading-none">
                      Now
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Zero-guilt missed yesterday Reschedule card */}
          {showMissedBanner && (
            <section
              aria-label="Unfinished from yesterday"
              className="rounded-2xl bg-white dark:bg-[#171C23] border border-amber-200 dark:border-amber-900/60 p-4 space-y-3"
            >
              <div className="flex items-start gap-3">
                <CalendarPlus className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-0.5">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    From yesterday
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {[
                      ...missed.habits.map((h) => h.name),
                      ...missed.tasks.map((mt) => mt.task.title),
                    ].join(', ')}{' '}
                    stayed open. Pick it up today whenever you are ready.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    rescheduleMissedItems(
                      missed.habits,
                      missed.tasks.map((mt) => ({ courseId: mt.course.id, taskId: mt.task.id })),
                    )
                  }
                  className="min-h-[48px] flex-1 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                >
                  Reschedule
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => dismissMissedBanner(todayKey)}
                  className="min-h-[48px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Dismiss
                </button>
              </div>
            </section>
          )}
        </div>

        {/* Right Column: Habits List + Course Tasks Due Today */}
        <div className="lg:col-span-7 space-y-6">
          <section className="space-y-3" aria-label="Habits due">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Habits
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Tap to tick · Swipe left to skip
              </span>
            </div>

            {dueHabits.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-[#171C23] border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-3">
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  No habits scheduled for {dateLabel.toLowerCase()}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                  Add a daily routine like walking, a quick workout, or study practice.
                </p>
                <button
                  type="button"
                  onClick={openAddHabit}
                  className="min-h-[48px] px-5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium inline-flex items-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  Add habit
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {dueHabits.map((habit) => (
                  <HabitRow
                    key={habit.id}
                    habit={habit}
                    log={logsByKey.get(makeLogId(habit.id, selectedDate))}
                    dateKey={selectedDate}
                  />
                ))}
              </div>
            )}
          </section>

          {/* Course Tasks Due Today */}
          {dueCourseTasks.length > 0 && (
            <section className="space-y-3" aria-label="Course tasks due">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Course tasks
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {dueCourseTasks.filter((t) => t.task.completed).length} of {dueCourseTasks.length} done
                </span>
              </div>

              <div className="space-y-2.5">
                {dueCourseTasks.map(({ course, task }) => (
                  <div
                    key={`${course.id}-${task.id}`}
                    className={`rounded-2xl bg-white dark:bg-[#171C23] border p-3.5 sm:p-4 flex items-center gap-3 transition-colors ${
                      task.completed
                        ? 'border-teal-200 dark:border-teal-900/70'
                        : 'border-slate-200/80 dark:border-slate-800/80'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleCourseTask(course.id, task.id)}
                      aria-label={
                        task.completed
                          ? `Mark "${task.title}" incomplete`
                          : `Complete "${task.title}"`
                      }
                      aria-pressed={task.completed}
                      className={`min-h-[48px] min-w-[48px] rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                        task.completed
                          ? 'bg-teal-700 dark:bg-teal-500 text-white dark:text-slate-950'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-teal-50 dark:hover:bg-teal-950/50 hover:text-teal-700 dark:hover:text-teal-300'
                      }`}
                    >
                      {task.completed ? (
                        <Check className="w-5 h-5" strokeWidth={2.6} />
                      ) : (
                        <BookOpen className="w-5 h-5" />
                      )}
                    </button>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p
                        className={`text-[15px] font-semibold truncate ${
                          task.completed
                            ? 'text-slate-500 dark:text-slate-400 line-through'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {task.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                        {course.title} · Day {task.dayNumber} · {task.minutes} min
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
