package com.dk77.daybyday.steps

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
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
  private var midnightReceiver: BroadcastReceiver? = null

  override fun onCreate() {
    super.onCreate()
    createNotificationChannel()
    sensorManager = getSystemService(Context.SENSOR_SERVICE) as? SensorManager
    stepSensor = sensorManager?.getDefaultSensor(Sensor.TYPE_STEP_COUNTER)
    registerMidnightReceiver()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP || !StepPrefs.isTrackingEnabled(this)) {
      unregisterSensor()
      stopForegroundCompat()
      stopSelf()
      return START_NOT_STICKY
    }

    if (!startForegroundWithCurrentSteps()) {
      unregisterSensor()
      stopSelf()
      return START_NOT_STICKY
    }
    registerSensorIfNeeded()
    return START_STICKY
  }

  override fun onDestroy() {
    unregisterSensor()
    unregisterMidnightReceiver()
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {
    // No-op
  }

  override fun onSensorChanged(event: SensorEvent?) {
    if (event == null || event.sensor.type != Sensor.TYPE_STEP_COUNTER) return
    if (event.values.isEmpty()) return

    val rawCounter = event.values[0].toLong()
    val eventWallMs =
      System.currentTimeMillis() + (event.timestamp - SystemClock.elapsedRealtimeNanos()) / 1_000_000L

    val (dateKey, updatedSteps) = StepPrefs.recordSensorReading(this, rawCounter, eventWallMs)

    val todayKey = StepPrefs.getTodayKey(this)
    val todaySteps = if (dateKey == todayKey) updatedSteps else StepPrefs.getStepsForDate(this, todayKey)
    updateNotification(todaySteps, StepPrefs.getDailyTarget(this))

    val broadcast = Intent(ACTION_STEPS_BROADCAST).apply {
      setPackage(packageName)
      putExtra(EXTRA_DATE_KEY, dateKey)
      putExtra(EXTRA_STEPS, updatedSteps)
    }
    sendBroadcast(broadcast)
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
    val pendingIntent = if (launchIntent != null) {
      PendingIntent.getActivity(
        this,
        0,
        launchIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
    } else {
      null
    }

    val text = StepPrefs.formatNotificationContent(todaySteps, targetSteps)
    val notifIcon = resources.getIdentifier("notification_icon", "drawable", packageName)
    val iconRes = if (notifIcon != 0) notifIcon else android.R.drawable.ic_menu_directions

    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setContentTitle("Day by Day")
      .setContentText(text)
      .setSmallIcon(iconRes)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .apply {
        if (pendingIntent != null) setContentIntent(pendingIntent)
      }
      .build()
  }

  private fun startForegroundWithCurrentSteps(): Boolean {
    val todayKey = StepPrefs.getTodayKey(this)
    val todaySteps = StepPrefs.getStepsForDate(this, todayKey)
    val targetSteps = StepPrefs.getDailyTarget(this)
    val notification = buildNotification(todaySteps, targetSteps)

    return try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH)
      } else {
        startForeground(NOTIFICATION_ID, notification)
      }
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun registerMidnightReceiver() {
    if (midnightReceiver != null) return
    val receiver = object : BroadcastReceiver() {
      override fun onReceive(ctx: Context?, intent: Intent?) {
        if (!StepPrefs.isTrackingEnabled(this@StepCounterForegroundService)) return
        val todayKey = StepPrefs.getTodayKey(this@StepCounterForegroundService)
        val todaySteps = StepPrefs.getStepsForDate(this@StepCounterForegroundService, todayKey)
        updateNotification(todaySteps, StepPrefs.getDailyTarget(this@StepCounterForegroundService))
      }
    }
    val filter = IntentFilter().apply {
      addAction(Intent.ACTION_DATE_CHANGED)
      addAction(Intent.ACTION_TIME_CHANGED)
      addAction(Intent.ACTION_TIMEZONE_CHANGED)
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
    } else {
      registerReceiver(receiver, filter)
    }
    midnightReceiver = receiver
  }

  private fun unregisterMidnightReceiver() {
    val receiver = midnightReceiver ?: return
    try {
      unregisterReceiver(receiver)
    } catch (_: Exception) {
    }
    midnightReceiver = null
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
