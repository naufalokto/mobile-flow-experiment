export type KunciAlur = 'flow_a' | 'flow_b' | 'flow_c';

export type StrategiRilis = 'feature_flag' | 'version_release';

export type SumberAlur =
  | 'compile_time'
  | 'remote_config_default'
  | 'remote_config_fetch'
  | 'remote_config_realtime';

export const DAFTAR_KUNCI_ALUR_VALID: readonly KunciAlur[] = [
  'flow_a',
  'flow_b',
  'flow_c',
] as const;

export function apakahKunciAlurValid(nilai: string): nilai is KunciAlur {
  return (DAFTAR_KUNCI_ALUR_VALID as readonly string[]).includes(nilai);
}

// konfigurasi experiment 1: version release (default) 2: remote config (fetch) + feature flag (realtime) 
export const KONFIGURASI_EKSPERIMEN: {
  readonly STRATEGI_RILIS: StrategiRilis;
  readonly ALUR_KOMPILASI: KunciAlur;
  readonly KUNCI_REMOTE_CONFIG: string;
  readonly ALUR_DEFAULT: KunciAlur;
  readonly INTERVAL_FETCH_MIN_MS: number;
} = {
  STRATEGI_RILIS: 'feature_flag',
  ALUR_KOMPILASI: 'flow_a',
  KUNCI_REMOTE_CONFIG: 'active_flow_key',
  ALUR_DEFAULT: 'flow_a',
  // 0 ms mengizinkan fetch langsung pada eksperimen terkontrol (jeda 30 detik dijaga dari luar)
  INTERVAL_FETCH_MIN_MS: 0,
};
