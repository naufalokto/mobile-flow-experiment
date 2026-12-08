package com.mobileflowexperiment

import android.util.Log
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class ExpMarkerModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "ExpMarker"

  @ReactMethod
  fun logFlowActive(flowKey: String) {
    Log.i("EXP_MARKER", "FLOW_ACTIVE=$flowKey")
  }
}
