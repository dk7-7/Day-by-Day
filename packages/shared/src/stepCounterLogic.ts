import { toLocalDateKeyInTimezone } from './habitLogic.js';

export const MAX_STEPS_PER_SECOND = 5;

export interface StepCounterState {
  /** Last raw cumulative sensor reading since boot, or -1 if no baseline is set yet. */
  lastRawCounter: number;
  /** Last Settings.Global.BOOT_COUNT, or -1 if unknown. */
  lastBootCount: number;
  /** Wall-clock timestamp (ms) of the previous processed sensor event, or 0 if none. */
  lastEventWallMs: number;
  /** Steps accumulated per local YYYY-MM-DD date key. */
  stepsByDate: Record<string, number>;
}

export interface StepCounterEvent {
  /** Cumulative steps since boot reported by Sensor.TYPE_STEP_COUNTER. */
  rawCounter: number;
  /** Wall-clock timestamp (ms) derived from the sensor event's timestamp. */
  eventTimestampMs: number;
  /** Current Settings.Global.BOOT_COUNT, or -1 if unavailable. */
  bootCount?: number;
}

export type StepReadingReason =
  | 'initial_baseline'
  | 'confirmed_reboot'
  | 'lower_reading_same_boot_reset_baseline'
  | 'rejected_rate_over_5_per_sec'
  | 'normal_delta'
  | 'no_change';

/**
 * Pure reducer mirroring Android StepPrefs.recordSensorReading logic:
 * - Detects reboots ONLY via a changed Settings.Global.BOOT_COUNT (not broadcast or lower reading).
 * - First reading with no baseline adds 0, except after a confirmed reboot.
 * - Lower reading with same boot count resets baseline and adds 0.
 * - Rejects deltas faster than 5 steps/sec since the previous reading.
 * - Splits days at local 00:00 using each sensor event's timestamp.
 */
export function applyStepCounterEvent(
  state: StepCounterState,
  event: StepCounterEvent,
  timezone: string,
): {
  nextState: StepCounterState;
  dateKey: string;
  delta: number;
  reason: StepReadingReason;
} {
  const safeRaw = Math.max(0, Math.floor(event.rawCounter));
  const currentBoot =
    typeof event.bootCount === 'number' && event.bootCount >= 0
      ? Math.floor(event.bootCount)
      : -1;
  const dateKey = toLocalDateKeyInTimezone(
    timezone || 'UTC',
    new Date(event.eventTimestampMs),
  );

  const confirmedReboot =
    state.lastBootCount >= 0 && currentBoot >= 0 && currentBoot !== state.lastBootCount;

  let delta = 0;
  let reason: StepReadingReason;

  if (confirmedReboot) {
    delta = safeRaw;
    reason = 'confirmed_reboot';
  } else if (state.lastRawCounter < 0) {
    delta = 0;
    reason = 'initial_baseline';
  } else if (safeRaw < state.lastRawCounter) {
    delta = 0;
    reason = 'lower_reading_same_boot_reset_baseline';
  } else {
    delta = safeRaw - state.lastRawCounter;
    reason = delta > 0 ? 'normal_delta' : 'no_change';
  }

  if (delta > 0 && state.lastEventWallMs > 0) {
    const elapsedSec = Math.max(1, (event.eventTimestampMs - state.lastEventWallMs) / 1000);
    if (delta / elapsedSec > MAX_STEPS_PER_SECOND) {
      delta = 0;
      reason = 'rejected_rate_over_5_per_sec';
    }
  }

  const nextStepsByDate = { ...state.stepsByDate };
  if (delta > 0) {
    nextStepsByDate[dateKey] = (nextStepsByDate[dateKey] ?? 0) + delta;
  }

  return {
    nextState: {
      lastRawCounter: safeRaw,
      lastBootCount: currentBoot >= 0 ? currentBoot : state.lastBootCount,
      lastEventWallMs: event.eventTimestampMs,
      stepsByDate: nextStepsByDate,
    },
    dateKey,
    delta,
    reason,
  };
}

export function formatStepNotificationText(todaySteps: number, targetSteps: number): string {
  const safeToday = Math.max(0, Math.floor(todaySteps)).toLocaleString('en-US');
  const safeTarget = Math.max(1, Math.floor(targetSteps)).toLocaleString('en-US');
  return `Today: ${safeToday} / ${safeTarget} steps`;
}
