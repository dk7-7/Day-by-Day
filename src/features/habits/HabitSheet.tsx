import React, { useEffect, useState } from 'react';
import { Delete, Trash2, X } from 'lucide-react';
import type { Habit, HabitType } from '../../types';
import { DAY_SHORT, validateHabitInput } from '../../utils/habitLogic';
import { useAppStore } from '../../store/useAppStore';

const HABIT_TYPE_OPTIONS: Array<{ type: HabitType; label: string; unit: string; defaultTarget: number }> = [
  { type: 'walking', label: 'Walking', unit: 'steps', defaultTarget: 6000 },
  { type: 'workout', label: 'Workout', unit: 'min', defaultTarget: 30 },
  { type: 'aptitude', label: 'Aptitude', unit: 'questions', defaultTarget: 20 },
  { type: 'leetcode', label: 'LeetCode', unit: 'problems', defaultTarget: 2 },
  { type: 'custom', label: 'Custom', unit: 'times', defaultTarget: 1 },
];

const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'back'] as const;

export function HabitSheet() {
  const open = useAppStore((s) => s.habitSheetOpen);
  const editingHabit = useAppStore((s) => s.editingHabit);
  const closeHabitSheet = useAppStore((s) => s.closeHabitSheet);
  const saveHabit = useAppStore((s) => s.saveHabit);
  const deleteHabit = useAppStore((s) => s.deleteHabit);

  const [name, setName] = useState('');
  const [type, setType] = useState<HabitType>('custom');
  const [targetStr, setTargetStr] = useState('1');
  const [unit, setUnit] = useState('times');
  const [repeatDays, setRepeatDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [reminderTime, setReminderTime] = useState('08:00');
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [showKeypad, setShowKeypad] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingHabit) {
      setName(editingHabit.name);
      setType(editingHabit.type);
      setTargetStr(String(editingHabit.target));
      setUnit(editingHabit.unit);
      setRepeatDays(editingHabit.repeatDays);
      setReminderTime(editingHabit.reminderTime);
      setReminderEnabled(editingHabit.reminderEnabled);
    } else {
      setName('');
      setType('walking');
      setTargetStr('6000');
      setUnit('steps');
      setRepeatDays([0, 1, 2, 3, 4, 5, 6]);
      setReminderTime('08:00');
      setReminderEnabled(true);
    }
    setError(null);
    setShowKeypad(false);
  }, [open, editingHabit]);

  if (!open) return null;

  const handleSelectType = (nextType: HabitType) => {
    setType(nextType);
    const meta = HABIT_TYPE_OPTIONS.find((o) => o.type === nextType);
    if (meta && !editingHabit) {
      setUnit(meta.unit);
      setTargetStr(String(meta.defaultTarget));
      if (!name.trim() && nextType !== 'custom') {
        setName(meta.label);
      }
    }
  };

  const toggleDay = (dayIdx: number) => {
    setRepeatDays((prev) =>
      prev.includes(dayIdx) ? prev.filter((d) => d !== dayIdx) : [...prev, dayIdx].sort((a, b) => a - b),
    );
  };

  const pressKey = (key: (typeof KEYPAD_KEYS)[number]) => {
    setTargetStr((prev) => {
      if (key === 'back') return prev.length > 1 ? prev.slice(0, -1) : '0';
      const cleaned = prev === '0' ? '' : prev;
      const next = `${cleaned}${key}`;
      return next.length > 6 ? prev : next;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetNum = Math.floor(Number(targetStr));
    const validationError = validateHabitInput({
      name,
      target: targetNum,
      unit,
      repeatDays,
      reminderTime,
    });
    if (validationError) {
      setError(validationError);
      return;
    }

    const habit: Habit = {
      id: editingHabit?.id ?? `habit-${type}-${Date.now().toString(36)}`,
      ownerId: editingHabit?.ownerId ?? 'local',
      name: name.trim(),
      type,
      target: targetNum,
      unit: unit.trim(),
      repeatDays,
      reminderTime,
      reminderEnabled,
      createdAt: editingHabit?.createdAt ?? new Date().toISOString(),
    };
    saveHabit(habit);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="habit-sheet-title"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#171C23] border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
        {/* Grab handle & header */}
        <div className="px-5 pt-3 pb-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 sm:hidden" />
          <div className="flex items-center justify-between">
            <h2 id="habit-sheet-title" className="text-lg font-semibold text-slate-900 dark:text-white">
              {editingHabit ? 'Edit habit' : 'Add habit'}
            </h2>
            <button
              type="button"
              onClick={closeHabitSheet}
              aria-label="Close habit sheet"
              className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto flex-1 p-5 space-y-5">
          {/* Type selector */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Type</span>
            <div className="flex flex-wrap gap-2">
              {HABIT_TYPE_OPTIONS.map((opt) => (
                <button
                  key={opt.type}
                  type="button"
                  onClick={() => handleSelectType(opt.type)}
                  className={`min-h-[44px] px-3.5 rounded-xl text-xs font-medium transition-colors ${
                    type === opt.type
                      ? 'bg-teal-700 dark:bg-teal-500 text-white dark:text-slate-950'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Name */}
          <div className="space-y-1.5">
            <label htmlFor="habit-name" className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Habit name
            </label>
            <input
              id="habit-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Morning walk"
              maxLength={80}
              className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Target + Unit with built-in thumb numeric keypad */}
          <div className="space-y-2">
            <div className="grid grid-cols-5 gap-3">
              <div className="col-span-3 space-y-1.5">
                <label htmlFor="habit-target" className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Daily target
                </label>
                <div className="flex gap-2">
                  <input
                    id="habit-target"
                    type="text"
                    inputMode="numeric"
                    value={targetStr}
                    onChange={(e) => setTargetStr(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    onFocus={() => setShowKeypad(true)}
                    className="flex-1 min-w-0 min-h-[48px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKeypad((prev) => !prev)}
                    className="min-h-[48px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap"
                  >
                    {showKeypad ? 'Hide pad' : 'Keypad'}
                  </button>
                </div>
              </div>
              <div className="col-span-2 space-y-1.5">
                <label htmlFor="habit-unit" className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Unit
                </label>
                <input
                  id="habit-unit"
                  type="text"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  maxLength={24}
                  placeholder="steps"
                  className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {showKeypad && (
              <div className="grid grid-cols-3 gap-2 p-2.5 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                {KEYPAD_KEYS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => pressKey(key)}
                    aria-label={key === 'back' ? 'Backspace' : `Digit ${key}`}
                    className="min-h-[48px] rounded-xl bg-white dark:bg-[#171C23] border border-slate-200/80 dark:border-slate-800 font-mono text-base font-semibold text-slate-900 dark:text-white flex items-center justify-center active:scale-95 transition-transform"
                  >
                    {key === 'back' ? <Delete className="w-5 h-5" /> : key}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Repeat days */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Repeat days</span>
            <div className="grid grid-cols-7 gap-1.5">
              {DAY_SHORT.map((letter, idx) => {
                const active = repeatDays.includes(idx);
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => toggleDay(idx)}
                    aria-pressed={active}
                    aria-label={`Toggle ${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][idx]}`}
                    className={`min-h-[48px] rounded-xl text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-slate-900 dark:bg-teal-500 text-white dark:text-slate-950'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {letter}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Reminder */}
          <div className="flex items-center justify-between gap-3 pt-1">
            <label htmlFor="habit-reminder" className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Daily reminder time
            </label>
            <div className="flex items-center gap-2">
              <input
                id="habit-reminder"
                type="time"
                value={reminderTime}
                onChange={(e) => setReminderTime(e.target.value)}
                disabled={!reminderEnabled}
                className="min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 disabled:opacity-50"
              />
              <button
                type="button"
                role="switch"
                aria-checked={reminderEnabled}
                aria-label="Enable reminder for this habit"
                onClick={() => setReminderEnabled((r) => !r)}
                className={`min-h-[44px] px-3 rounded-xl text-xs font-medium ${
                  reminderEnabled
                    ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-800'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                }`}
              >
                {reminderEnabled ? 'On' : 'Off'}
              </button>
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {error}
            </p>
          )}

          {/* Action footer inside form */}
          <div className="pt-2 flex flex-col gap-2.5">
            <button
              type="submit"
              className="w-full min-h-[48px] rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-semibold transition-colors"
            >
              {editingHabit ? 'Save changes' : 'Add habit'}
            </button>
            {editingHabit && (
              <button
                type="button"
                onClick={() => deleteHabit(editingHabit.id)}
                className="w-full min-h-[48px] rounded-xl border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 text-sm font-medium flex items-center justify-center gap-2 hover:bg-red-50 dark:hover:bg-red-950/30"
              >
                <Trash2 className="w-4 h-4" />
                Delete habit
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
