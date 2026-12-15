package com.mobileflowexperiment

import android.util.Log
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class ExpMarkerModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "ExpMarker"

  override fun getConstants(): MutableMap<String, Any> =
    hashMapOf("ENABLE_REMOTE_CONFIG" to BuildConfig.ENABLE_REMOTE_CONFIG)

  @ReactMethod
  fun logFlowActive(flowKey: String, source: String, timestampMs: Double) {
    val ts = timestampMs.toLong()
    Log.i("EXP_MARKER", "FLOW_ACTIVE=$flowKey SRC=$source TS=$ts")
  }
}
