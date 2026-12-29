import type { LogStatus } from './types.js';

export const STEP_DETECTOR_CONFIG = {
  SAMPLE_HZ: 50,
  SAMPLE_INTERVAL_MS: 20,
  GRAVITY_ALPHA: 0.9,
  LOWPASS_CUTOFF_HZ: 3,
  MIN_PEAK_THRESHOLD_G: 0.1,
  ADAPTIVE_THRESHOLD_RATIO: 0.45,
  ENVELOPE_DECAY: 0.92,
  MIN_STEP_INTERVAL_MS: 250,
  MAX_STEP_INTERVAL_MS: 2000,
  RHYTHM_CONFIRMATION_STEPS: 8,
} as const;

export type StepDetectorConfig = {
  SAMPLE_HZ: number;
  SAMPLE_INTERVAL_MS: number;
  GRAVITY_ALPHA: number;
  LOWPASS_CUTOFF_HZ: number;
  MIN_PEAK_THRESHOLD_G: number;
  ADAPTIVE_THRESHOLD_RATIO: number;
  ENVELOPE_DECAY: number;
  MIN_STEP_INTERVAL_MS: number;
  MAX_STEP_INTERVAL_MS: number;
  RHYTHM_CONFIRMATION_STEPS: number;
};

export interface AccelerometerSample {
  x: number;
  y: number;
  z: number;
  /** Timestamp in milliseconds */
  timestampMs: number;
}

export interface StepDetector {
  /** Feed one accelerometer sample (in g units) and return the total confirmed steps so far. */
  processSample: (sample: AccelerometerSample) => number;
  /** Current total confirmed steps. */
  getSteps: () => number;
  /** Reset all internal filter and rhythm state. */
  reset: () => void;
}

/**
 * Pure stateful step detector using magnitude, gravity removal, ~3 Hz low-pass filtering,
 * adaptive peak thresholding (min 0.1 g), 0.25-2.0 s inter-step gating, and 8-step rhythm confirmation.
 */
export function createStepDetector(
  overrides: Partial<StepDetectorConfig> = {},
): StepDetector {
  const cfg: StepDetectorConfig = { ...STEP_DETECTOR_CONFIG, ...overrides };
  const rc = 1 / (2 * Math.PI * cfg.LOWPASS_CUTOFF_HZ);

  let initialized = false;
  let gravity = 1;
  let lastTimestampMs = 0;
  let filtered = 0;
  let prev1 = 0;
  let prev2 = 0;
  let prev1TimestampMs = 0;
  let sampleCount = 0;

  let peakEnvelope = cfg.MIN_PEAK_THRESHOLD_G;
  let lastPeakTimestampMs: number | null = null;
  let pendingRhythmCount = 0;
  let rhythmConfirmed = false;
  let confirmedSteps = 0;

  const reset = () => {
    initialized = false;
    gravity = 1;
    lastTimestampMs = 0;
    filtered = 0;
    prev1 = 0;
    prev2 = 0;
    prev1TimestampMs = 0;
    sampleCount = 0;
    peakEnvelope = cfg.MIN_PEAK_THRESHOLD_G;
    lastPeakTimestampMs = null;
    pendingRhythmCount = 0;
    rhythmConfirmed = false;
    confirmedSteps = 0;
  };

  const processSample = (sample: AccelerometerSample): number => {
    const magnitude = Math.sqrt(
      sample.x * sample.x + sample.y * sample.y + sample.z * sample.z,
    );

    if (!initialized) {
      initialized = true;
      gravity = magnitude;
      lastTimestampMs = sample.timestampMs;
      prev1TimestampMs = sample.timestampMs;
      sampleCount = 1;
      return confirmedSteps;
    }

    const dtMs = Math.max(1, sample.timestampMs - lastTimestampMs);
    const dtSec = Math.min(0.2, dtMs / 1000);
    lastTimestampMs = sample.timestampMs;

    // 1. Remove gravity using exponential moving average
    gravity = cfg.GRAVITY_ALPHA * gravity + (1 - cfg.GRAVITY_ALPHA) * magnitude;
    const linear = magnitude - gravity;

    // 2. Low-pass filter at ~3 Hz
    const lpAlpha = dtSec / (rc + dtSec);
    const nextFiltered = filtered + lpAlpha * (linear - filtered);

    sampleCount += 1;

    // 3. Peak detection on prev1 (local maximum between prev2 and nextFiltered)
    if (sampleCount >= 3) {
      const isLocalMax = prev1 > prev2 && prev1 >= nextFiltered;
      const threshold = Math.max(
        cfg.MIN_PEAK_THRESHOLD_G,
        peakEnvelope * cfg.ADAPTIVE_THRESHOLD_RATIO,
      );

      if (isLocalMax && prev1 >= threshold) {
        const peakTime = prev1TimestampMs;
        peakEnvelope = Math.max(
          cfg.MIN_PEAK_THRESHOLD_G,
          peakEnvelope * cfg.ENVELOPE_DECAY + prev1 * (1 - cfg.ENVELOPE_DECAY),
        );

        if (lastPeakTimestampMs === null) {
          lastPeakTimestampMs = peakTime;
          pendingRhythmCount = 1;
          rhythmConfirmed = false;
        } else {
          const intervalMs = peakTime - lastPeakTimestampMs;
          if (intervalMs < cfg.MIN_STEP_INTERVAL_MS) {
            // Too fast (< 0.25 s): treat as shake/bounce and reset rhythm window
            lastPeakTimestampMs = peakTime;
            if (!rhythmConfirmed) {
              pendingRhythmCount = 0;
            }
          } else if (intervalMs <= cfg.MAX_STEP_INTERVAL_MS) {
            lastPeakTimestampMs = peakTime;
            if (rhythmConfirmed) {
              confirmedSteps += 1;
            } else {
              pendingRhythmCount += 1;
              if (pendingRhythmCount >= cfg.RHYTHM_CONFIRMATION_STEPS) {
                rhythmConfirmed = true;
                confirmedSteps += pendingRhythmCount;
                pendingRhythmCount = 0;
              }
            }
          } else {
            // Gap > 2 s: restart rhythm buffer from this new peak
            lastPeakTimestampMs = peakTime;
            pendingRhythmCount = 1;
            rhythmConfirmed = false;
          }
        }
      }
    }

    prev2 = prev1;
    prev1 = nextFiltered;
    prev1TimestampMs = sample.timestampMs;
    filtered = nextFiltered;

    return confirmedSteps;
  };

  return {
    processSample,
    getSteps: () => confirmedSteps,
    reset,
  };
}

/** Pure batch helper for testing or replaying accelerometer sample arrays. */
export function detectStepsFromSamples(
  samples: AccelerometerSample[],
  overrides: Partial<StepDetectorConfig> = {},
): number {
  const detector = createStepDetector(overrides);
  for (const s of samples) {
    detector.processSample(s);
  }
  return detector.getSteps();
}

export function computeWalkingStatus(steps: number, target: number): Extract<LogStatus, 'pending' | 'partial' | 'completed'> {
  if (steps <= 0) return 'pending';
  if (steps >= target && target > 0) return 'completed';
  return 'partial';
}

export function computeWalkingProgressPercent(steps: number, target: number): number {
  if (steps <= 0 || target <= 0) return 0;
  return Math.min(100, Math.round((steps / target) * 100));
}
