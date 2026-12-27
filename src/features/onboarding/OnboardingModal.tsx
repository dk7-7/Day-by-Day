import { useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import type { HabitType } from '../../types';
import { useAppStore } from '../../store/useAppStore';

interface PresetHabit {
  key: string;
  name: string;
  type: HabitType;
  target: number;
  unit: string;
  reminderTime: string;
  selected: boolean;
}

const PRESETS: PresetHabit[] = [
  { key: 'walking', name: 'Walking', type: 'walking', target: 6000, unit: 'steps', reminderTime: '08:00', selected: true },
  { key: 'workout', name: 'Workout', type: 'workout', target: 30, unit: 'min', reminderTime: '18:00', selected: true },
  { key: 'aptitude', name: 'Aptitude', type: 'aptitude', target: 20, unit: 'questions', reminderTime: '10:30', selected: true },
  { key: 'leetcode', name: 'LeetCode', type: 'leetcode', target: 2, unit: 'problems', reminderTime: '20:00', selected: true },
];

export function OnboardingModal() {
  const open = useAppStore((s) => s.onboardingOpen);
  const setOnboardingOpen = useAppStore((s) => s.setOnboardingOpen);
  const applyOnboardingHabits = useAppStore((s) => s.applyOnboardingHabits);

  const [items, setItems] = useState<PresetHabit[]>(PRESETS);
  const [customName, setCustomName] = useState('');
  const [customTarget, setCustomTarget] = useState('15');
  const [customUnit, setCustomUnit] = useState('min');
  const [showCustom, setShowCustom] = useState(false);

  if (!open) return null;

  const toggleItem = (key: string) => {
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, selected: !it.selected } : it)));
  };

  const updateItem = (key: string, patch: Partial<PresetHabit>) => {
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...patch } : it)));
  };

  const addCustom = () => {
    const trimmed = customName.trim();
    if (!trimmed) return;
    setItems((prev) => [
      ...prev,
      {
        key: `custom-${Date.now()}`,
        name: trimmed,
        type: 'custom',
        target: Math.max(1, Number(customTarget) || 1),
        unit: customUnit.trim() || 'times',
        reminderTime: '09:00',
        selected: true,
      },
    ]);
    setCustomName('');
    setShowCustom(false);
  };

  const selectedItems = items.filter((i) => i.selected);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div className="w-full sm:max-w-xl max-h-[92vh] rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#171C23] border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
        <div className="px-5 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0">
          <div>
            <h2 id="onboarding-title" className="text-xl font-bold text-slate-900 dark:text-white">
              Set your daily habits
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Takes under a minute. Notifications are only requested if you enable reminders in Profile.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOnboardingOpen(false)}
            aria-label="Close setup wizard"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-5">
          {/* Suggestion chips */}
          <div className="flex flex-wrap gap-2">
            {items.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => toggleItem(item.key)}
                aria-pressed={item.selected}
                className={`min-h-[44px] px-3.5 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-colors ${
                  item.selected
                    ? 'bg-teal-700 dark:bg-teal-500 text-white dark:text-slate-950'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {item.selected && <Check className="w-3.5 h-3.5" />}
                {item.name}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowCustom((s) => !s)}
              className="min-h-[44px] px-3.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Custom
            </button>
          </div>

          {showCustom && (
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-2">
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="Habit name"
                className="sm:col-span-2 min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#171C23] border border-slate-200 dark:border-slate-700 text-sm"
              />
              <input
                type="number"
                value={customTarget}
                onChange={(e) => setCustomTarget(e.target.value)}
                min={1}
                placeholder="Target"
                className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#171C23] border border-slate-200 dark:border-slate-700 text-sm font-mono tabular-nums"
              />
              <button
                type="button"
                onClick={addCustom}
                className="min-h-[44px] px-3 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-xs font-medium"
              >
                Add
              </button>
            </div>
          )}

          {/* Selected items targets & reminder times */}
          <div className="space-y-2.5">
            {selectedItems.map((item) => (
              <div
                key={item.key}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-3"
              >
                <span className="text-sm font-semibold text-slate-900 dark:text-white min-w-[90px]">
                  {item.name}
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    aria-label={`${item.name} target`}
                    value={item.target}
                    onChange={(e) => updateItem(item.key, { target: Math.max(1, Number(e.target.value) || 1) })}
                    className="w-24 min-h-[44px] px-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono tabular-nums"
                  />
                  <span className="text-xs text-slate-500 dark:text-slate-400 w-16 truncate">
                    {item.unit}
                  </span>
                  <input
                    type="time"
                    aria-label={`${item.name} reminder time`}
                    value={item.reminderTime}
                    onChange={(e) => updateItem(item.key, { reminderTime: e.target.value })}
                    className="min-h-[44px] px-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono tabular-nums"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="p-5 border-t border-slate-100 dark:border-slate-800 shrink-0">
          <button
            type="button"
            disabled={selectedItems.length === 0}
            onClick={() =>
              applyOnboardingHabits(
                selectedItems.map(({ name, type, target, unit, reminderTime }) => ({
                  name,
                  type,
                  target,
                  unit,
                  reminderTime,
                })),
              )
            }
            className="w-full min-h-[48px] rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold disabled:opacity-50"
          >
            Start Today ({selectedItems.length} habits)
          </button>
        </div>
      </div>
    </div>
  );
}
