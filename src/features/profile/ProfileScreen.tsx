import { useState } from 'react';
import { signInWithPopup, signOut } from 'firebase/auth';
import {
  Bell,
  ChevronDown,
  ChevronUp,
  Download,
  Footprints,
  LogIn,
  LogOut,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { auth, googleProvider } from '../../db/firebase';
import { useAppStore } from '../../store/useAppStore';
import { formatLogsAsCsv, isTimeInQuietHours } from '../../utils/habitLogic';
import type { LeetCodeCheckResult, TextScale, ThemePreference } from '../../types';
import { ConfirmDialog } from '../../components/ConfirmDialog';

function triggerDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function ProfileScreen() {
  const user = useAppStore((s) => s.user);
  const settings = useAppStore((s) => s.settings);
  const habits = useAppStore((s) => s.habits);
  const logs = useAppStore((s) => s.logs);
  const courses = useAppStore((s) => s.courses);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setTheme = useAppStore((s) => s.setTheme);
  const setTextScale = useAppStore((s) => s.setTextScale);
  const setOnboardingOpen = useAppStore((s) => s.setOnboardingOpen);
  const loadDemoDataLocally = useAppStore((s) => s.loadDemoDataLocally);
  const clearAndDeleteAccountData = useAppStore((s) => s.clearAndDeleteAccountData);
  const showToast = useAppStore((s) => s.showToast);

  const [lcDraft, setLcDraft] = useState(settings.leetcodeUsername);
  const [lcStatus, setLcStatus] = useState<string | null>(null);
  const [lcChecking, setLcChecking] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showStepInfo, setShowStepInfo] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Signed in. Syncing your account...');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in was cancelled or blocked.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    showToast('Signed out.');
  };

  const handleToggleReminders = async () => {
    if (settings.remindersEnabled) {
      updateSettings({ remindersEnabled: false });
      return;
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        showToast('Notification permission declined. Reminders stay muted.');
        return;
      }
    }
    updateSettings({ remindersEnabled: true });
    showToast('Reminders enabled.');
  };

  const handleSaveLeetCode = async () => {
    const clean = lcDraft.trim();
    updateSettings({ leetcodeUsername: clean });
    if (!clean) {
      setLcStatus('Username cleared.');
      return;
    }
    setLcChecking(true);
    setLcStatus(null);
    try {
      const res = await fetch(`/api/leetcode/${encodeURIComponent(clean)}`);
      const data = await res.json();
      if (!res.ok) {
        setLcStatus(data.error || 'Saved username, but profile lookup failed.');
      } else {
        const result = data as LeetCodeCheckResult;
        setLcStatus(
          `Connected · ${result.totalSolved} total solved · ${result.recentAcceptedToday} accepted today`,
        );
      }
    } catch {
      setLcStatus('Saved username locally. Could not reach LeetCode right now.');
    } finally {
      setLcChecking(false);
    }
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      settings,
      habits,
      logs,
      courses,
    };
    triggerDownload(
      `cadence-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(payload, null, 2),
      'application/json',
    );
    showToast('JSON backup downloaded.');
  };

  const handleExportCsv = () => {
    const csv = formatLogsAsCsv(habits, logs);
    triggerDownload(
      `cadence-logs-${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
      'text/csv;charset=utf-8;',
    );
    showToast('CSV log export downloaded.');
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    try {
      await clearAndDeleteAccountData();
      if (user) {
        await signOut(auth);
      }
      setDeleteDialogOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete account data.');
    } finally {
      setDeleting(false);
    }
  };

  const quietCount = habits.filter(
    (h) =>
      settings.quietHoursEnabled &&
      h.reminderEnabled &&
      isTimeInQuietHours(h.reminderTime, settings.quietHoursStart, settings.quietHoursEnd),
  ).length;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Preferences, sync, and data controls
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
          Profile
        </h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* Account & Cloud Sync */}
        <section className="rounded-2xl bg-white dark:bg-[#171C23] border border-slate-200/80 dark:border-slate-800/80 p-5 flex flex-col justify-between gap-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">Account</h2>
          {user ? (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {user.displayName || 'Cadence Member'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {user.email || 'Signed in with Google'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            </div>
          ) : (
            <div className="space-y-3 mt-auto">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Currently saving locally on this device. Sign in with Google to sync habits, logs, and course plans across devices.
              </p>
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="w-full min-h-[48px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium flex items-center justify-center gap-2"
              >
                <LogIn className="w-4 h-4" />
                Sign in with Google
              </button>
              {authError && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {authError}
                </p>
              )}
            </div>
          )}
        </section>

        {/* Appearance: Theme & Scalable Text */}
        <section className="rounded-2xl bg-white dark:bg-[#171C23] border border-slate-200/80 dark:border-slate-800/80 p-5 space-y-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">Appearance</h2>

          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Theme</span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'light', label: 'Light' },
                  { id: 'dark', label: 'Dark' },
                  { id: 'system', label: 'System' },
                ] as Array<{ id: ThemePreference; label: string }>
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTheme(t.id)}
                  aria-pressed={settings.theme === t.id}
                  className={`min-h-[48px] rounded-xl text-xs font-medium transition-colors ${
                    settings.theme === t.id
                      ? 'bg-slate-900 dark:bg-teal-500 text-white dark:text-slate-950'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Text size</span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'standard', label: 'Standard' },
                  { id: 'large', label: 'Large' },
                  { id: 'xlarge', label: 'Extra large' },
                ] as Array<{ id: TextScale; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTextScale(opt.id)}
                  aria-pressed={settings.textScale === opt.id}
                  className={`min-h-[48px] rounded-xl text-xs font-medium transition-colors ${
                    settings.textScale === opt.id
                      ? 'bg-slate-900 dark:bg-teal-500 text-white dark:text-slate-950'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Reminders & Quiet Hours */}
        <section className="rounded-2xl bg-white dark:bg-[#171C23] border border-slate-200/80 dark:border-slate-800/80 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Bell className="w-4 h-4 text-slate-500" />
              Reminders
            </h2>
            <button
              type="button"
              role="switch"
              aria-checked={settings.remindersEnabled}
              onClick={() => void handleToggleReminders()}
              className={`min-h-[44px] px-4 rounded-xl text-xs font-medium transition-colors ${
                settings.remindersEnabled
                  ? 'bg-teal-700 dark:bg-teal-500 text-white dark:text-slate-950'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {settings.remindersEnabled ? 'Enabled' : 'Off'}
            </button>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                Quiet hours
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={settings.quietHoursEnabled}
                onClick={() => updateSettings({ quietHoursEnabled: !settings.quietHoursEnabled })}
                className={`min-h-[40px] px-3 rounded-lg text-xs font-medium ${
                  settings.quietHoursEnabled
                    ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                }`}
              >
                {settings.quietHoursEnabled ? 'On' : 'Off'}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">From</span>
                <input
                  type="time"
                  value={settings.quietHoursStart}
                  disabled={!settings.quietHoursEnabled}
                  onChange={(e) => updateSettings({ quietHoursStart: e.target.value })}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono tabular-nums disabled:opacity-50"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Until</span>
                <input
                  type="time"
                  value={settings.quietHoursEnd}
                  disabled={!settings.quietHoursEnabled}
                  onChange={(e) => updateSettings({ quietHoursEnd: e.target.value })}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono tabular-nums disabled:opacity-50"
                />
              </label>
            </div>
            {quietCount > 0 && (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                {quietCount} habit reminder{quietCount === 1 ? '' : 's'} fall inside quiet hours.
              </p>
            )}
          </div>
        </section>

        {/* LeetCode Username */}
        <section className="rounded-2xl bg-white dark:bg-[#171C23] border border-slate-200/80 dark:border-slate-800/80 p-5 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              LeetCode username
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Used to check accepted submissions directly from Today.
            </p>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={lcDraft}
              onChange={(e) => setLcDraft(e.target.value)}
              maxLength={40}
              placeholder="e.g. your_handle"
              aria-label="LeetCode username"
              className="flex-1 min-w-0 min-h-[48px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
            />
            <button
              type="button"
              disabled={lcChecking}
              onClick={() => void handleSaveLeetCode()}
              className="min-h-[48px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${lcChecking ? 'animate-spin' : ''}`} />
              Save
            </button>
          </div>
          {lcStatus && <p className="text-xs text-slate-600 dark:text-slate-300">{lcStatus}</p>}
        </section>

        {/* Step counting note */}
        <section className="rounded-2xl bg-white dark:bg-[#171C23] border border-slate-200/80 dark:border-slate-800/80 overflow-hidden lg:col-span-2">
          <button
            type="button"
            onClick={() => setShowStepInfo((s) => !s)}
            aria-expanded={showStepInfo}
            className="w-full min-h-[56px] px-5 flex items-center justify-between text-left"
          >
            <span className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Footprints className="w-4 h-4 text-slate-500" />
              Step counting on web vs mobile
            </span>
            {showStepInfo ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
          </button>
          {showStepInfo && (
            <ul className="px-5 pb-5 space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-9 leading-relaxed">
              <li>The web app uses manual step entry because browsers cannot read background pedometers reliably.</li>
              <li>On mobile, live step updates pause when the app moves to the background.</li>
              <li>Android step history requires an active Google Play services recording subscription or Health Connect.</li>
              <li>Testing live Android steps requires a native development build rather than Expo Go.</li>
            </ul>
          )}
        </section>

        {/* Data export & Account deletion */}
        <section className="rounded-2xl bg-white dark:bg-[#171C23] border border-slate-200/80 dark:border-slate-800/80 p-5 space-y-3 lg:col-span-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">Data & account</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <button
              type="button"
              onClick={handleExportJson}
              className="min-h-[48px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[48px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => setOnboardingOpen(true)}
              className="min-h-[48px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-2"
            >
              <SlidersHorizontal className="w-4 h-4" />
              Setup wizard
            </button>
            <button
              type="button"
              onClick={() => setDeleteDialogOpen(true)}
              className="min-h-[48px] px-4 rounded-xl border border-red-200 dark:border-red-900/60 text-sm font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center justify-center gap-2"
            >
              <Trash2 className="w-4 h-4" />
              Delete account
            </button>
          </div>
          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={loadDemoDataLocally}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline min-h-[36px]"
            >
              Restore sample habits & courses
            </button>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={deleteDialogOpen}
        title="Delete all account data?"
        description="This permanently removes your habits, logs, saved courses, and settings from this device and your signed-in cloud account. Export a backup first if you want a copy."
        confirmLabel="Delete everything"
        destructive
        loading={deleting}
        onCancel={() => setDeleteDialogOpen(false)}
        onConfirm={() => void handleDeleteAccount()}
      />
    </div>
  );
}
