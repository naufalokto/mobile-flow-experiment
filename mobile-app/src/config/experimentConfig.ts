import { NativeModules } from 'react-native';

export type KunciAlur = 'flow_a' | 'flow_b' | 'flow_c';

export type StrategiRilis = 'feature_flag' | 'version_release';

export type SumberAlur =
  | 'compile_time'
  | 'remote_config_default'
  | 'remote_config_fetch'
  | 'remote_config_realtime';

export interface PetaFlagAlur {
  readonly FF_A: boolean;
  readonly FF_B: boolean;
  readonly FF_C: boolean;
}

export const DAFTAR_KUNCI_ALUR_VALID: readonly KunciAlur[] = [
  'flow_a',
  'flow_b',
  'flow_c',
] as const;

// default state
export const FLAG_ALUR_DEFAULT: PetaFlagAlur = {
  FF_A: true,
  FF_B: false,
  FF_C: false,
};

export function apakahKunciAlurValid(nilai: string): nilai is KunciAlur {
  return (DAFTAR_KUNCI_ALUR_VALID as readonly string[]).includes(nilai);
}

// Evaluator tunggal terpusat (SharedMethod & AvoidDuplicate): conflicted resolution
export function evaluasiPetaFlagAlur(petaFlag: PetaFlagAlur): KunciAlur {
  if (petaFlag.FF_C === true) {
    return 'flow_c';
  }
  if (petaFlag.FF_B === true) {
    return 'flow_b';
  }
  if (petaFlag.FF_A === true) {
    return 'flow_a';
  }
  return 'flow_a';
}

// Parser & evaluator JSON tunggal dari Firebase Remote Config:
// - Lapis 1 (Malformed / Empty JSON Guard): JSON kosong/rusak -> fallback FLAG_ALUR_DEFAULT ('flow_a')
// - Lapis 2 & 3 diteruskan ke evaluasiPetaFlagAlur()
export function evaluasiFlagAlurDariJson(jsonRaw: string): KunciAlur {
  const teksBersih = jsonRaw?.trim();
  if (!teksBersih) {
    return evaluasiPetaFlagAlur(FLAG_ALUR_DEFAULT);
  }

  try {
    const hasilParse: unknown = JSON.parse(teksBersih);
    if (
      !hasilParse ||
      typeof hasilParse !== 'object' ||
      Array.isArray(hasilParse)
    ) {
      return evaluasiPetaFlagAlur(FLAG_ALUR_DEFAULT);
    }

    const objek = hasilParse as Record<string, unknown>;
    const petaFlag: PetaFlagAlur = {
      FF_A: objek.FF_A === true,
      FF_B: objek.FF_B === true,
      FF_C: objek.FF_C === true,
    };
    return evaluasiPetaFlagAlur(petaFlag);
  } catch {
    return evaluasiPetaFlagAlur(FLAG_ALUR_DEFAULT);
  }
}

// Menentukan strategi rilis dari BuildConfig flavor Android (`baseline` -> version_release, `flagged` -> feature_flag)
export function tentukanStrategiRilis(
  enableRemoteConfig?: unknown,
): StrategiRilis {
  if (typeof enableRemoteConfig === 'boolean') {
    return enableRemoteConfig ? 'feature_flag' : 'version_release';
  }
  return 'feature_flag';
}

function bacaEnableRemoteConfigNative(): boolean | undefined {
  const nilai = (NativeModules?.ExpMarker as { ENABLE_REMOTE_CONFIG?: unknown } | undefined)
    ?.ENABLE_REMOTE_CONFIG;
  return typeof nilai === 'boolean' ? nilai : undefined;
}

// Konfigurasi Strategi Rilis Eksperimen (Trunk-Based Development).
//
// Strategi 1 (`version_release`, flavor `baseline`, ENABLE_REMOTE_CONFIG=false):
//   Ubah FLAG_KOMPILASI (misalnya { FF_A: false, FF_B: true, FF_C: false }),
//   lalu commit & push ke `main` dan picu pipeline Jenkins 3-tahap (Checkout -> Build APK -> Distribute).
//
// Strategi 2 (`feature_flag`, flavor `flagged`, ENABLE_REMOTE_CONFIG=true):
//   Alur aktif dikontrol saat runtime melalui Firebase Remote Config parameter JSON
//   `flow_feature_flags` tanpa rebuild APK.
export const KONFIGURASI_EKSPERIMEN: {
  readonly STRATEGI_RILIS: StrategiRilis;
  readonly FLAG_KOMPILASI: PetaFlagAlur;
  readonly KUNCI_REMOTE_CONFIG: string;
  readonly FLAG_DEFAULT: PetaFlagAlur;
  readonly INTERVAL_FETCH_MIN_MS: number;
} = {
  STRATEGI_RILIS: tentukanStrategiRilis(bacaEnableRemoteConfigNative()),
  FLAG_KOMPILASI: {
    FF_A: true,
    FF_B: false,
    FF_C: false,
  },
  KUNCI_REMOTE_CONFIG: 'flow_feature_flags',
  FLAG_DEFAULT: FLAG_ALUR_DEFAULT,
  // 0 ms mengizinkan fetch langsung pada eksperimen terkontrol (jeda 30 detik dijaga dari luar)
  INTERVAL_FETCH_MIN_MS: 0,
};
