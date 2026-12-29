import { toLocalDateKeyInTimezone } from './habitLogic.js';

export interface StepCounterState {
  /** Last raw cumulative sensor reading since boot, or -1 if no baseline is set yet. */
  lastRawCounter: number;
  /** Steps accumulated per local YYYY-MM-DD date key. */
  stepsByDate: Record<string, number>;
}

export interface StepCounterEvent {
  /** Cumulative steps since boot reported by Sensor.TYPE_STEP_COUNTER. */
  rawCounter: number;
  /** Wall-clock timestamp (ms) derived from the sensor event's timestamp. */
  eventTimestampMs: number;
  /** True if a device reboot occurred since the previous reading. */
  rebooted?: boolean;
}

/**
 * Pure reducer mirroring Android StepCounterForegroundService logic:
 * - Establishes a baseline on first reading (adds 0).
 * - Handles reboots (rebooted=true or rawCounter < lastRawCounter) without negative or duplicate counts.
 * - Splits days at local 00:00 using each sensor event's timestamp (so late-arriving readings land on the right day).
 */
export function applyStepCounterEvent(
  state: StepCounterState,
  event: StepCounterEvent,
  timezone: string,
): { nextState: StepCounterState; dateKey: string; delta: number } {
  const safeRaw = Math.max(0, Math.floor(event.rawCounter));
  const dateKey = toLocalDateKeyInTimezone(
    timezone || 'UTC',
    new Date(event.eventTimestampMs),
  );

  let delta = 0;
  if (state.lastRawCounter < 0) {
    // First reading after tracking turned on (or after BOOT_COMPLETED cleared lastRawCounter):
    // If rebooted=true, all steps since 0 on the new boot are new; otherwise establish baseline with delta=0.
    delta = event.rebooted ? safeRaw : 0;
  } else if (event.rebooted || safeRaw < state.lastRawCounter) {
    // Device rebooted: counter reset to 0, so safeRaw is the new steps since boot
    delta = safeRaw;
  } else {
    delta = safeRaw - state.lastRawCounter;
  }

  const nextStepsByDate = { ...state.stepsByDate };
  if (delta > 0) {
    nextStepsByDate[dateKey] = (nextStepsByDate[dateKey] ?? 0) + delta;
  }

  return {
    nextState: {
      lastRawCounter: safeRaw,
      stepsByDate: nextStepsByDate,
    },
    dateKey,
    delta,
  };
}

export function formatStepNotificationText(todaySteps: number, targetSteps: number): string {
  const safeToday = Math.max(0, Math.floor(todaySteps)).toLocaleString('en-US');
  const safeTarget = Math.max(1, Math.floor(targetSteps)).toLocaleString('en-US');
  return `Today: ${safeToday} / ${safeTarget} steps`;
}
