import React, { useEffect, useRef, useState } from 'react';
import {
  Brain,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Dumbbell,
  Footprints,
  Minus,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  SkipForward,
  Target,
} from 'lucide-react';
import type { Habit, HabitLog, LeetCodeCheckResult } from '../../types';
import { formatNumber, formatTimerSeconds, getLogStatus } from '../../utils/habitLogic';
import { useAppStore } from '../../store/useAppStore';

const TYPE_ICON: Record<Habit['type'], React.ElementType> = {
  walking: Footprints,
  workout: Dumbbell,
  aptitude: Brain,
  leetcode: Code2,
  custom: Target,
};

interface HabitRowProps {
  habit: Habit;
  log?: HabitLog;
  dateKey: string;
}

export function HabitRow({ habit, log, dateKey }: HabitRowProps) {
  const toggleHabitComplete = useAppStore((s) => s.toggleHabitComplete);
  const skipHabit = useAppStore((s) => s.skipHabit);
  const updateHabitValue = useAppStore((s) => s.updateHabitValue);
  const openEditHabit = useAppStore((s) => s.openEditHabit);
  const leetcodeUsername = useAppStore((s) => s.settings.leetcodeUsername);
  const showToast = useAppStore((s) => s.showToast);

  const status = getLogStatus(log);
  const isCompleted = status === 'completed';
  const isSkipped = status === 'skipped';
  const currentValue = log?.value ?? 0;

  const [expanded, setExpanded] = useState(false);
  const [stepDraft, setStepDraft] = useState(String(currentValue || ''));
  const [checkingLc, setCheckingLc] = useState(false);
  const [lcResult, setLcResult] = useState<LeetCodeCheckResult | null>(null);
  const [lcError, setLcError] = useState<string | null>(null);

  // Workout timer state
  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  // Swipe-left to skip state
  const startPoint = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const swipeLocked = useRef<'horizontal' | 'vertical' | null>(null);
  const [dragX, setDragX] = useState(0);

  useEffect(() => {
    setStepDraft(currentValue > 0 ? String(currentValue) : '');
  }, [currentValue]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => setElapsedSec((prev) => prev + 1), 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  const Icon = TYPE_ICON[habit.type] ?? Target;
  const pct = habit.target > 0 ? Math.min(100, Math.round((currentValue / habit.target) * 100)) : 0;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input')) return;
    startPoint.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    swipeLocked.current = null;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!startPoint.current) return;
    const dx = e.clientX - startPoint.current.x;
    const dy = e.clientY - startPoint.current.y;

    if (!swipeLocked.current && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
      if (Math.abs(dx) > Math.abs(dy)) {
        swipeLocked.current = 'horizontal';
        try {
          e.currentTarget.setPointerCapture(startPoint.current.pointerId);
        } catch {
          // Ignore capture errors on synthetic pointer events
        }
      } else {
        swipeLocked.current = 'vertical';
        startPoint.current = null;
        return;
      }
    }

    if (swipeLocked.current === 'horizontal') {
      if (dx < 0) {
        setDragX(Math.max(-108, dx));
      } else {
        setDragX(0);
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!startPoint.current) return;
    const pointerId = startPoint.current.pointerId;
    if (swipeLocked.current === 'horizontal' && dragX <= -64) {
      skipHabit(habit, dateKey);
    }
    try {
      if (e.currentTarget.hasPointerCapture(pointerId)) {
        e.currentTarget.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore capture errors on synthetic pointer events
    }
    startPoint.current = null;
    swipeLocked.current = null;
    setDragX(0);
  };

  const handleCheckLeetCode = async () => {
    const clean = leetcodeUsername.trim();
    if (!clean) {
      setLcError('Add your LeetCode username in Profile to verify solved problems.');
      return;
    }
    setCheckingLc(true);
    setLcError(null);
    try {
      const res = await fetch(`/api/leetcode/${encodeURIComponent(clean)}`);
      const data = await res.json();
      if (!res.ok) {
        setLcError(data.error || 'Could not verify LeetCode profile.');
      } else {
        const result = data as LeetCodeCheckResult;
        setLcResult(result);
        if (result.recentAcceptedToday > 0) {
          updateHabitValue(habit, result.recentAcceptedToday, dateKey);
          showToast(`Found ${result.recentAcceptedToday} accepted problem(s) today.`);
        }
      }
    } catch {
      setLcError('Network issue reaching LeetCode. You can still tick manually.');
    } finally {
      setCheckingLc(false);
    }
  };

  const handleLogTimer = () => {
    setTimerRunning(false);
    const addedMinutes = Math.max(1, Math.round(elapsedSec / 60));
    updateHabitValue(habit, currentValue + addedMinutes, dateKey);
    setElapsedSec(0);
    showToast(`Logged ${addedMinutes} min for ${habit.name}.`);
  };

  return (
    <div className="relative rounded-2xl overflow-hidden bg-amber-50 dark:bg-amber-950/30">
      {/* Revealed swipe background */}
      <div
        aria-hidden="true"
        className={`absolute inset-y-0 right-0 w-28 flex items-center justify-center text-xs font-semibold gap-1.5 transition-colors ${
          dragX <= -64
            ? 'bg-amber-500 text-white'
            : 'text-amber-800 dark:text-amber-300'
        }`}
      >
        <SkipForward className="w-4 h-4" />
        <span>Skip</span>
      </div>

      {/* Foreground row */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{ transform: `translateX(${dragX}px)` }}
        className={`relative rounded-2xl bg-white dark:bg-[#171C23] border touch-pan-y select-none transition-colors ${
          isCompleted
            ? 'border-teal-200 dark:border-teal-900/70'
            : isSkipped
              ? 'border-amber-200 dark:border-amber-900/60'
              : 'border-slate-200/80 dark:border-slate-800/80'
        } ${dragX === 0 ? 'transition-transform duration-150' : ''}`}
      >
        <div className="p-3.5 sm:p-4 flex items-center gap-3">
          {/* Primary one-tap completion button (>=48px touch hitbox) */}
          <button
            type="button"
            onClick={() => toggleHabitComplete(habit, dateKey)}
            aria-label={
              isCompleted
                ? `Mark ${habit.name} as not completed`
                : `Complete ${habit.name}`
            }
            aria-pressed={isCompleted}
            className={`min-h-[48px] min-w-[48px] rounded-xl flex items-center justify-center shrink-0 transition-colors ${
              isCompleted
                ? 'bg-teal-700 dark:bg-teal-500 text-white dark:text-slate-950'
                : isSkipped
                  ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 hover:bg-teal-50 dark:hover:bg-teal-950/50'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-teal-50 dark:hover:bg-teal-950/50 hover:text-teal-700 dark:hover:text-teal-300'
            }`}
          >
            {isCompleted ? (
              <Check className="w-5 h-5" strokeWidth={2.6} />
            ) : isSkipped ? (
              <SkipForward className="w-5 h-5" />
            ) : (
              <Icon className="w-5 h-5" />
            )}
          </button>

          {/* Habit title & unboxed metadata */}
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className="flex-1 min-w-0 text-left py-1 space-y-0.5"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`text-[15px] font-semibold truncate ${
                  isCompleted
                    ? 'text-slate-500 dark:text-slate-400 line-through'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {habit.name}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums leading-snug">
              {currentValue > 0 && !isSkipped
                ? `${formatNumber(currentValue)} / ${formatNumber(habit.target)} ${habit.unit}`
                : `${formatNumber(habit.target)} ${habit.unit}`}
              <span aria-hidden="true"> · </span>
              <span>
                {isCompleted
                  ? 'Done'
                  : isSkipped
                    ? 'Skipped'
                    : status === 'partial'
                      ? `${pct}%`
                      : habit.reminderEnabled
                        ? habit.reminderTime
                        : 'Pending'}
              </span>
            </p>
            {!isCompleted && !isSkipped && status === 'partial' && (
              <div className="h-1.5 w-full max-w-[180px] rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mt-1.5">
                <div
                  className="h-full bg-teal-600 dark:bg-teal-400 transition-all duration-200"
                  style={{ width: `${pct}%` }}
                />
              </div>
            )}
          </button>

          {/* Right action buttons (explicit accessible Skip + Expand controls >=48dp) */}
          <div className="flex items-center shrink-0">
            {!isCompleted && !isSkipped && (
              <button
                type="button"
                onClick={() => skipHabit(habit, dateKey)}
                aria-label={`Skip ${habit.name}`}
                title="Skip today (or swipe left)"
                className="min-h-[48px] min-w-[48px] rounded-xl flex items-center justify-center text-slate-400 hover:text-amber-700 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-label={expanded ? `Collapse ${habit.name} controls` : `Track ${habit.name} details`}
              aria-expanded={expanded}
              className="min-h-[48px] min-w-[48px] rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Expanded habit-specific tracker controls */}
        {expanded && (
          <div className="px-4 pb-4 pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-3">
            {habit.type === 'walking' && (
              <div className="space-y-2.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Manual step entry (live phone pedometer requires a native Android/iOS build).
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={200000}
                    inputMode="numeric"
                    value={stepDraft}
                    onChange={(e) => setStepDraft(e.target.value)}
                    aria-label={`${habit.name} steps`}
                    placeholder="Enter steps"
                    className="flex-1 min-w-[120px] min-h-[48px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => updateHabitValue(habit, Number(stepDraft) || 0, dateKey)}
                    className="min-h-[48px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium whitespace-nowrap"
                  >
                    Save steps
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {[500, 1000, 2000].map((inc) => (
                    <button
                      key={inc}
                      type="button"
                      onClick={() => updateHabitValue(habit, currentValue + inc, dateKey)}
                      className="min-h-[48px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      +{formatNumber(inc)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {habit.type === 'workout' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-white">
                    {formatTimerSeconds(elapsedSec)}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTimerRunning((r) => !r)}
                      className="min-h-[48px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium flex items-center gap-2 whitespace-nowrap"
                    >
                      {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      {timerRunning ? 'Pause' : 'Start timer'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTimerRunning(false);
                        setElapsedSec(0);
                      }}
                      aria-label="Reset workout timer"
                      className="min-h-[48px] min-w-[48px] rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {elapsedSec > 0 && (
                    <button
                      type="button"
                      onClick={handleLogTimer}
                      className="min-h-[48px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium"
                    >
                      Log {Math.max(1, Math.round(elapsedSec / 60))} min
                    </button>
                  )}
                  {[10, 15, 30].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => updateHabitValue(habit, currentValue + m, dateKey)}
                      className="min-h-[48px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      +{m} min
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(habit.type === 'aptitude' || habit.type === 'custom') && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateHabitValue(habit, Math.max(0, currentValue - 1), dateKey)}
                    aria-label={`Decrease ${habit.name} by 1`}
                    className="min-h-[48px] min-w-[48px] rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="min-w-[84px] text-center font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-white">
                    {formatNumber(currentValue)} / {formatNumber(habit.target)}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateHabitValue(habit, currentValue + 1, dateKey)}
                    aria-label={`Increase ${habit.name} by 1`}
                    className="min-h-[48px] min-w-[48px] rounded-xl bg-teal-700 hover:bg-teal-800 text-white flex items-center justify-center"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => updateHabitValue(habit, currentValue + 5, dateKey)}
                  className="min-h-[48px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  +5 {habit.unit}
                </button>
              </div>
            )}

            {habit.type === 'leetcode' && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateHabitValue(habit, currentValue + 1, dateKey)}
                    className="min-h-[48px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium"
                  >
                    +1 problem
                  </button>
                  <button
                    type="button"
                    onClick={handleCheckLeetCode}
                    disabled={checkingLc}
                    className="min-h-[48px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 disabled:opacity-60"
                  >
                    <RefreshCw className={`w-4 h-4 ${checkingLc ? 'animate-spin' : ''}`} />
                    {checkingLc ? 'Checking...' : 'Check username'}
                  </button>
                </div>
                {lcError && <p className="text-xs text-amber-700 dark:text-amber-400">{lcError}</p>}
                {lcResult && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                    {lcResult.username}: {lcResult.recentAcceptedToday} accepted today · {lcResult.totalSolved} total solved
                  </p>
                )}
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800/80">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Reminder: {habit.reminderEnabled ? habit.reminderTime : 'Off'}
              </span>
              <button
                type="button"
                onClick={() => openEditHabit(habit)}
                className="min-h-[48px] px-3.5 rounded-xl text-xs font-medium text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40 flex items-center gap-1.5"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit habit
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
