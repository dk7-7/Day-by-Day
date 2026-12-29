import { describe, expect, it } from 'vitest';
import {
  computeWalkingProgressPercent,
  computeWalkingStatus,
  createStepDetector,
  detectStepsFromSamples,
  type AccelerometerSample,
} from '../src/stepDetector.js';

function makeWalkingSamples(stepCount: number, stepFreqHz = 1.8, ampG = 0.45): AccelerometerSample[] {
  const sampleHz = 50;
  const dtMs = 1000 / sampleHz;
  const totalSec = stepCount / stepFreqHz + 0.5;
  const totalSamples = Math.floor(totalSec * sampleHz);
  const samples: AccelerometerSample[] = [];
  for (let i = 0; i < totalSamples; i++) {
    const tSec = i / sampleHz;
    // Vertical gait acceleration around 1g gravity
    const z = 1.0 + ampG * Math.sin(2 * Math.PI * stepFreqHz * tSec);
    samples.push({ x: 0.02, y: 0.03, z, timestampMs: Math.round(i * dtMs) });
  }
  return samples;
}

describe('stepDetector', () => {
  it('waits for 8 rhythmic steps before counting, then includes those 8 and keeps counting', () => {
    const detector = createStepDetector();

    // 5 steps (~1.8 Hz) -> should still be 0 because < 8 rhythmic steps
    const fiveSteps = makeWalkingSamples(5, 1.8, 0.5);
    for (const s of fiveSteps) {
      detector.processSample(s);
    }
    expect(detector.getSteps()).toBe(0);

    // 12 rhythmic steps -> confirms at 8 and counts ~11-12
    const twelveSteps = detectStepsFromSamples(makeWalkingSamples(12, 1.8, 0.5));
    expect(twelveSteps).toBeGreaterThanOrEqual(10);
    expect(twelveSteps).toBeLessThanOrEqual(13);
  });

  it('ignores standing still with micro-noise', () => {
    const samples: AccelerometerSample[] = [];
    for (let i = 0; i < 500; i++) {
      const noise = ((i % 5) - 2) * 0.005;
      samples.push({ x: 0.01, y: -0.01, z: 1.0 + noise, timestampMs: i * 20 });
    }
    expect(detectStepsFromSamples(samples)).toBe(0);
  });

  it('ignores rapid shaking (> 5 Hz) via low-pass filter and 0.25s gating', () => {
    const samples: AccelerometerSample[] = [];
    for (let i = 0; i < 300; i++) {
      const tSec = i / 50;
      const shake = 0.8 * Math.sin(2 * Math.PI * 6 * tSec);
      samples.push({ x: shake, y: -shake * 0.5, z: 1.0 + shake * 0.4, timestampMs: i * 20 });
    }
    expect(detectStepsFromSamples(samples)).toBe(0);
  });

  it('computes automatic walking status and capped progress percent', () => {
    expect(computeWalkingStatus(0, 6000)).toBe('pending');
    expect(computeWalkingStatus(1200, 6000)).toBe('partial');
    expect(computeWalkingStatus(6000, 6000)).toBe('completed');
    expect(computeWalkingStatus(9500, 6000)).toBe('completed');

    expect(computeWalkingProgressPercent(0, 6000)).toBe(0);
    expect(computeWalkingProgressPercent(3000, 6000)).toBe(50);
    expect(computeWalkingProgressPercent(9500, 6000)).toBe(100);
  });
});
