import type { DailyProgressSummary } from '../../utils/habitLogic';

interface HabitProgressRingProps {
  summary: DailyProgressSummary;
  dateLabel: string;
}

export function HabitProgressRing({ summary, dateLabel }: HabitProgressRingProps) {
  const size = 148;
  const stroke = 12;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, summary.percent));
  const offset = circumference * (1 - clamped / 100);

  return (
    <section
      aria-label={`${dateLabel} progress`}
      className="rounded-2xl bg-white dark:bg-[#171C23] border border-slate-200/80 dark:border-slate-800/80 p-4 sm:p-6 flex items-center gap-4 sm:gap-6"
    >
      <div className="relative shrink-0 w-[116px] h-[116px] sm:w-[148px] sm:h-[148px]">
        <svg
          width="100%"
          height="100%"
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90"
          role="img"
          aria-label={`${clamped}% complete`}
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            className="stroke-slate-100 dark:stroke-slate-800"
            strokeWidth={stroke}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            className="stroke-teal-700 dark:stroke-teal-400 transition-[stroke-dashoffset] duration-300 ease-out"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-slate-900 dark:text-white leading-none">
            {clamped}%
          </span>
          <span className="mt-1 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.completed} of {summary.effectiveTotal}
          </span>
        </div>
      </div>

      <div className="min-w-0 space-y-2.5 flex-1">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{dateLabel}</p>
          <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 dark:text-white leading-snug text-balance">
            {summary.total === 0
              ? 'Open day'
              : summary.pending === 0 && summary.completed > 0
                ? 'All caught up'
                : `${summary.pending} left to complete`}
          </h2>
        </div>

        <dl className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] sm:text-xs">
          <div>
            <dt className="text-slate-500 dark:text-slate-400">Done</dt>
            <dd className="font-mono tabular-nums text-base font-semibold text-teal-700 dark:text-teal-400 mt-0.5">
              {summary.completed}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500 dark:text-slate-400">Skip</dt>
            <dd className="font-mono tabular-nums text-base font-semibold text-amber-700 dark:text-amber-400 mt-0.5">
              {summary.skipped}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500 dark:text-slate-400">Left</dt>
            <dd className="font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
              {summary.pending}
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
