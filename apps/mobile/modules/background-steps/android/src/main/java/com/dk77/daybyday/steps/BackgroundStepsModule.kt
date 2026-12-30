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

    OnCreate {
      registerStepsBroadcastReceiver()
    }

    OnDestroy {
      unregisterStepsBroadcastReceiver()
    }

    AsyncFunction("isStepCounterAvailableAsync") {
      val sm = context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
      sm?.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null
    }

    AsyncFunction("getPermissionsAsync") {
      getPermissionMap()
    }

    AsyncFunction("requestPermissionsAsync") { promise: Promise ->
      val toRequest = mutableListOf<String>()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        toRequest.add(Manifest.permission.ACTIVITY_RECOGNITION)
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        toRequest.add(Manifest.permission.POST_NOTIFICATIONS)
      }

      if (toRequest.isEmpty()) {
        promise.resolve(getPermissionMap())
        return@AsyncFunction
      }

      val permManager = appContext.permissions
      if (permManager == null) {
        promise.resolve(getPermissionMap())
        return@AsyncFunction
      }

      permManager.askForPermissions(
        PermissionsResponseListener {
          promise.resolve(getPermissionMap())
        },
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

      val wasEnabled = StepPrefs.isTrackingEnabled(context)
      if (!wasEnabled) {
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
      val serviceIntent = Intent(context, StepCounterForegroundService::class.java).apply {
        action = StepCounterForegroundService.ACTION_STOP
      }
      context.startService(serviceIntent)
      null
    }

    AsyncFunction("updateTargetAsync") { targetSteps: Int, timezone: String ->
      StepPrefs.setDailyTarget(context, targetSteps)
      StepPrefs.setTimezoneId(context, timezone)
      if (StepPrefs.isTrackingEnabled(context)) {
        val serviceIntent = Intent(context, StepCounterForegroundService::class.java).apply {
          action = StepCounterForegroundService.ACTION_UPDATE_NOTIFICATION
        }
        ContextCompat.startForegroundService(context, serviceIntent)
      }
      null
    }

    AsyncFunction("getStoredDailyStepsAsync") {
      StepPrefs.getAllDailySteps(context)
    }

    AsyncFunction("clearStoredDataAsync") {
      StepPrefs.clearAll(context)
      null
    }

    AsyncFunction("resetTodayStepsAsync") { dateKey: String ->
      StepPrefs.resetStepsForDate(context, dateKey)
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

    AsyncFunction("getDiagnosticLogsAsync") {
      StepPrefs.getDiagnosticLogs(context)
    }

    AsyncFunction("getBuildInfoAsync") {
      mapOf("nativeBuildTag" to StepPrefs.NATIVE_BUILD_TAG)
    }
  }

  private fun getPermissionMap(): Map<String, Boolean> {
    val activityGranted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      ContextCompat.checkSelfPermission(context, Manifest.permission.ACTIVITY_RECOGNITION) ==
        PackageManager.PERMISSION_GRANTED
    } else {
      true
    }
    val notificationsGranted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
        PackageManager.PERMISSION_GRANTED
    } else {
      true
    }
    return mapOf(
      "activityRecognition" to activityGranted,
      "notifications" to notificationsGranted,
    )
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
    try {
      context.unregisterReceiver(receiver)
    } catch (_: Exception) {
      // Already unregistered
    }
    stepsReceiver = null
  }
}
