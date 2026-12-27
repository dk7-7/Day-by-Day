import { useState } from 'react';
import { ChevronDown, ChevronRight, Pencil, RefreshCw, Save, Trash2, X } from 'lucide-react';
import type { Course, CoursePlanDraft, CourseTask } from '../../types';
import { groupTasksByWeek } from '../../utils/habitLogic';

interface PlanPreviewViewProps {
  draft: CoursePlanDraft;
  regenerating: boolean;
  error: string | null;
  onUpdateDraft: (next: CoursePlanDraft) => void;
  onRegenerate: (feedback: string) => void;
  onSave: (course: Course) => void;
  onCancel: () => void;
}

export function PlanPreviewView({
  draft,
  regenerating,
  error,
  onUpdateDraft,
  onRegenerate,
  onSave,
  onCancel,
}: PlanPreviewViewProps) {
  const weeks = groupTasksByWeek(draft.tasks);
  const [openWeeks, setOpenWeeks] = useState<Record<number, boolean>>(() => {
    const map: Record<number, boolean> = {};
    for (const w of weeks) map[w.week] = true;
    return map;
  });
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');

  const toggleWeek = (week: number) => {
    setOpenWeeks((prev) => ({ ...prev, [week]: !prev[week] }));
  };

  const updateTask = (taskId: string, patch: Partial<CourseTask>) => {
    onUpdateDraft({
      ...draft,
      tasks: draft.tasks.map((t) => (t.id === taskId ? { ...t, ...patch } : t)),
    });
  };

  const deleteTask = (taskId: string) => {
    const filtered = draft.tasks.filter((t) => t.id !== taskId);
    const reindexed = filtered.map((t, idx) => ({
      ...t,
      dayNumber: idx + 1,
      weekNumber: Math.ceil((idx + 1) / 7),
    }));
    onUpdateDraft({
      ...draft,
      totalDays: reindexed.length,
      tasks: reindexed,
    });
  };

  const handleSave = () => {
    const nowIso = new Date().toISOString();
    const course: Course = {
      id: `course-${Date.now().toString(36)}`,
      ownerId: 'local',
      title: draft.title.trim(),
      level: draft.level,
      totalDays: draft.tasks.length,
      minutesPerDay: draft.minutesPerDay,
      startDate: draft.startDate,
      tasks: draft.tasks,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    onSave(course);
  };

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="p-5 overflow-y-auto flex-1 space-y-5">
        <div className="space-y-1">
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">{draft.title}</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            <span className="capitalize">{draft.level}</span> · {draft.tasks.length} days · {draft.minutesPerDay} min/day · Starts {draft.startDate}
          </p>
        </div>

        {/* Regenerate controls */}
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="Optional adjustment (e.g. more hands-on projects)"
            maxLength={200}
            className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
          />
          <button
            type="button"
            disabled={regenerating}
            onClick={() => onRegenerate(feedback)}
            className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${regenerating ? 'animate-spin' : ''}`} />
            {regenerating ? 'Regenerating...' : 'Regenerate'}
          </button>
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
            {error}
          </p>
        )}

        {/* Collapsible weeks */}
        <div className="space-y-3">
          {weeks.map(({ week, tasks }) => {
            const isOpen = openWeeks[week] ?? true;
            return (
              <div
                key={week}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => toggleWeek(week)}
                  aria-expanded={isOpen}
                  className="w-full min-h-[48px] px-4 flex items-center justify-between bg-slate-50 dark:bg-slate-900/70 text-left"
                >
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    Week {week}
                  </span>
                  <span className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {tasks.length} {tasks.length === 1 ? 'day' : 'days'}
                    {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                  </span>
                </button>

                {isOpen && (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {tasks.map((task) => {
                      const isEditing = editingTaskId === task.id;
                      return (
                        <li key={task.id} className="p-3.5 bg-white dark:bg-[#171C23]">
                          {isEditing ? (
                            <div className="space-y-2.5">
                              <input
                                type="text"
                                value={task.title}
                                maxLength={120}
                                onChange={(e) => updateTask(task.id, { title: e.target.value })}
                                aria-label={`Day ${task.dayNumber} title`}
                                className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
                              />
                              <div className="flex gap-2">
                                <input
                                  type="text"
                                  value={task.note}
                                  maxLength={280}
                                  placeholder="Focus note"
                                  onChange={(e) => updateTask(task.id, { note: e.target.value })}
                                  aria-label={`Day ${task.dayNumber} note`}
                                  className="flex-1 min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                                />
                                <input
                                  type="number"
                                  min={5}
                                  max={360}
                                  value={task.minutes}
                                  onChange={(e) =>
                                    updateTask(task.id, {
                                      minutes: Math.max(5, Number(e.target.value) || 30),
                                    })
                                  }
                                  aria-label={`Day ${task.dayNumber} minutes`}
                                  className="w-20 min-h-[44px] px-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono tabular-nums"
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => setEditingTaskId(null)}
                                className="min-h-[40px] px-3 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-medium"
                              >
                                Done editing
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 space-y-0.5">
                                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                                  Day {task.dayNumber}: {task.title}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                  {task.dueDate} · {task.minutes} min
                                  {task.note ? ` · ${task.note}` : ''}
                                </p>
                              </div>
                              <div className="flex items-center shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setEditingTaskId(task.id)}
                                  aria-label={`Edit Day ${task.dayNumber}`}
                                  className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteTask(task.id)}
                                  aria-label={`Delete Day ${task.dayNumber}`}
                                  className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Sticky save bar */}
      <div className="p-4 sm:p-5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2.5 shrink-0 bg-white dark:bg-[#171C23]">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[48px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
        >
          <X className="w-4 h-4" />
          Back
        </button>
        <button
          type="button"
          disabled={draft.tasks.length === 0 || regenerating}
          onClick={handleSave}
          className="flex-1 min-h-[48px] px-5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          Save course ({draft.tasks.length} days)
        </button>
      </div>
    </div>
  );
}
