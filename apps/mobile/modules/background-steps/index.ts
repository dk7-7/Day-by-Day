import { requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core';

export interface StepPermissionsStatus {
  activityRecognition: boolean;
  notifications: boolean;
}

export interface StartTrackingResult {
  started: boolean;
  reason?: string;
}

export interface StepCountUpdatedEvent {
  dateKey: string;
  steps: number;
}

interface BackgroundStepsNativeModule {
  isStepCounterAvailableAsync(): Promise<boolean>;
  getPermissionsAsync(): Promise<StepPermissionsStatus>;
  requestPermissionsAsync(): Promise<StepPermissionsStatus>;
  startTrackingAsync(targetSteps: number, timezone: string): Promise<StartTrackingResult>;
  stopTrackingAsync(): Promise<void>;
  updateTargetAsync(targetSteps: number, timezone: string): Promise<void>;
  getStoredDailyStepsAsync(): Promise<Record<string, number>>;
  clearStoredDataAsync(): Promise<void>;
  resetTodayStepsAsync(dateKey: string): Promise<void>;
  getDiagnosticLogsAsync(): Promise<string[]>;
  getBuildInfoAsync(): Promise<{ nativeBuildTag: string }>;
  addListener?(
    eventName: 'onStepCountUpdated',
    listener: (event: StepCountUpdatedEvent) => void,
  ): EventSubscription;
}

const NativeModule = requireOptionalNativeModule<BackgroundStepsNativeModule>('BackgroundSteps');

export async function isNativeStepCounterAvailable(): Promise<boolean> {
  if (!NativeModule) return false;
  return NativeModule.isStepCounterAvailableAsync();
}

export async function getNativeStepPermissions(): Promise<StepPermissionsStatus> {
  if (!NativeModule) return { activityRecognition: false, notifications: false };
  return NativeModule.getPermissionsAsync();
}

export async function requestNativeStepPermissions(): Promise<StepPermissionsStatus> {
  if (!NativeModule) return { activityRecognition: false, notifications: false };
  return NativeModule.requestPermissionsAsync();
}

export async function startNativeStepTracking(
  targetSteps: number,
  timezone: string,
): Promise<StartTrackingResult> {
  if (!NativeModule) return { started: false, reason: 'native_module_unavailable' };
  return NativeModule.startTrackingAsync(targetSteps, timezone);
}

export async function stopNativeStepTracking(): Promise<void> {
  if (!NativeModule) return;
  await NativeModule.stopTrackingAsync();
}

export async function updateNativeStepTarget(
  targetSteps: number,
  timezone: string,
): Promise<void> {
  if (!NativeModule) return;
  await NativeModule.updateTargetAsync(targetSteps, timezone);
}

export async function getStoredNativeDailySteps(): Promise<Record<string, number>> {
  if (!NativeModule) return {};
  return NativeModule.getStoredDailyStepsAsync();
}

export async function clearNativeStepData(): Promise<void> {
  if (!NativeModule) return;
  await NativeModule.clearStoredDataAsync();
}

export async function resetNativeTodaySteps(dateKey: string): Promise<void> {
  if (!NativeModule) return;
  await NativeModule.resetTodayStepsAsync(dateKey);
}

export async function getNativeStepDiagnosticLogs(): Promise<string[]> {
  if (!NativeModule) return [];
  return NativeModule.getDiagnosticLogsAsync();
}

export async function getNativeStepBuildInfo(): Promise<{ nativeBuildTag: string }> {
  if (!NativeModule) return { nativeBuildTag: 'unavailable' };
  return NativeModule.getBuildInfoAsync();
}

export function addNativeStepCountListener(
  listener: (event: StepCountUpdatedEvent) => void,
): EventSubscription | null {
  if (!NativeModule?.addListener) return null;
  return NativeModule.addListener('onStepCountUpdated', listener);
}
