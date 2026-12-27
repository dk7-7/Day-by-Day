import { useMemo, useState } from 'react';
import { Flame, TrendingUp } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import {
  computeHabitStreak,
  computeHeatMap,
  computeOverallStreaks,
  computeWeeklyBars,
  DAY_SHORT,
  logsArrayToMap,
  parseDateKey,
  toDateKey,
  type HeatMapCell,
} from '../../utils/habitLogic';

const HEAT_LEVEL_CLASS: Record<HeatMapCell['level'], string> = {
  0: 'bg-slate-100 dark:bg-slate-800/80',
  1: 'bg-teal-200 dark:bg-teal-900',
  2: 'bg-teal-400 dark:bg-teal-700',
  3: 'bg-teal-600 dark:bg-teal-500',
  4: 'bg-teal-800 dark:bg-teal-300',
};

export function ProgressScreen() {
  const habits = useAppStore((s) => s.habits);
  const logs = useAppStore((s) => s.logs);

  const todayKey = toDateKey();
  const logsByKey = useMemo(() => logsArrayToMap(logs), [logs]);
  const overall = useMemo(
    () => computeOverallStreaks(habits, logsByKey, todayKey),
    [habits, logsByKey, todayKey],
  );
  const weeklyBars = useMemo(
    () => computeWeeklyBars(habits, logsByKey, todayKey),
    [habits, logsByKey, todayKey],
  );
  const heatMap = useMemo(
    () => computeHeatMap(habits, logsByKey, todayKey, 10),
    [habits, logsByKey, todayKey],
  );
  const habitStats = useMemo(
    () =>
      habits
        .filter((h) => !h.archived)
        .map((habit) => ({
          habit,
          ...computeHabitStreak(habit, logsByKey, todayKey),
        })),
    [habits, logsByKey, todayKey],
  );

  const [selectedCell, setSelectedCell] = useState<HeatMapCell | null>(() => {
    const flat = heatMap.flat();
    return flat.find((c) => c.dateKey === todayKey) ?? null;
  });

  if (habits.length === 0) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          Progress
        </h1>
        <div className="rounded-2xl bg-white dark:bg-[#171C23] border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-2">
          <TrendingUp className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-medium text-slate-900 dark:text-white">No history yet</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Add habits and complete a few days to see your streaks, weekly bars, and calendar heat map.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Consistent rhythms over time
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
          Progress
        </h1>
      </div>

      {/* Summary metric row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4" aria-label="Streak metrics">
        <div className="rounded-2xl bg-white dark:bg-[#171C23] border border-slate-200/80 dark:border-slate-800/80 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Current streak</p>
          <p className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
            {overall.current}
            <span className="text-xs font-sans font-normal text-slate-500">days</span>
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#171C23] border border-slate-200/80 dark:border-slate-800/80 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Best streak</p>
          <p className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
            {overall.best}
            <span className="text-xs font-sans font-normal text-slate-500">days</span>
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#171C23] border border-slate-200/80 dark:border-slate-800/80 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Last 7 days</p>
          <p className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-teal-700 dark:text-teal-400">
            {overall.weekRate}%
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#171C23] border border-slate-200/80 dark:border-slate-800/80 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total done</p>
          <p className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-white">
            {overall.totalCompleted}
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Weekly bars */}
        <section
          aria-label="Weekly completion bars"
          className="lg:col-span-6 rounded-2xl bg-white dark:bg-[#171C23] border border-slate-200/80 dark:border-slate-800/80 p-5 flex flex-col justify-between gap-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Weekly completion
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">Last 7 days</span>
          </div>

          <div className="grid grid-cols-7 gap-2 items-end flex-1 min-h-[184px] pt-2">
            {weeklyBars.map((bar) => (
              <div
                key={bar.dateKey}
                className="flex flex-col items-center justify-end gap-1.5 h-full"
              >
                <span className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                  {bar.percent}%
                </span>
                <div className="w-full max-w-[36px] flex-1 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-end overflow-hidden">
                  <div
                    role="img"
                    aria-label={`${bar.label}: ${bar.completed} of ${bar.total} completed (${bar.percent}%)`}
                    className={`w-full rounded-lg transition-all duration-300 ${
                      bar.isToday
                        ? 'bg-teal-700 dark:bg-teal-400'
                        : 'bg-teal-600/80 dark:bg-teal-500/70'
                    }`}
                    style={{ height: `${Math.max(bar.completed > 0 ? 8 : 0, bar.percent)}%` }}
                  />
                </div>
                <span
                  className={`text-xs font-medium ${
                    bar.isToday
                      ? 'text-teal-700 dark:text-teal-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {bar.label}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Calendar heat map */}
        <section
          aria-label="Calendar heat map"
          className="lg:col-span-6 rounded-2xl bg-white dark:bg-[#171C23] border border-slate-200/80 dark:border-slate-800/80 p-5 flex flex-col gap-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Calendar heat map
            </h2>
            <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
              <span>Less</span>
              {([0, 1, 2, 3, 4] as const).map((lvl) => (
                <span
                  key={lvl}
                  className={`w-3 h-3 rounded-[3px] ${HEAT_LEVEL_CLASS[lvl]}`}
                  aria-hidden="true"
                />
              ))}
              <span>More</span>
            </div>
          </div>

          <div className="overflow-x-auto pb-1">
            <div className="inline-flex gap-1.5 items-start">
              <div className="grid grid-rows-7 gap-1.5 pr-1 text-[10px] text-slate-400">
                {DAY_SHORT.map((letter, i) => (
                  <span key={i} className="h-5 sm:h-6 flex items-center justify-center">
                    {letter}
                  </span>
                ))}
              </div>
              {heatMap.map((col, wIdx) => (
                <div key={wIdx} className="grid grid-rows-7 gap-1.5">
                  {col.map((cell) => {
                    const isSelected = selectedCell?.dateKey === cell.dateKey;
                    const readable = parseDateKey(cell.dateKey).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                    });
                    return (
                      <button
                        key={cell.dateKey}
                        type="button"
                        disabled={cell.isFuture}
                        onClick={() => setSelectedCell(cell)}
                        aria-label={
                          cell.isFuture
                            ? `${readable}, upcoming`
                            : `${readable}: ${cell.completed} of ${cell.total} habits completed (${cell.percent}%)`
                        }
                        className={`w-5 h-5 sm:w-6 sm:h-6 rounded-[5px] transition-transform ${
                          cell.isFuture
                            ? 'bg-transparent border border-dashed border-slate-200 dark:border-slate-800 cursor-default'
                            : `${HEAT_LEVEL_CLASS[cell.level]} hover:scale-110`
                        } ${isSelected ? 'ring-2 ring-slate-900 dark:ring-white ring-offset-1 dark:ring-offset-[#171C23]' : ''}`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          {selectedCell && !selectedCell.isFuture && (
            <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums pt-2 border-t border-slate-100 dark:border-slate-800">
              {parseDateKey(selectedCell.dateKey).toLocaleDateString('en-US', {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
              })}
              {' · '}
              {selectedCell.completed} of {selectedCell.total} done ({selectedCell.percent}%)
            </p>
          )}
        </section>
      </div>

      {/* Per-habit streak breakdown */}
      <section
        aria-label="Habit breakdown"
        className="rounded-2xl bg-white dark:bg-[#171C23] border border-slate-200/80 dark:border-slate-800/80 p-5 space-y-4"
      >
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Habit consistency (last 14 days)
        </h2>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {habitStats.map(({ habit, current, best, completionRate14d }) => (
            <div key={habit.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    {habit.name}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    Streak: {current}d · Best: {best}d
                  </p>
                </div>
                <span className="font-mono tabular-nums text-sm font-semibold text-teal-700 dark:text-teal-400 flex items-center gap-1">
                  {current > 0 && <Flame className="w-3.5 h-3.5" aria-hidden="true" />}
                  {completionRate14d}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-teal-700 dark:bg-teal-400 transition-all duration-300"
                  style={{ width: `${completionRate14d}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
