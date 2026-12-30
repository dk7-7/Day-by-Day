package com.dk77.daybyday.steps

import android.content.Context
import android.content.ContextWrapper
import android.content.SharedPreferences
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.time.Instant

private class InMemorySharedPreferences : SharedPreferences {
  private val data = mutableMapOf<String, Any?>()

  override fun getAll(): MutableMap<String, *> = data.toMutableMap()
  override fun getString(key: String?, defValue: String?): String? = (data[key] as? String) ?: defValue
  override fun getStringSet(key: String?, defValues: MutableSet<String>?): MutableSet<String>? = defValues
  override fun getInt(key: String?, defValue: Int): Int = (data[key] as? Int) ?: defValue
  override fun getLong(key: String?, defValue: Long): Long = (data[key] as? Long) ?: defValue
  override fun getFloat(key: String?, defValue: Float): Float = (data[key] as? Float) ?: defValue
  override fun getBoolean(key: String?, defValue: Boolean): Boolean = (data[key] as? Boolean) ?: defValue
  override fun contains(key: String?): Boolean = data.containsKey(key)

  override fun edit(): SharedPreferences.Editor = object : SharedPreferences.Editor {
    private val pending = mutableMapOf<String, Any?>()
    private var clearRequested = false

    override fun putString(key: String?, value: String?) = apply { if (key != null) pending[key] = value }
    override fun putStringSet(key: String?, values: MutableSet<String>?) = this
    override fun putInt(key: String?, value: Int) = apply { if (key != null) pending[key] = value }
    override fun putLong(key: String?, value: Long) = apply { if (key != null) pending[key] = value }
    override fun putFloat(key: String?, value: Float) = apply { if (key != null) pending[key] = value }
    override fun putBoolean(key: String?, value: Boolean) = apply { if (key != null) pending[key] = value }
    override fun remove(key: String?) = apply { if (key != null) pending[key] = null }
    override fun clear() = apply { clearRequested = true }

    override fun commit(): Boolean {
      apply()
      return true
    }

    override fun apply() {
      if (clearRequested) data.clear()
      for ((k, v) in pending) {
        if (v == null) data.remove(k) else data[k] = v
      }
    }
  }

  override fun registerOnSharedPreferenceChangeListener(listener: SharedPreferences.OnSharedPreferenceChangeListener?) {}
  override fun unregisterOnSharedPreferenceChangeListener(listener: SharedPreferences.OnSharedPreferenceChangeListener?) {}
}

private class FakePrefsContext : ContextWrapper(null) {
  private val prefs = InMemorySharedPreferences()
  override fun getSharedPreferences(name: String?, mode: Int): SharedPreferences = prefs
}

class StepPrefsTest {
  private lateinit var ctx: Context

  @Before
  fun setUp() {
    ctx = FakePrefsContext()
    StepPrefs.setTimezoneId(ctx, "Asia/Kolkata")
  }

  @Test
  fun baselineAndDeltaAddOnlyDifferences() {
    val t1 = Instant.parse("2026-12-30T02:00:00Z").toEpochMilli()
    val r1 = StepPrefs.recordSensorReading(ctx, 76994L, t1, bootCountOverride = 12)
    assertEquals("2026-12-30", r1.first)
    assertEquals(0, r1.second)

    // 350 steps in 120 seconds (2.9 steps/sec <= 5 steps/sec)
    val t2 = t1 + 120_000L
    val r2 = StepPrefs.recordSensorReading(ctx, 77344L, t2, bootCountOverride = 12)
    assertEquals("2026-12-30", r2.first)
    assertEquals(350, r2.second)
    assertTrue(StepPrefs.getDiagnosticLogs(ctx).last().contains("reason=normal_delta"))
  }

