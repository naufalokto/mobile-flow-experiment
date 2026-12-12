import {
  evaluasiFlagAlurDariJson,
  evaluasiPetaFlagAlur,
  KONFIGURASI_EKSPERIMEN,
  KunciAlur,
} from '../config/experimentConfig';

type PengaturanRemoteConfig = {
  minimumFetchIntervalMillis: number;
  fetchTimeoutMillis?: number;
};

type InstansRemoteConfig = {
  settings: PengaturanRemoteConfig;
  defaultConfig: Record<string, string | number | boolean>;
};

type ObserverPembaruanConfig = {
  next: (pembaruan: unknown) => void | Promise<void>;
  error: (err: Error) => void;
  complete: () => void;
};

type ModulRemoteConfigV27 = {
  getRemoteConfig: () => InstansRemoteConfig;
  fetchAndActivate: (instans: InstansRemoteConfig) => Promise<boolean>;
  activate: (instans: InstansRemoteConfig) => Promise<boolean>;
  getString: (instans: InstansRemoteConfig, kunci: string) => string;
  onConfigUpdate?: (
    instans: InstansRemoteConfig,
    observer: ObserverPembaruanConfig,
  ) => () => void;
};

const JSON_FLAG_DEFAULT = JSON.stringify(KONFIGURASI_EKSPERIMEN.FLAG_DEFAULT);
const ALUR_FALLBACK_DEFAULT: KunciAlur = evaluasiPetaFlagAlur(
  KONFIGURASI_EKSPERIMEN.FLAG_DEFAULT,
);

function ambilModulDanInstans(): {
  modul: ModulRemoteConfigV27;
  instans: InstansRemoteConfig;
} | null {
  try {
    // Gunakan lazy require agar flavor baseline atau mode tanpa native Firebase tetap aman tanpa crash
    const modul =
      require('@react-native-firebase/remote-config') as Partial<ModulRemoteConfigV27>;
    if (
      typeof modul?.getRemoteConfig === 'function' &&
      typeof modul?.fetchAndActivate === 'function' &&
      typeof modul?.activate === 'function' &&
      typeof modul?.getString === 'function'
    ) {
      const instans = modul.getRemoteConfig();
      return {
        modul: modul as ModulRemoteConfigV27,
        instans,
      };
    }
    return null;
  } catch {
    return null;
  }
}

// Membaca string JSON `flow_feature_flags` dari Remote Config lalu
// mengevaluasinya lewat evaluator tunggal (Lapis 1, 2, 3).
export function bacaAlurAktifDariRemoteConfig(
  cadangan: KunciAlur = ALUR_FALLBACK_DEFAULT,
): KunciAlur {
  const hasil = ambilModulDanInstans();
  if (!hasil) {
    return cadangan;
  }
  const jsonRaw = hasil.modul.getString(
    hasil.instans,
    KONFIGURASI_EKSPERIMEN.KUNCI_REMOTE_CONFIG,
  );
  if (!jsonRaw?.trim()) {
    return cadangan;
  }
  return evaluasiFlagAlurDariJson(jsonRaw);
}

// Inisialisasi Remote Config + Lapis 4 (Offline / Fetch Failure Guard):
// memasang default JSON lokal; jika fetch gagal, tetap mempertahankan cache/default terakhir
// lalu memprosesnya melalui evaluator tunggal yang sama.
export async function inisialisasiDanAmbilAlur(
  alurBawaan: KunciAlur = ALUR_FALLBACK_DEFAULT,
): Promise<{ alur: KunciAlur; berhasilAmbil: boolean; err?: string }> {
  const hasil = ambilModulDanInstans();
  if (!hasil) {
    return {
      alur: alurBawaan,
      berhasilAmbil: false,
      err: 'Modul native Remote Config tidak tersedia (mode baseline/offline)',
    };
  }

  try {
    hasil.instans.settings.minimumFetchIntervalMillis =
      KONFIGURASI_EKSPERIMEN.INTERVAL_FETCH_MIN_MS;
    hasil.instans.defaultConfig = {
      [KONFIGURASI_EKSPERIMEN.KUNCI_REMOTE_CONFIG]: JSON_FLAG_DEFAULT,
    };
    const berhasilAmbil = await hasil.modul.fetchAndActivate(hasil.instans);
    const alur = bacaAlurAktifDariRemoteConfig(alurBawaan);
    return { alur, berhasilAmbil };
  } catch (err) {
    const pesan = err instanceof Error ? err.message : String(err);
    return {
      alur: bacaAlurAktifDariRemoteConfig(alurBawaan),
      berhasilAmbil: false,
      err: pesan,
    };
  }
}

export async function ambilAlurManual(
  cadangan: KunciAlur = ALUR_FALLBACK_DEFAULT,
): Promise<{ alur: KunciAlur; berhasilAmbil: boolean; err?: string }> {
  const hasil = ambilModulDanInstans();
  if (!hasil) {
    return {
      alur: cadangan,
      berhasilAmbil: false,
      err: 'Modul native Remote Config tidak tersedia',
    };
  }

  try {
    const berhasilAmbil = await hasil.modul.fetchAndActivate(hasil.instans);
    const alur = bacaAlurAktifDariRemoteConfig(cadangan);
    return { alur, berhasilAmbil };
  } catch (err) {
    const pesan = err instanceof Error ? err.message : String(err);
    return {
      alur: bacaAlurAktifDariRemoteConfig(cadangan),
      berhasilAmbil: false,
      err: pesan,
    };
  }
}

export function subscribeFirebaseFlow(
  saatAlurDiperbarui: (alur: KunciAlur) => void,
  saatErr?: (pesanErr: string) => void,
): () => void {
  const hasil = ambilModulDanInstans();
  if (!hasil || typeof hasil.modul.onConfigUpdate !== 'function') {
    return () => {};
  }

  try {
    const unsubscribe = hasil.modul.onConfigUpdate(hasil.instans, {
      next: async () => {
        try {
          await hasil.modul.activate(hasil.instans);
          const alurBerikutnya = bacaAlurAktifDariRemoteConfig(
            ALUR_FALLBACK_DEFAULT,
          );
          saatAlurDiperbarui(alurBerikutnya);
        } catch (errAktivasi) {
          const pesan =
            errAktivasi instanceof Error
              ? errAktivasi.message
              : String(errAktivasi);
          saatErr?.(pesan);
        }
      },
      error: err => {
        const pesan = err instanceof Error ? err.message : String(err);
        saatErr?.(pesan);
      },
      complete: () => {},
    });
    return typeof unsubscribe === 'function' ? unsubscribe : () => {};
  } catch (err) {
    const pesan = err instanceof Error ? err.message : String(err);
    saatErr?.(pesan);
    return () => {};
  }
}
