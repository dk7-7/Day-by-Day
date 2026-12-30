package com.dk77.daybyday.steps

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat

class StepBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    val action = intent?.action ?: return
    if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_MY_PACKAGE_REPLACED) {
      return
    }
    if (!StepPrefs.isTrackingEnabled(context)) {
      return
    }

    StepPrefs.appendDiagLog(
      context,
      "[native] receiver action=$action boot=${StepPrefs.getDeviceBootCount(context)}",
    )

    val serviceIntent = Intent(context, StepCounterForegroundService::class.java).apply {
      this.action = StepCounterForegroundService.ACTION_START
    }
    try {
      ContextCompat.startForegroundService(context, serviceIntent)
    } catch (_: Exception) {
      // Android may defer FGS start if activity recognition permission was revoked
    }
  }
}