  @Test
  fun detectsRebootByBootCountAndIgnoresLowerReadingWithSameBootCount() {
    val t1 = Instant.parse("2026-12-30T02:00:00Z").toEpochMilli()
    StepPrefs.recordSensorReading(ctx, 8000L, t1, bootCountOverride = 10)
    StepPrefs.recordSensorReading(ctx, 8300L, t1 + 120_000L, bootCountOverride = 10)

    // Lower reading with SAME bootCount=10 -> resets baseline, adds 0
    val lowerSameBoot = StepPrefs.recordSensorReading(ctx, 200L, t1 + 240_000L, bootCountOverride = 10)
    assertEquals(300, lowerSameBoot.second)
    assertTrue(StepPrefs.getDiagnosticLogs(ctx).last().contains("reason=lower_reading_same_boot_reset_baseline"))

    // Real reboot (bootCount 10 -> 11) -> adds 120 new steps
    val afterReboot = StepPrefs.recordSensorReading(ctx, 120L, t1 + 360_000L, bootCountOverride = 11)
    assertEquals(420, afterReboot.second)
    assertTrue(StepPrefs.getDiagnosticLogs(ctx).last().contains("reason=confirmed_reboot"))
  }

  @Test
  fun rejectsDeltasFasterThan5StepsPerSecond() {
    val t1 = Instant.parse("2026-12-30T02:00:00Z").toEpochMilli()
    StepPrefs.recordSensorReading(ctx, 1000L, t1, bootCountOverride = 5)

    // 500 steps in 5 seconds = 100 steps/sec (> 5 steps/sec) -> rejected
    val spike = StepPrefs.recordSensorReading(ctx, 1500L, t1 + 5_000L, bootCountOverride = 5)
    assertEquals(0, spike.second)
    assertTrue(StepPrefs.getDiagnosticLogs(ctx).last().contains("reason=rejected_rate_over_5_per_sec"))
  }

  @Test
  fun splitsDaysAtLocalMidnightUsingEventTimestamp() {
    val beforeMidnight = Instant.parse("2026-12-28T18:25:00Z").toEpochMilli() // 23:55 IST
    StepPrefs.recordSensorReading(ctx, 5000L, beforeMidnight, bootCountOverride = 4)
    val r1 = StepPrefs.recordSensorReading(ctx, 5200L, beforeMidnight + 60_000L, bootCountOverride = 4)
    assertEquals("2026-12-28", r1.first)
    assertEquals(200, r1.second)

    val afterMidnight = Instant.parse("2026-12-28T18:35:00Z").toEpochMilli() // 00:05 IST next day
    val r2 = StepPrefs.recordSensorReading(ctx, 5350L, afterMidnight, bootCountOverride = 4)
    assertEquals("2026-12-29", r2.first)
    assertEquals(150, r2.second)
    assertEquals(200, StepPrefs.getStepsForDate(ctx, "2026-12-28"))
  }

  @Test
  fun resetTodayKeepsBaselineAndClearAllClearsEverything() {
    val t1 = Instant.parse("2026-12-30T02:00:00Z").toEpochMilli()
    StepPrefs.recordSensorReading(ctx, 76994L, t1, bootCountOverride = 12)
    StepPrefs.recordSensorReading(ctx, 77094L, t1 + 60_000L, bootCountOverride = 12)
    assertEquals(100, StepPrefs.getStepsForDate(ctx, "2026-12-30"))

    StepPrefs.resetStepsForDate(ctx, "2026-12-30")
    assertEquals(0, StepPrefs.getStepsForDate(ctx, "2026-12-30"))

    // Subsequent reading uses preserved baseline (77094) -> only +50 added, not 77144!
    val afterReset = StepPrefs.recordSensorReading(ctx, 77144L, t1 + 120_000L, bootCountOverride = 12)
    assertEquals(50, afterReset.second)

    assertEquals("Today: 3,240 / 6,000 steps", StepPrefs.formatNotificationContent(3240, 6000))
    StepPrefs.setTrackingEnabled(ctx, true)
    assertTrue(StepPrefs.isTrackingEnabled(ctx))

    StepPrefs.clearAll(ctx)
    assertFalse(StepPrefs.isTrackingEnabled(ctx))
    assertTrue(StepPrefs.getAllDailySteps(ctx).isEmpty())
    assertTrue(StepPrefs.getDiagnosticLogs(ctx).isEmpty())
  }
}
