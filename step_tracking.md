# Step Tracking Architecture & Code

This document describes how **Day by Day** tracks daily steps for the **Walking** habit on Android, covering the native background foreground service, the foreground-only accelerometer fallback, local `00:00` date splitting, reboot recovery, and SQLite/sync integration.

---

## Overview

Only **one step source** is active at a time (never added together):

1. **Primary (Background + Foreground)**: A local Expo Android native module (`apps/mobile/modules/background-steps`) running `StepCounterForegroundService` (`foregroundServiceType="health"`) that listens to `Sensor.TYPE_STEP_COUNTER` and shows a persistent notification:
   `Today: 3,240 / 6,000 steps`
2. **Fallback (Foreground-only)**: If the device has no `TYPE_STEP_COUNTER` sensor or `ACTIVITY_RECOGNITION` permission is denied, `apps/mobile/src/services/steps.ts` falls back to `expo-sensors` `Accelerometer` (~50 Hz) using a pure DSP step-detection pipeline in `packages/shared/src/stepDetector.ts`. It runs only while the app is open and displays that on the Walking card.

### Key Guarantees
- **Permissions on demand**: `ACTIVITY_RECOGNITION` and `POST_NOTIFICATIONS` are requested only when the user turns on the **Step tracking** toggle.
- **Reboot-safe baseline & deltas**: `Sensor.TYPE_STEP_COUNTER` reports cumulative steps since boot. `StepPrefs.kt` stores `last_raw_counter` and adds only positive deltas; on reboot (`BOOT_COMPLETED` or `rawCounter < lastRawCounter`), it resets the baseline without negative or duplicate counts and restarts the service if tracking was enabled.
- **Midnight (`00:00`) splitting**: Each sensor `event.timestamp` (nanoseconds since boot) is converted to wall-clock time and mapped to a local `YYYY-MM-DD` key in the user's timezone, so late-arriving sensor batches land on the right day.
- **Offline persistence & automatic status**: Steps recorded natively while the app is closed are synced into SQLite on app open/foreground (`syncNativeDailySteps`). Walking status is automatic (`> 0` = `partial`, `>= target` = `completed`) and pauses if the user taps `Skip`.

---

## 1. Shared Step Counter Logic (`packages/shared/src/stepCounterLogic.ts`)

Pure TypeScript mirror of the native baseline/delta/reboot/date-splitting reducer and notification formatter.

```ts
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
    delta = event.rebooted ? safeRaw : 0;
  } else if (event.rebooted || safeRaw < state.lastRawCounter) {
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
```

---

## 2. Shared Accelerometer Fallback Detector (`packages/shared/src/stepDetector.ts`)

Pure ~50 Hz accelerometer pipeline: magnitude `sqrt(x² + y² + z²)`, gravity removal, ~3 Hz low-pass filter, adaptive peak threshold (min `0.1 g`), `0.25–2.0 s` step gating, and 8-step rhythm confirmation.

```ts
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
  timestampMs: number;
}

export interface StepDetector {
  processSample: (sample: AccelerometerSample) => number;
  getSteps: () => number;
  reset: () => void;
}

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

    gravity = cfg.GRAVITY_ALPHA * gravity + (1 - cfg.GRAVITY_ALPHA) * magnitude;
    const linear = magnitude - gravity;

    const lpAlpha = dtSec / (rc + dtSec);
    const nextFiltered = filtered + lpAlpha * (linear - filtered);

    sampleCount += 1;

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

  return { processSample, getSteps: () => confirmedSteps, reset };
}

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

export function computeWalkingStatus(
  steps: number,
  target: number,
): Extract<LogStatus, 'pending' | 'partial' | 'completed'> {
  if (steps <= 0) return 'pending';
  if (steps >= target && target > 0) return 'completed';
  return 'partial';
}

export function computeWalkingProgressPercent(steps: number, target: number): number {
  if (steps <= 0 || target <= 0) return 0;
  return Math.min(100, Math.round((steps / target) * 100));
}
```

---

## 3. Native Android Module (`apps/mobile/modules/background-steps`)

