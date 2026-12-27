import { Pedometer } from 'expo-sensors';
import { toDateKey } from '@cadence/shared';

export interface StepSyncResult {
  steps: number;
  source: 'health_connect' | 'pedometer';
}

async function readHealthConnectSteps(requestIfMissing: boolean): Promise<StepSyncResult | null> {
  try {
    const hc = await import('react-native-health-connect');
    const initialized = await hc.initialize();
    if (!initialized) return null;

    const grantedList = requestIfMissing
      ? await hc.requestPermission([{ accessType: 'read', recordType: 'Steps' }])
      : await hc.getGrantedPermissions();

    const hasSteps = grantedList.some((p) => p.recordType === 'Steps');
    if (!hasSteps) return null;

    const todayKey = toDateKey();
    const startTime = `${todayKey}T00:00:00.000Z`;
    const endTime = new Date().toISOString();
    const result = await hc.readRecords('Steps', {
      timeRangeFilter: { operator: 'between', startTime, endTime },
    });
    const total = result.records.reduce((sum, rec) => sum + (rec.count || 0), 0);
    return { steps: total, source: 'health_connect' };
  } catch {
    return null;
  }
}

async function readPedometerSteps(requestIfMissing: boolean): Promise<StepSyncResult | null> {
  try {
    const isAvailable = await Pedometer.isAvailableAsync();
    if (!isAvailable) return null;
    const perm = requestIfMissing
      ? await Pedometer.requestPermissionsAsync()
      : await Pedometer.getPermissionsAsync();
    if (!perm.granted) return null;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const res = await Pedometer.getStepCountAsync(start, new Date());
    return { steps: res.steps, source: 'pedometer' };
  } catch {
    return null;
  }
}

/** Reads today's steps ONLY if permissions are already granted (never prompts). */
export async function fetchTodayStepsIfPermitted(): Promise<StepSyncResult | null> {
  return (await readHealthConnectSteps(false)) ?? (await readPedometerSteps(false));
}

/** Requests step permissions when user explicitly taps "Sync steps", then reads today's total. */
export async function requestAndFetchTodaySteps(): Promise<StepSyncResult | null> {
  return (await readHealthConnectSteps(true)) ?? (await readPedometerSteps(true));
}

export function subscribeLiveSteps(onDelta: (deltaSteps: number) => void): () => void {
  let sub: { remove: () => void } | null = null;
  let active = true;

  Pedometer.getPermissionsAsync()
    .then(async (perm) => {
      if (!perm.granted || !active) return;
      const available = await Pedometer.isAvailableAsync();
      if (!available || !active) return;
      sub = Pedometer.watchStepCount((result) => {
        onDelta(result.steps);
      });
    })
    .catch(() => {});

  return () => {
    active = false;
    sub?.remove();
  };
}
