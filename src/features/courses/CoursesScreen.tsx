import { useState } from 'react';
import { BookOpen, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { computeCourseProgress } from '../../utils/habitLogic';
import { getPathForRoute } from '../../utils/routing';
import { ConfirmDialog } from '../../components/ConfirmDialog';

export function CoursesScreen() {
  const courses = useAppStore((s) => s.courses);
  const setPlanCourseOpen = useAppStore((s) => s.setPlanCourseOpen);
  const openCourseDetail = useAppStore((s) => s.openCourseDetail);
  const deleteCourse = useAppStore((s) => s.deleteCourse);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
            {courses.length} {courses.length === 1 ? 'course' : 'courses'} saved
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
            Courses
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setPlanCourseOpen(true)}
          className="min-h-[48px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-medium flex items-center gap-2 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Plan a course
        </button>
      </div>

      {courses.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#171C23] border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-3">
          <BookOpen className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            No saved courses yet
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            Enter a topic, days, and daily minutes to generate a structured day-by-day checklist you can review before saving.
          </p>
          <button
            type="button"
            onClick={() => setPlanCourseOpen(true)}
            className="min-h-[48px] px-5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium inline-flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            Plan your first course
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
          {courses.map((course) => {
            const prog = computeCourseProgress(course);
            const showImage = Boolean(course.coverUrl) && !failedImages[course.id];
            const href = getPathForRoute('courses', course.id);

            return (
              <article
                key={course.id}
                className="relative group flex flex-col rounded-2xl bg-white dark:bg-[#171C23] border border-slate-200/80 dark:border-slate-800/80 hover:border-teal-600/50 dark:hover:border-teal-400/50 transition-colors overflow-hidden"
              >
                {/* Cover media with resilient CSS fallback */}
                <div className="relative h-36 shrink-0 bg-gradient-to-br from-slate-100 via-teal-50/70 to-slate-200/80 dark:from-slate-800 dark:via-teal-950/50 dark:to-slate-900 overflow-hidden">
                  {showImage ? (
                    <img
                      src={course.coverUrl}
                      alt={`${course.title} cover`}
                      referrerPolicy="no-referrer"
                      onError={() => setFailedImages((prev) => ({ ...prev, [course.id]: true }))}
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-teal-800/40 dark:text-teal-300/30">
                      <BookOpen className="w-10 h-10" />
                    </div>
                  )}
                </div>

                <div className="flex-1 flex flex-col p-5 gap-4">
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-lg font-semibold text-slate-900 dark:text-white leading-snug">
                        {course.title}
                      </h2>
                      <span className="font-mono tabular-nums text-sm font-semibold text-teal-700 dark:text-teal-400 shrink-0">
                        {prog.percent}%
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <span className="capitalize">{course.level}</span> · {prog.completed}/{prog.total} done · {course.minutesPerDay} min/day
                    </p>
                  </div>

                  {/* Progress bar */}
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-teal-700 dark:bg-teal-400 transition-all duration-300"
                      style={{ width: `${prog.percent}%` }}
                    />
                  </div>

                  {/* Next task preview */}
                  <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {prog.nextTask ? (
                      <>
                        <span className="font-medium text-slate-900 dark:text-white">Next task: </span>
                        Day {prog.nextTask.dayNumber} — {prog.nextTask.title}
                      </>
                    ) : (
                      <span className="font-medium text-teal-700 dark:text-teal-400">
                        All tasks complete
                      </span>
                    )}
                  </div>

                  {/* Card footer: full-card link + isolated delete action */}
                  <div className="mt-auto flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                    <a
                      href={href}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                          return;
                        }
                        e.preventDefault();
                        openCourseDetail(course.id);
                      }}
                      className="min-h-[48px] px-2 -ml-2 rounded-xl text-sm font-medium text-teal-700 dark:text-teal-400 group-hover:text-teal-800 dark:group-hover:text-teal-300 flex items-center gap-1 after:absolute after:inset-0 after:content-['']"
                    >
                      View to-dos
                      <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(course.id)}
                      aria-label={`Delete course ${course.title}`}
                      className="relative z-10 min-h-[48px] min-w-[48px] -mr-2 rounded-xl flex items-center justify-center text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteId)}
        title="Delete this course?"
        description="All tasks and progress inside this course will be removed."
        confirmLabel="Delete course"
        destructive
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={() => {
          if (confirmDeleteId) deleteCourse(confirmDeleteId);
          setConfirmDeleteId(null);
        }}
      />
    </div>
  );
}
