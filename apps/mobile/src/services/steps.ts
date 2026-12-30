import { Accelerometer } from 'expo-sensors';
import {
  createStepDetector,
  STEP_DETECTOR_CONFIG,
  toLocalDateKeyInTimezone,
  type LogSource,
} from '@cadence/shared';
import {
  addNativeStepCountListener,
  clearNativeStepData,
  getNativeStepBuildInfo,
  getNativeStepDiagnosticLogs,
  getNativeStepPermissions,
  getStoredNativeDailySteps,
  isNativeStepCounterAvailable,
  requestNativeStepPermissions,
  resetNativeTodaySteps,
  startNativeStepTracking,
  stopNativeStepTracking,
  updateNativeStepTarget,
} from '../../modules/background-steps';

export type StepTrackingSource = Extract<
  LogSource,
  'pedometer' | 'accelerometer'
>;

export interface WalkingStepTrackerOptions {
  targetSteps: number;
  timezone: string;
  todayKey: string;
  initialSteps: number;
  initialSource?: LogSource;
  requestPermission: boolean;
  onSteps: (steps: number, source: StepTrackingSource, dateKey?: string) => void;
  onNativeHistory?: (dailySteps: Record<string, number>) => void;
  onSourceChange?: (source: StepTrackingSource | null) => void;
}

export {
  clearNativeStepData,
  getNativeStepBuildInfo,
  getNativeStepDiagnosticLogs,
  getStoredNativeDailySteps,
  resetNativeTodaySteps,
  stopNativeStepTracking,
  updateNativeStepTarget,
};

/**
 * Starts a single active step source:
 * 1. Primary (Android background): Native Foreground Service reading Sensor.TYPE_STEP_COUNTER
 * 2. Fallback (foreground-only): Accelerometer at ~50 Hz when step counter is unavailable or denied
 * Never runs accelerometer in the background and never adds multiple sources together.
 */
export async function startWalkingStepTracker(
  options: WalkingStepTrackerOptions,
): Promise<() => void> {
  let active = true;
  let nativeSub: { remove: () => void } | null = null;
  let accelSub: { remove: () => void } | null = null;

  const stopForegroundListeners = () => {
    active = false;
    nativeSub?.remove();
    nativeSub = null;
    accelSub?.remove();
    accelSub = null;
  };

  // 1. Primary: Native Android foreground service with Sensor.TYPE_STEP_COUNTER
  try {
    const sensorAvailable = await isNativeStepCounterAvailable();
    if (!active) return stopForegroundListeners;

    if (sensorAvailable) {
      const perms = options.requestPermission
        ? await requestNativeStepPermissions()
        : await getNativeStepPermissions();
      if (!active) return stopForegroundListeners;

      if (perms.activityRecognition) {
        const startRes = await startNativeStepTracking(options.targetSteps, options.timezone);
        if (!active) return stopForegroundListeners;

        if (startRes.started) {
          options.onSourceChange?.('pedometer');

          const stored = await getStoredNativeDailySteps();
          if (!active) return stopForegroundListeners;
          options.onNativeHistory?.(stored);

          const todaySteps = stored[options.todayKey];
          if (typeof todaySteps === 'number' && todaySteps > 0) {
            options.onSteps(todaySteps, 'pedometer', options.todayKey);
          }

          nativeSub = addNativeStepCountListener((event) => {
            if (!active) return;
            options.onSteps(event.steps, 'pedometer', event.dateKey);
          });

          return stopForegroundListeners;
        }
      }
    }
  } catch {
    // Fall through to foreground-only accelerometer fallback
  }

  // 2. Fallback (foreground-only): Accelerometer (~50 Hz, counts only while app is open)
  try {
    const accelAvailable = await Accelerometer.isAvailableAsync();
    if (!accelAvailable || !active) {
      options.onSourceChange?.(null);
      return stopForegroundListeners;
    }

    let baseSaved =
      options.initialSource === 'accelerometer' ? Math.max(0, options.initialSteps) : 0;
    let activeDateKey = options.todayKey;
    let sensorWallOffsetMs: number | null = null;
    const detector = createStepDetector();
    let lastEmittedSessionSteps = 0;

    options.onSourceChange?.('accelerometer');
    Accelerometer.setUpdateInterval(STEP_DETECTOR_CONFIG.SAMPLE_INTERVAL_MS);
    accelSub = Accelerometer.addListener((data) => {
      if (!active) return;
      const sensorMs = Math.round(data.timestamp * 1000);
      if (sensorWallOffsetMs === null) {
        sensorWallOffsetMs = Date.now() - sensorMs;
      }
      const eventWallMs = sensorMs + sensorWallOffsetMs;
      const eventDateKey = toLocalDateKeyInTimezone(options.timezone, new Date(eventWallMs));
      if (eventDateKey !== activeDateKey) {
        detector.reset();
        baseSaved = 0;
        lastEmittedSessionSteps = 0;
        activeDateKey = eventDateKey;
      }

      const sessionSteps = detector.processSample({
        x: data.x,
        y: data.y,
        z: data.z,
        timestampMs: sensorMs,
      });
      if (sessionSteps !== lastEmittedSessionSteps) {
        lastEmittedSessionSteps = sessionSteps;
        options.onSteps(baseSaved + sessionSteps, 'accelerometer', activeDateKey);
      }
    });
  } catch {
    options.onSourceChange?.(null);
  }

  return stopForegroundListeners;
}
