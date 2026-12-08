import { NativeModules } from 'react-native';
import { FlowKey } from '../config/experimentConfig';

type ExpMarkerNativeModule = {
  logFlowActive?: (flowKey: string) => void;
};

/**
 * Emits the experiment marker when a flow UI renders:
 * - Native Android Log.i("EXP_MARKER", "FLOW_ACTIVE=<flow>") via ExpMarkerModule
 *   (captured by `adb logcat -s EXP_MARKER`)
 * - JS console.info fallback (captured by `adb logcat -s ReactNativeJS`)
 */
export function emitFlowActiveMarker(flowKey: FlowKey): void {
  const nativeModule = NativeModules?.ExpMarker as
    | ExpMarkerNativeModule
    | undefined;

  if (nativeModule && typeof nativeModule.logFlowActive === 'function') {
    nativeModule.logFlowActive(flowKey);
  }

  console.info(`[EXP_MARKER] FLOW_ACTIVE=${flowKey}`);
}
