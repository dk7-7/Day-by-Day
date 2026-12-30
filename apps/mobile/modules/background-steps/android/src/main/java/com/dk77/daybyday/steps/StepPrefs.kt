package com.dk77.daybyday.steps

import android.content.Context
import android.content.SharedPreferences
import android.provider.Settings
import org.json.JSONArray
import java.text.NumberFormat
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.Locale
import kotlin.math.max

internal object StepPrefs {
  private const val PREFS_NAME = "daybyday_step_counter_prefs"
  private const val KEY_TRACKING_ENABLED = "tracking_enabled"
  private const val KEY_DAILY_TARGET = "daily_target"
  private const val KEY_TIMEZONE = "timezone_id"
  private const val KEY_LAST_RAW_COUNTER = "last_raw_counter"
  private const val KEY_LAST_BOOT_COUNT = "last_boot_count"
  private const val KEY_LAST_EVENT_WALL_MS = "last_event_wall_ms"
  private const val KEY_DIAG_LOGS = "step_diag_logs"
  private const val DAILY_PREFIX = "daily_steps_"
  private const val MAX_DIAG_LOGS = 200
  private const val MAX_STEPS_PER_SECOND = 5.0

  const val NATIVE_BUILD_TAG = "bootcount-v3"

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
    val zone = try {
      ZoneId.of(getTimezoneId(context))
    } catch (_: Exception) {
      ZoneId.systemDefault()
    }
    return LocalDate.now(zone).toString()
  }

  fun dateKeyForWallMs(context: Context, wallMs: Long): String {
    val zone = try {
      ZoneId.of(getTimezoneId(context))
    } catch (_: Exception) {
      ZoneId.systemDefault()
    }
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

  fun getDeviceBootCount(context: Context): Int {
    return try {
      val cr = context.contentResolver ?: return -1
      Settings.Global.getInt(cr, Settings.Global.BOOT_COUNT, -1)
    } catch (_: Exception) {
      -1
    }
  }

  fun resetBaseline(context: Context) {
    prefs(context).edit()
      .putLong(KEY_LAST_RAW_COUNTER, -1L)
      .putLong(KEY_LAST_EVENT_WALL_MS, 0L)
      .apply()
  }

  fun clearAll(context: Context) {
    prefs(context).edit().clear().apply()
  }

  @Synchronized
  fun resetStepsForDate(context: Context, dateKey: String) {
    prefs(context).edit().putInt(DAILY_PREFIX + dateKey, 0).apply()
    appendDiagLog(
      context,
      "[native] ${Instant.now()} date=$dateKey delta=0 total=0 reason=manual_reset_keep_baseline",
    )
  }

  @Synchronized
  fun appendDiagLog(context: Context, line: String) {
    val p = prefs(context)
    val raw = p.getString(KEY_DIAG_LOGS, null)
    val arr = try {
      if (raw != null) JSONArray(raw) else JSONArray()
    } catch (_: Exception) {
      JSONArray()
    }
    arr.put(line)
    val trimmed = JSONArray()
    val start = max(0, arr.length() - MAX_DIAG_LOGS)
    for (i in start until arr.length()) {
      trimmed.put(arr.getString(i))
    }
    p.edit().putString(KEY_DIAG_LOGS, trimmed.toString()).apply()
  }

  fun getDiagnosticLogs(context: Context): List<String> {
    val raw = prefs(context).getString(KEY_DIAG_LOGS, null) ?: return emptyList()
    return try {
      val arr = JSONArray(raw)
      List(arr.length()) { idx -> arr.getString(idx) }
    } catch (_: Exception) {
      emptyList()
    }
  }

  /**
   * Records a cumulative Sensor.TYPE_STEP_COUNTER reading:
   * - Detects reboots ONLY via Settings.Global.BOOT_COUNT change.
   * - Lower reading with same boot count resets baseline and adds 0.
   * - First reading with no baseline adds 0, except after a confirmed reboot.
   * - Rejects deltas faster than 5 steps/sec since the previous reading.
   */
  @Synchronized
  fun recordSensorReading(
    context: Context,
    rawCounter: Long,
    eventWallMs: Long,
    bootCountOverride: Int? = null,
  ): Pair<String, Int> {
    val p = prefs(context)
    val safeRaw = rawCounter.coerceAtLeast(0L)
    val lastRaw = p.getLong(KEY_LAST_RAW_COUNTER, -1L)
    val lastBootCount = p.getInt(KEY_LAST_BOOT_COUNT, -1)
    val lastEventWallMs = p.getLong(KEY_LAST_EVENT_WALL_MS, 0L)
    val currentBootCount = bootCountOverride ?: getDeviceBootCount(context)

    val confirmedReboot =
      lastBootCount >= 0 && currentBootCount >= 0 && currentBootCount != lastBootCount

    var reason: String
    var deltaLong: Long = when {
      confirmedReboot -> {
        reason = "confirmed_reboot"
        safeRaw
      }
      lastRaw < 0L -> {
        reason = "initial_baseline"
        0L
      }
      safeRaw < lastRaw -> {
        reason = "lower_reading_same_boot_reset_baseline"
        0L
      }
      else -> {
        val diff = safeRaw - lastRaw
        reason = if (diff > 0L) "normal_delta" else "no_change"
        diff
      }
    }

    if (deltaLong > 0L && lastEventWallMs > 0L) {
      val elapsedSec = ((eventWallMs - lastEventWallMs) / 1000.0).coerceAtLeast(1.0)
      if (deltaLong / elapsedSec > MAX_STEPS_PER_SECOND) {
        deltaLong = 0L
        reason = "rejected_rate_over_5_per_sec"
      }
    }

    val delta = deltaLong.coerceAtLeast(0L).toInt()
    val dateKey = dateKeyForWallMs(context, eventWallMs)
    val prevSteps = getStepsForDate(context, dateKey)
    val nextSteps = prevSteps + delta

    val editor = p.edit()
      .putLong(KEY_LAST_RAW_COUNTER, safeRaw)
      .putLong(KEY_LAST_EVENT_WALL_MS, eventWallMs)
      .putInt(DAILY_PREFIX + dateKey, nextSteps)
    if (currentBootCount >= 0) {
      editor.putInt(KEY_LAST_BOOT_COUNT, currentBootCount)
    }
    editor.apply()

    appendDiagLog(
      context,
      "[native] ${Instant.ofEpochMilli(eventWallMs)} date=$dateKey raw=$safeRaw prevRaw=$lastRaw boot=$currentBootCount prevBoot=$lastBootCount delta=$delta total=$nextSteps reason=$reason",
    )

    return Pair(dateKey, nextSteps)
  }

  fun formatNotificationContent(todaySteps: Int, targetSteps: Int): String {
    val fmt = NumberFormat.getIntegerInstance(Locale.US)
    return "Today: ${fmt.format(todaySteps.coerceAtLeast(0))} / ${fmt.format(targetSteps.coerceAtLeast(1))} steps"
  }
}
