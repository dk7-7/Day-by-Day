import { describe, expect, it } from 'vitest';
import {
  applyStepCounterEvent,
  formatStepNotificationText,
  type StepCounterState,
} from '../src/stepCounterLogic.js';

const emptyState = (): StepCounterState => ({
  lastRawCounter: -1,
  lastBootCount: -1,
  lastEventWallMs: 0,
  stepsByDate: {},
});

describe('stepCounterLogic', () => {
  it('sets initial baseline with 0 delta and adds only positive differences', () => {
    let state = emptyState();

    const r1 = applyStepCounterEvent(
      state,
      { rawCounter: 76994, eventTimestampMs: Date.parse('2026-12-30T02:00:00.000Z'), bootCount: 12 },
      'UTC',
    );
    expect(r1.delta).toBe(0);
    expect(r1.reason).toBe('initial_baseline');
    expect(r1.nextState.lastRawCounter).toBe(76994);
    expect(r1.nextState.lastBootCount).toBe(12);
    state = r1.nextState;

    // 250 steps over 120 seconds (2.08 steps/sec <= 5 steps/sec)
    const r2 = applyStepCounterEvent(
      state,
      { rawCounter: 77244, eventTimestampMs: Date.parse('2026-12-30T02:02:00.000Z'), bootCount: 12 },
      'UTC',
    );
    expect(r2.delta).toBe(250);
    expect(r2.reason).toBe('normal_delta');
    expect(r2.nextState.stepsByDate['2026-12-30']).toBe(250);
  });

  it('detects real reboot by changed BOOT_COUNT and rejects lower reading on same BOOT_COUNT', () => {
    let state: StepCounterState = {
      lastRawCounter: 15000,
      lastBootCount: 12,
      lastEventWallMs: Date.parse('2026-12-30T02:00:00.000Z'),
      stepsByDate: { '2026-12-30': 3000 },
    };

    // Lower reading with SAME bootCount (12) -> reset baseline, add 0
    const lowerSameBoot = applyStepCounterEvent(
      state,
      { rawCounter: 400, eventTimestampMs: Date.parse('2026-12-30T02:05:00.000Z'), bootCount: 12 },
      'UTC',
    );
    expect(lowerSameBoot.delta).toBe(0);
    expect(lowerSameBoot.reason).toBe('lower_reading_same_boot_reset_baseline');
    expect(lowerSameBoot.nextState.lastRawCounter).toBe(400);
    expect(lowerSameBoot.nextState.stepsByDate['2026-12-30']).toBe(3000);
    state = lowerSameBoot.nextState;

    // Real reboot (bootCount changed 12 -> 13) -> adds 120 new steps over 60 seconds
    const afterBoot = applyStepCounterEvent(
      state,
      { rawCounter: 120, eventTimestampMs: Date.parse('2026-12-30T02:06:00.000Z'), bootCount: 13 },
      'UTC',
    );
    expect(afterBoot.delta).toBe(120);
    expect(afterBoot.reason).toBe('confirmed_reboot');
    expect(afterBoot.nextState.stepsByDate['2026-12-30']).toBe(3120);
  });

  it('rejects deltas faster than 5 steps per second', () => {
    const state: StepCounterState = {
      lastRawCounter: 1000,
      lastBootCount: 5,
      lastEventWallMs: Date.parse('2026-12-30T02:00:00.000Z'),
      stepsByDate: { '2026-12-30': 100 },
    };

    // 500 steps in 5 seconds = 100 steps/sec (> 5 steps/sec) -> rejected
    const spike = applyStepCounterEvent(
      state,
      { rawCounter: 1500, eventTimestampMs: Date.parse('2026-12-30T02:00:05.000Z'), bootCount: 5 },
      'UTC',
    );
    expect(spike.delta).toBe(0);
    expect(spike.reason).toBe('rejected_rate_over_5_per_sec');
    expect(spike.nextState.lastRawCounter).toBe(1500);
    expect(spike.nextState.stepsByDate['2026-12-30']).toBe(100);
  });

  it('splits days at local 00:00 using each sensor event timestamp', () => {
    let state: StepCounterState = {
      lastRawCounter: 5000,
      lastBootCount: 4,
      lastEventWallMs: Date.parse('2026-12-28T18:20:00.000Z'),
      stepsByDate: { '2026-12-28': 1000 },
    };

    const beforeMidnight = applyStepCounterEvent(
      state,
      { rawCounter: 5200, eventTimestampMs: Date.parse('2026-12-28T18:25:00.000Z'), bootCount: 4 },
      'Asia/Kolkata',
    );
    expect(beforeMidnight.dateKey).toBe('2026-12-28');
    expect(beforeMidnight.nextState.stepsByDate['2026-12-28']).toBe(1200);
    state = beforeMidnight.nextState;

    const afterMidnight = applyStepCounterEvent(
      state,
      { rawCounter: 5350, eventTimestampMs: Date.parse('2026-12-28T18:35:00.000Z'), bootCount: 4 },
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