### `AndroidManifest.xml`
Declares `ACTIVITY_RECOGNITION`, `POST_NOTIFICATIONS`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_HEALTH`, `RECEIVE_BOOT_COMPLETED`, `StepCounterForegroundService` (`foregroundServiceType="health"`), and `StepBootReceiver`.

```xml
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <uses-permission android:name="android.permission.ACTIVITY_RECOGNITION" />
  <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
  <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
  <uses-permission android:name="android.permission.FOREGROUND_SERVICE_HEALTH" />
  <uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />

  <application>
    <service
      android:name="com.dk77.daybyday.steps.StepCounterForegroundService"
      android:enabled="true"
      android:exported="false"
      android:foregroundServiceType="health" />

    <receiver
      android:name="com.dk77.daybyday.steps.StepBootReceiver"
      android:enabled="true"
      android:exported="false">
      <intent-filter>
        <action android:name="android.intent.action.BOOT_COMPLETED" />
        <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
      </intent-filter>
    </receiver>
  </application>
</manifest>
```

### `StepPrefs.kt`
Stores baseline, reboot state, daily steps keyed by local `YYYY-MM-DD`, target, and timezone in `SharedPreferences`.

```kotlin
package com.dk77.daybyday.steps

import android.content.Context
import android.content.SharedPreferences
import java.text.NumberFormat
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.Locale

internal object StepPrefs {
  private const val PREFS_NAME = "daybyday_step_counter_prefs"
  private const val KEY_TRACKING_ENABLED = "tracking_enabled"
  private const val KEY_DAILY_TARGET = "daily_target"
  private const val KEY_TIMEZONE = "timezone_id"
  private const val KEY_LAST_RAW_COUNTER = "last_raw_counter"
  private const val KEY_REBOOT_PENDING = "reboot_pending"
  private const val DAILY_PREFIX = "daily_steps_"

  private fun prefs(context: Context): SharedPreferences {
    return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
  }

  fun isTrackingEnabled(context: Context): Boolean =
    prefs(context).getBoolean(KEY_TRACKING_ENABLED, false)

  fun setTrackingEnabled(context: Context, enabled: Boolean) {
    prefs(context).edit().putBoolean(KEY_TRACKING_ENABLED, enabled).apply()
  }

  fun getDailyTarget(context: Context): Int =
    prefs(context).getInt(KEY_DAILY_TARGET, 6000).coerceAtLeast(1)

  fun setDailyTarget(context: Context, target: Int) {
    prefs(context).edit().putInt(KEY_DAILY_TARGET, target.coerceAtLeast(1)).apply()
  }

  fun getTimezoneId(context: Context): String =
    prefs(context).getString(KEY_TIMEZONE, null) ?: ZoneId.systemDefault().id

  fun setTimezoneId(context: Context, timezoneId: String) {
    val safeZone = try {
      ZoneId.of(timezoneId).id
    } catch (_: Exception) {
      ZoneId.systemDefault().id
    }
    prefs(context).edit().putString(KEY_TIMEZONE, safeZone).apply()
  }

  fun getTodayKey(context: Context): String {
    val zone = try { ZoneId.of(getTimezoneId(context)) } catch (_: Exception) { ZoneId.systemDefault() }
    return LocalDate.now(zone).toString()
  }

  fun dateKeyForWallMs(context: Context, wallMs: Long): String {
    val zone = try { ZoneId.of(getTimezoneId(context)) } catch (_: Exception) { ZoneId.systemDefault() }
    return Instant.ofEpochMilli(wallMs).atZone(zone).toLocalDate().toString()
  }

  fun getStepsForDate(context: Context, dateKey: String): Int =
    prefs(context).getInt(DAILY_PREFIX + dateKey, 0).coerceAtLeast(0)

  fun getAllDailySteps(context: Context): Map<String, Int> {
    val out = mutableMapOf<String, Int>()
    for ((k, v) in prefs(context).all) {
      if (k.startsWith(DAILY_PREFIX) && v is Int) {
        out[k.removePrefix(DAILY_PREFIX)] = v.coerceAtLeast(0)
      }
    }
    return out
  }

  fun markReboot(context: Context) {
    prefs(context).edit()
      .putLong(KEY_LAST_RAW_COUNTER, -1L)
      .putBoolean(KEY_REBOOT_PENDING, true)
      .apply()
  }

  fun resetBaseline(context: Context) {
    prefs(context).edit()
      .putLong(KEY_LAST_RAW_COUNTER, -1L)
      .putBoolean(KEY_REBOOT_PENDING, false)
      .apply()
  }

