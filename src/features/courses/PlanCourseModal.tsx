import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Loader2, Sparkles, X } from 'lucide-react';
import type { CourseLevel, CoursePlanDraft } from '../../types';
import { toDateKey } from '../../utils/habitLogic';
import { useAppStore } from '../../store/useAppStore';
import { PlanPreviewView } from './PlanPreviewView';

export function PlanCourseModal() {
  const open = useAppStore((s) => s.planCourseOpen);
  const setPlanCourseOpen = useAppStore((s) => s.setPlanCourseOpen);
  const planDraft = useAppStore((s) => s.planDraft);
  const setPlanDraft = useAppStore((s) => s.setPlanDraft);
  const saveCourse = useAppStore((s) => s.saveCourse);

  const [title, setTitle] = useState('');
  const [days, setDays] = useState('14');
  const [minutesPerDay, setMinutesPerDay] = useState('45');
  const [level, setLevel] = useState<CourseLevel>('intermediate');
  const [startDate, setStartDate] = useState(toDateKey());
  const [formError, setFormError] = useState<string | null>(null);

  const planMutation = useMutation({
    mutationFn: async (params: {
      title: string;
      days: number;
      minutesPerDay: number;
      level: CourseLevel;
      startDate: string;
      feedback?: string;
    }): Promise<CoursePlanDraft> => {
      const res = await fetch('/api/courses/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not generate course plan.');
      }
      return data as CoursePlanDraft;
    },
    onSuccess: (draft) => {
      setPlanDraft(draft);
      setFormError(null);
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : 'Failed to generate plan.');
    },
  });

  if (!open) return null;

  const handleClose = () => {
    setPlanCourseOpen(false);
    setPlanDraft(null);
    setFormError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    const dayNum = Math.floor(Number(days));
    const minNum = Math.floor(Number(minutesPerDay));
    if (!cleanTitle) {
      setFormError('Enter a course name to plan.');
      return;
    }
    if (!Number.isFinite(dayNum) || dayNum < 1 || dayNum > 60) {
      setFormError('Choose between 1 and 60 days.');
      return;
    }
    if (!Number.isFinite(minNum) || minNum < 5 || minNum > 360) {
      setFormError('Enter between 5 and 360 minutes per day.');
      return;
    }
    setFormError(null);
    planMutation.mutate({ title: cleanTitle, days: dayNum, minutesPerDay: minNum, level, startDate });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="plan-course-title"
    >
      <div className="w-full sm:max-w-2xl max-h-[92vh] rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#171C23] border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
        <div className="px-5 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
          <h2 id="plan-course-title" className="text-lg font-semibold text-slate-900 dark:text-white">
            {planDraft ? 'Plan preview' : 'Plan a course'}
          </h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close course planner"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {planDraft ? (
          <PlanPreviewView
            draft={planDraft}
            regenerating={planMutation.isPending}
            error={formError}
            onUpdateDraft={(next) => setPlanDraft(next)}
            onRegenerate={(feedback) => {
              setFormError(null);
              planMutation.mutate({
                title: planDraft.title,
                days: Number(days) || planDraft.totalDays,
                minutesPerDay: planDraft.minutesPerDay,
                level: planDraft.level,
                startDate: planDraft.startDate,
                feedback,
              });
            }}
            onSave={saveCourse}
            onCancel={() => setPlanDraft(null)}
          />
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-5 overflow-y-auto">
            <div className="space-y-1.5">
              <label htmlFor="course-title-input" className="text-xs font-medium text-slate-600 dark:text-slate-300">
                What do you want to learn?
              </label>
              <input
                id="course-title-input"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={100}
                placeholder="e.g. SQL & Database Indexing, TypeScript Patterns"
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="course-days-input" className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Days
                </label>
                <input
                  id="course-days-input"
                  type="number"
                  min={1}
                  max={60}
                  inputMode="numeric"
                  value={days}
                  onChange={(e) => setDays(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="course-minutes-input" className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Minutes per day
                </label>
                <input
                  id="course-minutes-input"
                  type="number"
                  min={5}
                  max={360}
                  inputMode="numeric"
                  value={minutesPerDay}
                  onChange={(e) => setMinutesPerDay(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Level</span>
              <div className="grid grid-cols-3 gap-2">
                {(['beginner', 'intermediate', 'advanced'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setLevel(lvl)}
                    aria-pressed={level === lvl}
                    className={`min-h-[48px] rounded-xl text-xs font-medium capitalize transition-colors ${
                      level === lvl
                        ? 'bg-teal-700 dark:bg-teal-500 text-white dark:text-slate-950'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="course-start-date" className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Start date
              </label>
              <input
                id="course-start-date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono tabular-nums"
              />
            </div>

            {formError && (
              <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                {formError}
              </p>
            )}

            <button
              type="submit"
              disabled={planMutation.isPending}
              className="w-full min-h-[48px] rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {planMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Building your plan...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Generate preview
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
