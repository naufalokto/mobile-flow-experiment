import { NativeModules } from 'react-native';
import { KunciAlur } from '../config/experimentConfig';

type ModulNativePenandaEksperimen = {
  logFlowActive?: (kunciAlur: string) => void;
};

// Mengirim penanda eksperimen saat UI alur aktif selesai dirender: Log native Android Log.i("EXP_MARKER", "FLOW_ACTIVE=<flow>") lewat ExpMarkerModule(ditangkap dengan `adb logcat -s EXP_MARKER`)
export function kirimPenandaAlurAktif(kunciAlur: KunciAlur): void {
  const modulNative = NativeModules?.ExpMarker as
    | ModulNativePenandaEksperimen
    | undefined;

  if (modulNative && typeof modulNative.logFlowActive === 'function') {
    modulNative.logFlowActive(kunciAlur);
  }

  console.info(`[EXP_MARKER] FLOW_ACTIVE=${kunciAlur}`);
}
