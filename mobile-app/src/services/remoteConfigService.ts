import {
  apakahKunciAlurValid,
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

export function bacaAlurAktifDariRemoteConfig(
  cadangan: KunciAlur = KONFIGURASI_EKSPERIMEN.ALUR_DEFAULT,
): KunciAlur {
  const remoteConfig = ambilInstansRemoteConfig();
  if (!remoteConfig) {
    return cadangan;
  }
  const nilai = remoteConfig
    .getString(KONFIGURASI_EKSPERIMEN.KUNCI_REMOTE_CONFIG)
    ?.trim();
  return apakahKunciAlurValid(nilai) ? nilai : cadangan;
}

export async function inisialisasiDanAmbilAlur(
  alurBawaan: KunciAlur = KONFIGURASI_EKSPERIMEN.ALUR_DEFAULT,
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
      [KONFIGURASI_EKSPERIMEN.KUNCI_REMOTE_CONFIG]: alurBawaan,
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
  cadangan: KunciAlur = KONFIGURASI_EKSPERIMEN.ALUR_DEFAULT,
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
      alur: cadangan,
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
            KONFIGURASI_EKSPERIMEN.ALUR_DEFAULT,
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
