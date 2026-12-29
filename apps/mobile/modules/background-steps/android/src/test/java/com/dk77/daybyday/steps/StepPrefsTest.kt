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
    val t1 = Instant.parse("2026-12-28T10:00:00Z").toEpochMilli()
    val r1 = StepPrefs.recordSensorReading(ctx, 10000L, t1)
    assertEquals("2026-12-28", r1.first)
    assertEquals(0, r1.second)

    val t2 = Instant.parse("2026-12-28T10:05:00Z").toEpochMilli()
    val r2 = StepPrefs.recordSensorReading(ctx, 10350L, t2)
    assertEquals("2026-12-28", r2.first)
    assertEquals(350, r2.second)
  }

  @Test
  fun handlesRebootWithoutNegativeOrDuplicateCounts() {
    val t1 = Instant.parse("2026-12-28T10:00:00Z").toEpochMilli()
    StepPrefs.recordSensorReading(ctx, 8000L, t1)
    StepPrefs.recordSensorReading(ctx, 8500L, t1 + 1000)

    StepPrefs.markReboot(ctx)
    val afterReboot = StepPrefs.recordSensorReading(ctx, 120L, t1 + 5000)
    assertEquals(620, afterReboot.second)

    // Implicit reboot (counter drop without markReboot)
    val implicitReboot = StepPrefs.recordSensorReading(ctx, 30L, t1 + 9000)
    assertEquals(650, implicitReboot.second)
  }

  @Test
  fun splitsDaysAtLocalMidnightUsingEventTimestamp() {
    val beforeMidnight = Instant.parse("2026-12-28T18:25:00Z").toEpochMilli() // 23:55 IST
    StepPrefs.recordSensorReading(ctx, 5000L, beforeMidnight)
    val r1 = StepPrefs.recordSensorReading(ctx, 5200L, beforeMidnight + 1000)
    assertEquals("2026-12-28", r1.first)
    assertEquals(200, r1.second)

    val afterMidnight = Instant.parse("2026-12-28T18:35:00Z").toEpochMilli() // 00:05 IST next day
    val r2 = StepPrefs.recordSensorReading(ctx, 5350L, afterMidnight)
    assertEquals("2026-12-29", r2.first)
    assertEquals(150, r2.second)
    assertEquals(200, StepPrefs.getStepsForDate(ctx, "2026-12-28"))
  }

  @Test
  fun formatsNotificationAndClearsAllData() {
    assertEquals("Today: 3,240 / 6,000 steps", StepPrefs.formatNotificationContent(3240, 6000))
    StepPrefs.setTrackingEnabled(ctx, true)
    assertTrue(StepPrefs.isTrackingEnabled(ctx))

    StepPrefs.clearAll(ctx)
    assertFalse(StepPrefs.isTrackingEnabled(ctx))
    assertTrue(StepPrefs.getAllDailySteps(ctx).isEmpty())
  }

  @Test
  fun appUpdateWithoutRebootDoesNotDumpCumulativeBootSteps() {
    val t1 = Instant.parse("2026-12-29T02:00:00Z").toEpochMilli()
    // Simulate app update when no reboot occurred: resetBaseline establishes 76,994 with 0 delta
    StepPrefs.resetBaseline(ctx)
    val r1 = StepPrefs.recordSensorReading(ctx, 76994L, t1)
    assertEquals(0, r1.second)

    val r2 = StepPrefs.recordSensorReading(ctx, 77044L, t1 + 5000)
    assertEquals(50, r2.second)
  }
}
