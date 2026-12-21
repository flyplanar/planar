package fr.metrixmedia.planarsensors

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.BatteryManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.location.GnssStatus
import android.location.LocationManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PlanarSensorsModule : Module() {
  private var sensorManager: SensorManager? = null
  private var pressureListener: SensorEventListener? = null
  private var locationManager: LocationManager? = null
  private var gnssCallback: GnssStatus.Callback? = null

  override fun definition() = ModuleDefinition {
    Name("PlanarSensors")
    Events("pressureDidUpdate", "gnssStatusDidUpdate")

    AsyncFunction("isPressureAvailableAsync") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      val manager = context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
      manager?.getDefaultSensor(Sensor.TYPE_PRESSURE) != null
    }

    AsyncFunction("isAbsoluteAltitudeAvailableAsync") { false }

    AsyncFunction("getBatterySnapshotAsync") {
      val context = appContext.reactContext ?: return@AsyncFunction mapOf("level" to -1.0, "charging" to false)
      val battery = context.getSystemService(Context.BATTERY_SERVICE) as? BatteryManager
      val level = battery?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) ?: -1
      val intent = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
      val status = intent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
      mapOf(
        "level" to if (level in 0..100) level / 100.0 else -1.0,
        "charging" to (status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL)
      )
    }

    OnStartObserving("pressureDidUpdate") { startPressureUpdates() }
    OnStopObserving("pressureDidUpdate") { stopPressureUpdates() }
    OnStartObserving("gnssStatusDidUpdate") { startGnssUpdates() }
    OnStopObserving("gnssStatusDidUpdate") { stopGnssUpdates() }
    OnDestroy {
      stopPressureUpdates()
      stopGnssUpdates()
    }
  }

  private fun startPressureUpdates() {
    val context = appContext.reactContext ?: return
    val manager = context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager ?: return
    val sensor = manager.getDefaultSensor(Sensor.TYPE_PRESSURE) ?: return
    if (pressureListener != null) return
    val listener = object : SensorEventListener {
      override fun onSensorChanged(event: SensorEvent) {
        val pressureHpa = event.values.firstOrNull()?.toDouble() ?: return
        if (pressureHpa > 0.0) sendEvent("pressureDidUpdate", Bundle().apply { putDouble("pressureHpa", pressureHpa) })
      }
      override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
    }
    sensorManager = manager
    pressureListener = listener
    manager.registerListener(listener, sensor, 1_000_000)
  }

  private fun stopPressureUpdates() {
    pressureListener?.let { sensorManager?.unregisterListener(it) }
    pressureListener = null
    sensorManager = null
  }

  private fun startGnssUpdates() {
    val context = appContext.reactContext ?: return
    val manager = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return
    if (gnssCallback != null) return
    val callback = object : GnssStatus.Callback() {
      override fun onSatelliteStatusChanged(status: GnssStatus) {
        var used = 0
        var cn0Sum = 0.0
        var cn0Count = 0
        for (index in 0 until status.satelliteCount) {
          if (!status.usedInFix(index)) continue
          used++
          val cn0 = status.getCn0DbHz(index).toDouble()
          if (cn0.isFinite() && cn0 > 0.0) {
            cn0Sum += cn0
            cn0Count++
          }
        }
        sendEvent("gnssStatusDidUpdate", Bundle().apply {
          putInt("satellitesInView", status.satelliteCount)
          putInt("satellitesUsedInFix", used)
          if (cn0Count > 0) putDouble("meanCn0DbHz", cn0Sum / cn0Count)
        })
      }
    }
    locationManager = manager
    gnssCallback = callback
    try {
      manager.registerGnssStatusCallback(callback, Handler(Looper.getMainLooper()))
    } catch (_: SecurityException) {
      gnssCallback = null
      locationManager = null
    }
  }

  private fun stopGnssUpdates() {
    gnssCallback?.let { locationManager?.unregisterGnssStatusCallback(it) }
    gnssCallback = null
    locationManager = null
  }
}
