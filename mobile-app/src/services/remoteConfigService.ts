import {
  evaluasiFlagAlurDariJson,
  evaluasiPetaFlagAlur,
  KONFIGURASI_EKSPERIMEN,
  KunciAlur,
} from '../config/experimentConfig';

type InstansRemoteConfig = {
  setConfigSettings: (pengaturan: {
    minimumFetchIntervalMillis: number;
  }) => Promise<void>;
  setDefaults: (nilaiBawaan: Record<string, string>) => Promise<null>;
  fetchAndActivate: () => Promise<boolean>;
  activate: () => Promise<boolean>;
  getString: (kunci: string) => string;
  onConfigUpdated?: (
    pendengar: (
      kejadian?: { updatedKeys?: string[] },
      err?: Error,
    ) => void | Promise<void>,
  ) => () => void;
};

const JSON_FLAG_DEFAULT = JSON.stringify(KONFIGURASI_EKSPERIMEN.FLAG_DEFAULT);
const ALUR_FALLBACK_DEFAULT: KunciAlur = evaluasiPetaFlagAlur(
  KONFIGURASI_EKSPERIMEN.FLAG_DEFAULT,
);

function ambilInstansRemoteConfig(): InstansRemoteConfig | null {
  try {
    // Gunakan lazy require agar flavor baseline atau mode tanpa native Firebase tetap aman tanpa crash
    const modul = require('@react-native-firebase/remote-config');
    const fungsiRemoteConfig = modul?.default ?? modul;
    if (typeof fungsiRemoteConfig === 'function') {
      return fungsiRemoteConfig() as InstansRemoteConfig;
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
  const remoteConfig = ambilInstansRemoteConfig();
  if (!remoteConfig) {
    return cadangan;
  }
  const jsonMentah = remoteConfig.getString(
    KONFIGURASI_EKSPERIMEN.KUNCI_REMOTE_CONFIG,
  );
  if (!jsonMentah?.trim()) {
    return cadangan;
  }
  return evaluasiFlagAlurDariJson(jsonMentah);
}

// Inisialisasi Remote Config + Lapis 4 (Offline / Fetch Failure Guard):
// memasang default JSON lokal; jika fetch gagal, tetap mempertahankan cache/default terakhir
// lalu memprosesnya melalui evaluator tunggal yang sama.
export async function inisialisasiDanAmbilAlur(
  alurBawaan: KunciAlur = ALUR_FALLBACK_DEFAULT,
): Promise<{ alur: KunciAlur; berhasilAmbil: boolean; err?: string }> {
  const remoteConfig = ambilInstansRemoteConfig();
  if (!remoteConfig) {
    return {
      alur: alurBawaan,
      berhasilAmbil: false,
      err: 'Modul native Remote Config tidak tersedia (mode baseline/offline)',
    };
  }

  try {
    await remoteConfig.setConfigSettings({
      minimumFetchIntervalMillis: KONFIGURASI_EKSPERIMEN.INTERVAL_FETCH_MIN_MS,
    });
    await remoteConfig.setDefaults({
      [KONFIGURASI_EKSPERIMEN.KUNCI_REMOTE_CONFIG]: JSON_FLAG_DEFAULT,
    });
    const berhasilAmbil = await remoteConfig.fetchAndActivate();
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
  const remoteConfig = ambilInstansRemoteConfig();
  if (!remoteConfig) {
    return {
      alur: cadangan,
      berhasilAmbil: false,
      err: 'Modul native Remote Config tidak tersedia',
    };
  }

  try {
    const berhasilAmbil = await remoteConfig.fetchAndActivate();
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

export function berlanggananPembaruanAlur(
  saatAlurDiperbarui: (alur: KunciAlur) => void,
  saatErr?: (pesanErr: string) => void,
): () => void {
  const remoteConfig = ambilInstansRemoteConfig();
  if (!remoteConfig || typeof remoteConfig.onConfigUpdated !== 'function') {
    return () => {};
  }

  try {
    const berhentiLangganan = remoteConfig.onConfigUpdated(
      async (_kejadian, err) => {
        if (err) {
          saatErr?.(err.message);
          return;
        }
        try {
          await remoteConfig.activate();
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
    );
    return typeof berhentiLangganan === 'function'
      ? berhentiLangganan
      : () => {};
  } catch (err) {
    const pesan = err instanceof Error ? err.message : String(err);
    saatErr?.(pesan);
    return () => {};
  }
}
