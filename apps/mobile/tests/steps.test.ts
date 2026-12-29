import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  nativeAvailable: true,
  activityGranted: true,
  accelAvailable: true,
  accelAddListener: vi.fn(() => ({ remove: vi.fn() })),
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
});
