import { useEffect, useState } from 'react';
import { Undo2, X } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

export function UndoToast() {
  const undoAction = useAppStore((s) => s.undoAction);
  const clearUndo = useAppStore((s) => s.clearUndo);
  const toastMessage = useAppStore((s) => s.toastMessage);
  const addMenuOpen = useAppStore((s) => s.addMenuOpen);
  const [secondsLeft, setSecondsLeft] = useState(5);
  const [progress, setProgress] = useState(1);

  useEffect(() => {
    if (!undoAction) return;
    const update = () => {
      const msLeft = Math.max(0, undoAction.expiresAt - Date.now());
      setSecondsLeft(Math.ceil(msLeft / 1000));
      setProgress(Math.min(1, msLeft / 5000));
    };
    update();
    const id = setInterval(update, 100);
    return () => clearInterval(id);
  }, [undoAction]);

  if (undoAction) {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`${addMenuOpen ? 'hidden lg:block' : ''} fixed bottom-[148px] lg:bottom-6 left-4 right-4 lg:left-auto lg:right-8 lg:w-[390px] z-40 rounded-2xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 overflow-hidden border border-slate-700 dark:border-slate-300 shadow-lg shadow-slate-950/20`}
      >
        <div className="px-4 py-2.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-medium truncate">{undoAction.label}</p>
            <p className="text-xs text-slate-300 dark:text-slate-600 tabular-nums">
              Undo available for {secondsLeft}s
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                undoAction.revert();
                clearUndo();
              }}
              className="min-h-[48px] px-4 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Undo2 className="w-4 h-4" />
              Undo
            </button>
            <button
              type="button"
              onClick={clearUndo}
              aria-label="Dismiss notification"
              className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl text-slate-300 dark:text-slate-600 hover:text-white dark:hover:text-slate-900"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="h-1 w-full bg-slate-800 dark:bg-slate-200" aria-hidden="true">
          <div
            className="h-full bg-teal-500 origin-left transition-transform duration-100 ease-linear"
            style={{ transform: `scaleX(${progress})` }}
          />
        </div>
      </div>
    );
  }

  if (toastMessage) {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`${addMenuOpen ? 'hidden lg:block' : ''} fixed bottom-[148px] lg:bottom-6 left-4 right-4 lg:left-auto lg:right-8 lg:w-[360px] z-40 rounded-2xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-4 py-3 text-sm font-medium shadow-lg shadow-slate-950/20`}
      >
        {toastMessage}
      </div>
    );
  }

  return null;
}
