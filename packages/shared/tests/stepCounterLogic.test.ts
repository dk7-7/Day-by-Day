import { describe, expect, it } from 'vitest';
import {
  applyStepCounterEvent,
  formatStepNotificationText,
  type StepCounterState,
} from '../src/stepCounterLogic.js';

describe('stepCounterLogic', () => {
  it('sets initial baseline with 0 delta and adds only positive differences', () => {
    let state: StepCounterState = { lastRawCounter: -1, stepsByDate: {} };

    // First reading establishes baseline (e.g., 10,000 steps since boot) -> 0 added
    const r1 = applyStepCounterEvent(
      state,
      { rawCounter: 10000, eventTimestampMs: Date.parse('2026-12-28T10:00:00.000Z') },
      'UTC',
    );
    expect(r1.delta).toBe(0);
    expect(r1.nextState.lastRawCounter).toBe(10000);
    expect(r1.nextState.stepsByDate['2026-12-28']).toBeUndefined();
    state = r1.nextState;

    // Subsequent reading: +250 steps
    const r2 = applyStepCounterEvent(
      state,
      { rawCounter: 10250, eventTimestampMs: Date.parse('2026-12-28T10:05:00.000Z') },
      'UTC',
    );
    expect(r2.delta).toBe(250);
    expect(r2.nextState.stepsByDate['2026-12-28']).toBe(250);
  });

  it('handles device reboots without negative or duplicate counts', () => {
    let state: StepCounterState = {
      lastRawCounter: 15000,
      stepsByDate: { '2026-12-28': 3000 },
    };

    // Device reboots -> sensor resets to 0 and reports 120 new steps
    const afterBoot = applyStepCounterEvent(
      state,
      { rawCounter: 120, eventTimestampMs: Date.parse('2026-12-28T14:00:00.000Z'), rebooted: true },
      'UTC',
    );
    expect(afterBoot.delta).toBe(120);
    expect(afterBoot.nextState.stepsByDate['2026-12-28']).toBe(3120);
    state = afterBoot.nextState;

    // Even without rebooted flag, a drop in rawCounter detects reboot safely
    const implicitReboot = applyStepCounterEvent(
      state,
      { rawCounter: 45, eventTimestampMs: Date.parse('2026-12-28T15:00:00.000Z') },
      'UTC',
    );
    expect(implicitReboot.delta).toBe(45);
    expect(implicitReboot.nextState.stepsByDate['2026-12-28']).toBe(3165);
  });

  it('splits days at local 00:00 using each sensor event timestamp', () => {
    let state: StepCounterState = {
      lastRawCounter: 5000,
      stepsByDate: { '2026-12-28': 1000 },
    };

    // Event timestamped at 2026-12-28 23:55 Asia/Kolkata (18:25Z), even if delivered late
    const beforeMidnight = applyStepCounterEvent(
      state,
      { rawCounter: 5200, eventTimestampMs: Date.parse('2026-12-28T18:25:00.000Z') },
      'Asia/Kolkata',
    );
    expect(beforeMidnight.dateKey).toBe('2026-12-28');
    expect(beforeMidnight.nextState.stepsByDate['2026-12-28']).toBe(1200);
    state = beforeMidnight.nextState;

    // Event timestamped at 2026-12-29 00:05 Asia/Kolkata (18:35Z)
    const afterMidnight = applyStepCounterEvent(
      state,
      { rawCounter: 5350, eventTimestampMs: Date.parse('2026-12-28T18:35:00.000Z') },
      'Asia/Kolkata',
    );
    expect(afterMidnight.dateKey).toBe('2026-12-29');
    expect(afterMidnight.nextState.stepsByDate['2026-12-28']).toBe(1200);
    expect(afterMidnight.nextState.stepsByDate['2026-12-29']).toBe(150);
  });

  it('formats persistent notification text', () => {
    expect(formatStepNotificationText(3240, 6000)).toBe('Today: 3,240 / 6,000 steps');
  });
});
