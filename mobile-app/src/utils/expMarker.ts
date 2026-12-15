import { NativeModules } from 'react-native';
import { KunciAlur, SumberAlur } from '../config/experimentConfig';

type ModulNativePenandaEksperimen = {
  ENABLE_REMOTE_CONFIG?: boolean;
  logFlowActive?: (
    kunciAlur: string,
    sumberAlur: string,
    timestampMs: number,
  ) => void;
};

// Mengirim penanda eksperimen lengkap (flow, sumber, timestamp ms) ke logcat Android (EXP_MARKER)
export function kirimPenandaAlurAktif(
  kunciAlur: KunciAlur,
  sumberAlur: SumberAlur,
): void {
  const timestampMs = Date.now();
  const modulNative = NativeModules?.ExpMarker as
    | ModulNativePenandaEksperimen
    | undefined;

  if (modulNative && typeof modulNative.logFlowActive === 'function') {
    modulNative.logFlowActive(kunciAlur, sumberAlur, timestampMs);
  }

  console.info(
    `[EXP_MARKER] FLOW_ACTIVE=${kunciAlur} SRC=${sumberAlur} TS=${timestampMs}`,
  );
}
