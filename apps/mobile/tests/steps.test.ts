import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  nativeAvailable: true,
  activityGranted: true,
  accelAvailable: true,
  accelListener: null as ((data: { x: number; y: number; z: number; timestamp: number }) => void) | null,
  accelAddListener: vi.fn((cb: (data: { x: number; y: number; z: number; timestamp: number }) => void) => {
    mocks.accelListener = cb;
    return { remove: vi.fn() };
  }),
  startNativeStepTracking: vi.fn(async () => ({ started: true })),
  getStoredNativeDailySteps: vi.fn(async () => ({ '2026-12-28': 1800, '2026-12-29': 3240 })),
  addNativeStepCountListener: vi.fn(() => ({ remove: vi.fn() })),
}));

vi.mock('expo-sensors', () => ({
  Accelerometer: {
    isAvailableAsync: vi.fn(async () => mocks.accelAvailable),
    setUpdateInterval: vi.fn(),
    addListener: mocks.accelAddListener,
  },
}));

vi.mock('../modules/background-steps', () => ({
  isNativeStepCounterAvailable: vi.fn(async () => mocks.nativeAvailable),
  getNativeStepPermissions: vi.fn(async () => ({
    activityRecognition: mocks.activityGranted,
    notifications: true,
  })),
  requestNativeStepPermissions: vi.fn(async () => ({
    activityRecognition: mocks.activityGranted,
    notifications: true,
  })),
  startNativeStepTracking: mocks.startNativeStepTracking,
  stopNativeStepTracking: vi.fn(async () => {}),
  updateNativeStepTarget: vi.fn(async () => {}),
  getStoredNativeDailySteps: mocks.getStoredNativeDailySteps,
  addNativeStepCountListener: mocks.addNativeStepCountListener,
  clearNativeStepData: vi.fn(async () => {}),
}));

import { startWalkingStepTracker } from '../src/services/steps';

describe('startWalkingStepTracker', () => {
  beforeEach(() => {
    mocks.nativeAvailable = true;
    mocks.activityGranted = true;
    mocks.accelAvailable = true;
    vi.clearAllMocks();
  });

  it('uses native step counter and syncs stored history when available and permitted', async () => {
    const onSteps = vi.fn();
    const onNativeHistory = vi.fn();
    const onSourceChange = vi.fn();

    const stop = await startWalkingStepTracker({
      targetSteps: 6000,
      timezone: 'Asia/Kolkata',
      todayKey: '2026-12-29',
      initialSteps: 0,
      requestPermission: true,
      onSteps,
      onNativeHistory,
      onSourceChange,
    });

    expect(onSourceChange).toHaveBeenCalledWith('pedometer');
    expect(mocks.startNativeStepTracking).toHaveBeenCalledWith(6000, 'Asia/Kolkata');
    expect(onNativeHistory).toHaveBeenCalledWith({ '2026-12-28': 1800, '2026-12-29': 3240 });
    expect(onSteps).toHaveBeenCalledWith(3240, 'pedometer', '2026-12-29');
    expect(mocks.accelAddListener).not.toHaveBeenCalled();

    stop();
  });

  it('falls back to foreground-only accelerometer when activity permission is denied', async () => {
    mocks.activityGranted = false;
    const onSourceChange = vi.fn();

    const stop = await startWalkingStepTracker({
      targetSteps: 6000,
      timezone: 'Asia/Kolkata',
      todayKey: '2026-12-29',
      initialSteps: 0,
      requestPermission: true,
      onSteps: vi.fn(),
      onSourceChange,
    });

    expect(mocks.startNativeStepTracking).not.toHaveBeenCalled();
    expect(onSourceChange).toHaveBeenCalledWith('accelerometer');
    expect(mocks.accelAddListener).toHaveBeenCalledTimes(1);

    stop();
  });

  it('falls back to foreground-only accelerometer when phone has no step counter sensor', async () => {
    mocks.nativeAvailable = false;
    const onSourceChange = vi.fn();

    const stop = await startWalkingStepTracker({
      targetSteps: 6000,
      timezone: 'Asia/Kolkata',
      todayKey: '2026-12-29',
      initialSteps: 0,
      requestPermission: false,
      onSteps: vi.fn(),
      onSourceChange,
    });

    expect(mocks.startNativeStepTracking).not.toHaveBeenCalled();
    expect(onSourceChange).toHaveBeenCalledWith('accelerometer');
    expect(mocks.accelAddListener).toHaveBeenCalledTimes(1);

    stop();
  });

  it('resets accelerometer detector and base count at local midnight using sensor timestamps', async () => {
    mocks.nativeAvailable = false;
    const onSteps = vi.fn();

    // Mock Date.now() to 2026-12-28 23:59:50 IST (18:29:50Z)
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-28T18:29:50.000Z'));

    const stop = await startWalkingStepTracker({
      targetSteps: 6000,
      timezone: 'Asia/Kolkata',
      todayKey: '2026-12-28',
      initialSteps: 500,
      initialSource: 'accelerometer',
      requestPermission: false,
      onSteps,
    });

    const listener = mocks.accelListener!;
    expect(listener).toBeTruthy();

    // Feed 12 steps before midnight (sensor timestamp starting at 100s)
    for (let i = 0; i < 360; i++) {
      const tSec = i / 50;
      const z = 1.0 + 0.45 * Math.sin(2 * Math.PI * 1.8 * tSec);
      listener({ x: 0.02, y: 0.03, z, timestamp: 100 + tSec });
    }
    const beforeMidnightCalls = onSteps.mock.calls.filter((c) => c[2] === '2026-12-28');
    expect(beforeMidnightCalls.length).toBeGreaterThan(0);
    expect(beforeMidnightCalls[0][0]).toBeGreaterThan(500);

    // Advance sensor timestamp by 20s -> crosses 00:00 IST into 2026-12-29
    onSteps.mockClear();
    for (let i = 0; i < 360; i++) {
      const tSec = i / 50;
      const z = 1.0 + 0.45 * Math.sin(2 * Math.PI * 1.8 * tSec);
      listener({ x: 0.02, y: 0.03, z, timestamp: 120 + tSec });
    }
    const afterMidnightCalls = onSteps.mock.calls.filter((c) => c[2] === '2026-12-29');
    expect(afterMidnightCalls.length).toBeGreaterThan(0);
    // Base 500 from yesterday was reset to 0 for the new day
    expect(afterMidnightCalls[0][0]).toBe(8);

    stop();
    nowSpy.mockRestore();
  });
});
