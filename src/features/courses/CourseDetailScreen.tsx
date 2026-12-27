import { useEffect, useRef } from 'react';
import { ArrowLeft, BookOpen, Check, Trash2 } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import {
  computeCourseProgress,
  groupTasksByWeek,
  parseDateKey,
  toDateKey,
} from '../../utils/habitLogic';
import { getPathForRoute } from '../../utils/routing';

function formatShortDayDate(dateKey: string): string {
  const date = parseDateKey(dateKey);
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

export function CourseDetailScreen({ courseId }: { courseId: string }) {
  const course = useAppStore((s) => s.courses.find((c) => c.id === courseId) ?? null);
  const closeCourseDetail = useAppStore((s) => s.closeCourseDetail);
  const toggleCourseTask = useAppStore((s) => s.toggleCourseTask);
  const deleteCourseTask = useAppStore((s) => s.deleteCourseTask);

  const todayKey = toDateKey();
  const todayTaskRef = useRef<HTMLLIElement | null>(null);
  const scrolledForRef = useRef<string | null>(null);

  const hasTodayTask = course ? course.tasks.some((t) => t.dueDate === todayKey) : false;

  useEffect(() => {
    if (!course || scrolledForRef.current === course.id) return;
    scrolledForRef.current = course.id;
    const raf = requestAnimationFrame(() => {
      if (todayTaskRef.current) {
        todayTaskRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } else {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [course, hasTodayTask]);

  const handleBackClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    closeCourseDetail();
  };

  if (!course) {
    return (
      <div className="max-w-xl mx-auto py-8">
        <div className="rounded-2xl bg-white dark:bg-[#171C23] border border-slate-200/80 dark:border-slate-800/80 p-8 text-center space-y-4">
          <BookOpen className="w-9 h-9 text-slate-400 mx-auto" />
          <div className="space-y-1">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              Course not found
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              This course may have been deleted or the link is no longer valid.
            </p>
          </div>
          <a
            href={getPathForRoute('courses')}
            onClick={handleBackClick}
            className="min-h-[48px] px-5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Courses
          </a>
        </div>
      </div>
    );
  }

  const prog = computeCourseProgress(course);
  const weeks = groupTasksByWeek(course.tasks);
  let assignedTodayRef = false;

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Top header with back navigation, course title, and progress summary */}
      <header className="space-y-4">
        <div className="flex items-center gap-2">
          <a
            href={getPathForRoute('courses')}
            onClick={handleBackClick}
            aria-label="Back to Courses"
            className="min-h-[48px] min-w-[48px] -ml-2 px-2 rounded-xl inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white transition-colors shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
            <span>Courses</span>
          </a>
        </div>

        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
            {course.title}
          </h1>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
            <span className="capitalize">{course.level}</span> · {course.minutesPerDay} min/day · {course.totalDays} days
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#171C23] border border-slate-200/80 dark:border-slate-800/80 p-4 sm:p-5 space-y-3">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200 tabular-nums">
              {prog.completed} of {prog.total} {prog.total === 1 ? 'task' : 'tasks'} done
            </p>
            <span className="font-mono tabular-nums text-base font-semibold text-teal-700 dark:text-teal-400">
              {prog.percent}%
            </span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={prog.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${course.title} progress`}
            className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
          >
            <div
              className="h-full bg-teal-700 dark:bg-teal-400 transition-all duration-300"
              style={{ width: `${prog.percent}%` }}
            />
          </div>
        </div>
      </header>

      {/* Single-column weekly to-dos list */}
      {weeks.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#171C23] border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-2">
          <BookOpen className="w-7 h-7 text-slate-400 mx-auto" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            No tasks left in this course
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            All scheduled day items have been removed.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {weeks.map(({ week, tasks }) => {
            const weekDone = tasks.filter((t) => t.completed).length;

            return (
              <section key={week} aria-label={`Week ${week}`} className="space-y-2.5">
                <div className="flex items-baseline justify-between px-1">
                  <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    Week {week}
                  </h2>
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {weekDone} of {tasks.length} done
                  </span>
                </div>

                <ul className="rounded-2xl bg-white dark:bg-[#171C23] border border-slate-200/80 dark:border-slate-800/80 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800/80">
                  {tasks.map((task) => {
                    const isToday = task.dueDate === todayKey;
                    const shouldAttachRef = isToday && !assignedTodayRef;
                    if (shouldAttachRef) assignedTodayRef = true;

                    return (
                      <li
                        key={task.id}
                        ref={shouldAttachRef ? todayTaskRef : undefined}
                        data-today-task={isToday ? 'true' : undefined}
                        className={`scroll-mt-20 scroll-mb-24 flex items-stretch transition-colors ${
                          isToday
                            ? 'bg-teal-50/75 dark:bg-teal-950/35 ring-2 ring-inset ring-teal-600/60 dark:ring-teal-400/60'
                            : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleCourseTask(course.id, task.id)}
                          aria-pressed={task.completed}
                          aria-label={
                            task.completed
                              ? `Mark Day ${task.dayNumber}: ${task.title} incomplete`
                              : `Complete Day ${task.dayNumber}: ${task.title}`
                          }
                          className="flex-1 min-w-0 min-h-[60px] px-4 py-3.5 flex items-start gap-3.5 text-left"
                        >
                          <span
                            aria-hidden="true"
                            className={`mt-0.5 w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                              task.completed
                                ? 'bg-teal-700 dark:bg-teal-500 text-white dark:text-slate-950'
                                : isToday
                                  ? 'border-2 border-teal-700 dark:border-teal-400 bg-white/80 dark:bg-slate-900/60'
                                  : 'border-2 border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {task.completed && <Check className="w-4 h-4" strokeWidth={2.5} />}
                          </span>

                          <div className="min-w-0 flex-1 space-y-1">
                            <p
                              className={`text-sm font-medium leading-snug ${
                                task.completed
                                  ? 'line-through text-slate-400 dark:text-slate-500'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              Day {task.dayNumber}: {task.title}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              {isToday && (
                                <>
                                  <span className="font-semibold text-teal-800 dark:text-teal-300">
                                    Today
                                  </span>
                                  <span aria-hidden="true">·</span>
                                </>
                              )}
                              <span>{formatShortDayDate(task.dueDate)}</span>
                              <span aria-hidden="true">·</span>
                              <span>{task.minutes} min</span>
                              {task.completed && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-medium text-teal-700 dark:text-teal-400">
                                    Done
                                  </span>
                                </>
                              )}
                            </p>
                            {task.note && (
                              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed pt-0.5">
                                {task.note}
                              </p>
                            )}
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => deleteCourseTask(course.id, task.id)}
                          aria-label={`Delete Day ${task.dayNumber}: ${task.title}`}
                          className="min-h-[48px] min-w-[48px] self-center mr-1.5 rounded-xl flex items-center justify-center text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 shrink-0 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