  @Synchronized
  fun recordSensorReading(context: Context, rawCounter: Long, eventWallMs: Long): Pair<String, Int> {
    val p = prefs(context)
    val safeRaw = rawCounter.coerceAtLeast(0L)
    val lastRaw = p.getLong(KEY_LAST_RAW_COUNTER, -1L)
    val rebootPending = p.getBoolean(KEY_REBOOT_PENDING, false)

    val deltaLong = when {
      lastRaw < 0L -> if (rebootPending) safeRaw else 0L
      rebootPending || safeRaw < lastRaw -> safeRaw
      else -> safeRaw - lastRaw
    }
    val delta = deltaLong.coerceAtLeast(0L).toInt()
    val dateKey = dateKeyForWallMs(context, eventWallMs)
    val nextSteps = getStepsForDate(context, dateKey) + delta

    p.edit()
      .putLong(KEY_LAST_RAW_COUNTER, safeRaw)
      .putBoolean(KEY_REBOOT_PENDING, false)
      .putInt(DAILY_PREFIX + dateKey, nextSteps)
      .apply()

    return Pair(dateKey, nextSteps)
  }

  fun formatNotificationContent(todaySteps: Int, targetSteps: Int): String {
    val fmt = NumberFormat.getIntegerInstance(Locale.US)
    return "Today: ${fmt.format(todaySteps.coerceAtLeast(0))} / ${fmt.format(targetSteps.coerceAtLeast(1))} steps"
  }
}
```

### `StepCounterForegroundService.kt`
Foreground service listening to `Sensor.TYPE_STEP_COUNTER` and updating the persistent notification.

```kotlin
package com.dk77.daybyday.steps

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import android.os.IBinder
import android.os.SystemClock
import androidx.core.app.NotificationCompat

class StepCounterForegroundService : Service(), SensorEventListener {
  companion object {
    const val CHANNEL_ID = "background_steps_channel"
    const val NOTIFICATION_ID = 7701
    const val ACTION_START = "com.dk77.daybyday.steps.ACTION_START"
    const val ACTION_STOP = "com.dk77.daybyday.steps.ACTION_STOP"
    const val ACTION_UPDATE_NOTIFICATION = "com.dk77.daybyday.steps.ACTION_UPDATE_NOTIFICATION"
    const val ACTION_STEPS_BROADCAST = "com.dk77.daybyday.steps.STEPS_UPDATED"
    const val EXTRA_DATE_KEY = "dateKey"
    const val EXTRA_STEPS = "steps"
  }

  private var sensorManager: SensorManager? = null
  private var stepSensor: Sensor? = null
  private var registered = false

  override fun onCreate() {
    super.onCreate()
    createNotificationChannel()
    sensorManager = getSystemService(Context.SENSOR_SERVICE) as? SensorManager
    stepSensor = sensorManager?.getDefaultSensor(Sensor.TYPE_STEP_COUNTER)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP || !StepPrefs.isTrackingEnabled(this)) {
      unregisterSensor()
      stopForegroundCompat()
      stopSelf()
      return START_NOT_STICKY
    }

    startForegroundWithCurrentSteps()
    registerSensorIfNeeded()
    return START_STICKY
  }

  override fun onDestroy() {
    unregisterSensor()
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}

  override fun onSensorChanged(event: SensorEvent?) {
    if (event == null || event.sensor.type != Sensor.TYPE_STEP_COUNTER || event.values.isEmpty()) return

    val rawCounter = event.values[0].toLong()
    val eventWallMs =
      System.currentTimeMillis() + (event.timestamp - SystemClock.elapsedRealtimeNanos()) / 1_000_000L

    val (dateKey, updatedSteps) = StepPrefs.recordSensorReading(this, rawCounter, eventWallMs)

    val todayKey = StepPrefs.getTodayKey(this)
    val todaySteps = if (dateKey == todayKey) updatedSteps else StepPrefs.getStepsForDate(this, todayKey)
    updateNotification(todaySteps, StepPrefs.getDailyTarget(this))

    sendBroadcast(Intent(ACTION_STEPS_BROADCAST).apply {
      setPackage(packageName)
      putExtra(EXTRA_DATE_KEY, dateKey)
      putExtra(EXTRA_STEPS, updatedSteps)
    })
  }

  private fun registerSensorIfNeeded() {
    if (registered) return
    val sensor = stepSensor ?: return
    val sm = sensorManager ?: return
    registered = sm.registerListener(this, sensor, SensorManager.SENSOR_DELAY_NORMAL)
  }

  private fun unregisterSensor() {
    if (!registered) return
    sensorManager?.unregisterListener(this)
    registered = false
  }

  private fun createNotificationChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      val channel = NotificationChannel(
        CHANNEL_ID,
        "Daily Step Counter",
        NotificationManager.IMPORTANCE_LOW,
      ).apply {
        description = "Shows your live daily step count while step tracking is on."
        setShowBadge(false)
      }
      nm.createNotificationChannel(channel)
    }
  }

  private fun buildNotification(todaySteps: Int, targetSteps: Int): Notification {
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
    }
    val pendingIntent = launchIntent?.let {
      PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    val text = StepPrefs.formatNotificationContent(todaySteps, targetSteps)
    val iconRes = applicationInfo.icon.takeIf { it != 0 } ?: android.R.drawable.ic_menu_directions

    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setContentTitle("Day by Day")
      .setContentText(text)
      .setSmallIcon(iconRes)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .apply { if (pendingIntent != null) setContentIntent(pendingIntent) }
      .build()
  }

  private fun startForegroundWithCurrentSteps() {
    val todayKey = StepPrefs.getTodayKey(this)
    val notification = buildNotification(
      StepPrefs.getStepsForDate(this, todayKey),
      StepPrefs.getDailyTarget(this),
    )
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH)
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
  }

  private fun updateNotification(todaySteps: Int, targetSteps: Int) {
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    nm.notify(NOTIFICATION_ID, buildNotification(todaySteps, targetSteps))
  }

  private fun stopForegroundCompat() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      stopForeground(STOP_FOREGROUND_REMOVE)
    } else {
      @Suppress("DEPRECATION")
      stopForeground(true)
    }
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    nm.cancel(NOTIFICATION_ID)
  }
}
```

### `StepBootReceiver.kt`
Restarts the foreground service after device reboot when tracking was enabled.

```kotlin
package com.dk77.daybyday.steps

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat

class StepBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    val action = intent?.action ?: return
    if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_MY_PACKAGE_REPLACED) return

    StepPrefs.markReboot(context)
    if (!StepPrefs.isTrackingEnabled(context)) return

    val serviceIntent = Intent(context, StepCounterForegroundService::class.java).apply {
      this.action = StepCounterForegroundService.ACTION_START
    }
    try {
      ContextCompat.startForegroundService(context, serviceIntent)
    } catch (_: Exception) {
    }
  }
}
```

### `BackgroundStepsModule.kt`
Expo native module exposing sensor availability, permission prompts, start/stop controls, stored daily steps, and live updates.

```kotlin
package com.dk77.daybyday.steps

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorManager
import android.os.Build
import androidx.core.content.ContextCompat
import expo.modules.interfaces.permissions.PermissionsResponseListener
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class BackgroundStepsModule : Module() {
  private var stepsReceiver: BroadcastReceiver? = null

  private val context: Context
    get() = requireNotNull(appContext.reactContext)

  override fun definition() = ModuleDefinition {
    Name("BackgroundSteps")
    Events("onStepCountUpdated")

    OnCreate { registerStepsBroadcastReceiver() }
    OnDestroy { unregisterStepsBroadcastReceiver() }

    AsyncFunction("isStepCounterAvailableAsync") {
      val sm = context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
      sm?.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null
    }

    AsyncFunction("getPermissionsAsync") { getPermissionMap() }

    AsyncFunction("requestPermissionsAsync") { promise: Promise ->
      val toRequest = mutableListOf<String>()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        toRequest.add(Manifest.permission.ACTIVITY_RECOGNITION)
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        toRequest.add(Manifest.permission.POST_NOTIFICATIONS)
      }
      if (toRequest.isEmpty() || appContext.permissions == null) {
        promise.resolve(getPermissionMap())
        return@AsyncFunction
      }
      appContext.permissions!!.askForPermissions(
        PermissionsResponseListener { promise.resolve(getPermissionMap()) },
        *toRequest.toTypedArray(),
      )
    }

    AsyncFunction("startTrackingAsync") { targetSteps: Int, timezone: String ->
      val perms = getPermissionMap()
      if (perms["activityRecognition"] != true) {
        return@AsyncFunction mapOf("started" to false, "reason" to "permission_denied")
      }
      val sm = context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
      if (sm?.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) == null) {
        return@AsyncFunction mapOf("started" to false, "reason" to "sensor_unavailable")
      }

      if (!StepPrefs.isTrackingEnabled(context)) {
        StepPrefs.resetBaseline(context)
      }
      StepPrefs.setDailyTarget(context, targetSteps)
      StepPrefs.setTimezoneId(context, timezone)
      StepPrefs.setTrackingEnabled(context, true)

      val serviceIntent = Intent(context, StepCounterForegroundService::class.java).apply {
        action = StepCounterForegroundService.ACTION_START
      }
      ContextCompat.startForegroundService(context, serviceIntent)
      mapOf("started" to true)
    }

    AsyncFunction("stopTrackingAsync") {
      StepPrefs.setTrackingEnabled(context, false)
      StepPrefs.resetBaseline(context)
      context.startService(Intent(context, StepCounterForegroundService::class.java).apply {
        action = StepCounterForegroundService.ACTION_STOP
      })
      null
    }

    AsyncFunction("updateTargetAsync") { targetSteps: Int, timezone: String ->
      StepPrefs.setDailyTarget(context, targetSteps)
      StepPrefs.setTimezoneId(context, timezone)
      if (StepPrefs.isTrackingEnabled(context)) {
        ContextCompat.startForegroundService(
          context,
          Intent(context, StepCounterForegroundService::class.java).apply {
            action = StepCounterForegroundService.ACTION_UPDATE_NOTIFICATION
          },
        )
      }
      null
    }

    AsyncFunction("getStoredDailyStepsAsync") {
      StepPrefs.getAllDailySteps(context)
    }
  }

  private fun getPermissionMap(): Map<String, Boolean> {
    val activityGranted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      ContextCompat.checkSelfPermission(context, Manifest.permission.ACTIVITY_RECOGNITION) ==
        PackageManager.PERMISSION_GRANTED
    } else true
    val notificationsGranted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
        PackageManager.PERMISSION_GRANTED
    } else true
    return mapOf("activityRecognition" to activityGranted, "notifications" to notificationsGranted)
  }

  private fun registerStepsBroadcastReceiver() {
    if (stepsReceiver != null) return
    val receiver = object : BroadcastReceiver() {
      override fun onReceive(ctx: Context?, intent: Intent?) {
        val dateKey = intent?.getStringExtra(StepCounterForegroundService.EXTRA_DATE_KEY) ?: return
        val steps = intent.getIntExtra(StepCounterForegroundService.EXTRA_STEPS, 0)
        sendEvent("onStepCountUpdated", mapOf("dateKey" to dateKey, "steps" to steps))
      }
    }
    val filter = IntentFilter(StepCounterForegroundService.ACTION_STEPS_BROADCAST)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      context.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
    } else {
      context.registerReceiver(receiver, filter)
    }
    stepsReceiver = receiver
  }

  private fun unregisterStepsBroadcastReceiver() {
    val receiver = stepsReceiver ?: return
    try { context.unregisterReceiver(receiver) } catch (_: Exception) {}
    stepsReceiver = null
  }
}
```

---

## 4. Mobile Step Service (`apps/mobile/src/services/steps.ts`)

Coordinates the single active source (native `TYPE_STEP_COUNTER` service first, foreground-only `Accelerometer` fallback second).

```ts
import { Accelerometer } from 'expo-sensors';
import {
  createStepDetector,
  STEP_DETECTOR_CONFIG,
  type LogSource,
} from '@cadence/shared';
import {
  addNativeStepCountListener,
  getNativeStepPermissions,
  getStoredNativeDailySteps,
  isNativeStepCounterAvailable,
  requestNativeStepPermissions,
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
  getStoredNativeDailySteps,
  stopNativeStepTracking,
  updateNativeStepTarget,
};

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

  try {
    const accelAvailable = await Accelerometer.isAvailableAsync();
    if (!accelAvailable || !active) {
      options.onSourceChange?.(null);
      return stopForegroundListeners;
    }

    const baseSaved =
      options.initialSource === 'accelerometer' ? Math.max(0, options.initialSteps) : 0;
    const detector = createStepDetector();
    let lastEmittedSessionSteps = 0;

    options.onSourceChange?.('accelerometer');
    Accelerometer.setUpdateInterval(STEP_DETECTOR_CONFIG.SAMPLE_INTERVAL_MS);
    accelSub = Accelerometer.addListener((data) => {
      if (!active) return;
      const sessionSteps = detector.processSample({
        x: data.x,
        y: data.y,
        z: data.z,
        timestampMs: Date.now(),
      });
      if (sessionSteps !== lastEmittedSessionSteps) {
        lastEmittedSessionSteps = sessionSteps;
        options.onSteps(baseSaved + sessionSteps, 'accelerometer', options.todayKey);
      }
    });
  } catch {
    options.onSourceChange?.(null);
  }

  return stopForegroundListeners;
}
```
