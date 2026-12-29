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

  fun isTrackingEnabled(context: Context): Boolean {
    return prefs(context).getBoolean(KEY_TRACKING_ENABLED, false)
  }

  fun setTrackingEnabled(context: Context, enabled: Boolean) {
    prefs(context).edit().putBoolean(KEY_TRACKING_ENABLED, enabled).apply()
  }

  fun getDailyTarget(context: Context): Int {
    return prefs(context).getInt(KEY_DAILY_TARGET, 6000).coerceAtLeast(1)
  }

  fun setDailyTarget(context: Context, target: Int) {
    prefs(context).edit().putInt(KEY_DAILY_TARGET, target.coerceAtLeast(1)).apply()
  }

  fun getTimezoneId(context: Context): String {
    return prefs(context).getString(KEY_TIMEZONE, null) ?: ZoneId.systemDefault().id
  }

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

  fun getStepsForDate(context: Context, dateKey: String): Int {
    return prefs(context).getInt(DAILY_PREFIX + dateKey, 0).coerceAtLeast(0)
  }

  fun getAllDailySteps(context: Context): Map<String, Int> {
    val out = mutableMapOf<String, Int>()
    for ((k, v) in prefs(context).all) {
      if (k.startsWith(DAILY_PREFIX) && v is Int) {
        val dateKey = k.removePrefix(DAILY_PREFIX)
        out[dateKey] = v.coerceAtLeast(0)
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

  fun clearAll(context: Context) {
    prefs(context).edit().clear().apply()
  }

  /** Resets a single day's stored steps to 0 while keeping last_raw_counter baseline intact. */
  @Synchronized
  fun resetStepsForDate(context: Context, dateKey: String) {
    prefs(context).edit().putInt(DAILY_PREFIX + dateKey, 0).apply()
  }

  /**
   * Records a cumulative Sensor.TYPE_STEP_COUNTER reading against the persisted baseline,
   * attributing only positive deltas to the local date of eventWallMs.
   * Returns (dateKey, updatedTotalForDate).
   */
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
    val prevSteps = getStepsForDate(context, dateKey)
    val nextSteps = prevSteps + delta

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
