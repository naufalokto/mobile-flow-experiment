import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import {
  evaluasiPetaFlagAlur,
  KONFIGURASI_EKSPERIMEN,
  KunciAlur,
  SumberAlur,
} from './src/config/experimentConfig';
import { cariDefinisiAlur } from './src/flows/flowRegistry';
import {
  ambilAlurManual,
  inisialisasiDanAmbilAlur,
  subscribeFirebaseFlow,
} from './src/services/remoteConfigService';
import { kirimPenandaAlurAktif } from './src/utils/expMarker';

function App() {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <LayarEksperimen />
    </SafeAreaProvider>
  );
}

function LayarEksperimen() {
  const jarakAman = useSafeAreaInsets();
  const strategi = KONFIGURASI_EKSPERIMEN.STRATEGI_RILIS;

  // Tentukan alur awal melalui evaluator tunggal (App tidak menyentuh JSON FF_A/FF_B/FF_C langsung)
  const kunciAlurAwal: KunciAlur =
    strategi === 'version_release'
      ? evaluasiPetaFlagAlur(KONFIGURASI_EKSPERIMEN.FLAG_KOMPILASI)
      : evaluasiPetaFlagAlur(KONFIGURASI_EKSPERIMEN.FLAG_DEFAULT);

  const [kunciAlurAktif, setKunciAlurAktif] =
    useState<KunciAlur>(kunciAlurAwal);
  const [sumberAlur, setSumberAlur] = useState<SumberAlur>(
    strategi === 'version_release' ? 'compile_time' : 'remote_config_default',
  );
  const [pesanStatus, setPesanStatus] = useState<string>(
    strategi === 'version_release'
      ? 'Strategi compile-time aktif (version_release)'
      : 'Menghubungkan ke Firebase Remote Config...',
  );
  const [sedangMengambil, setSedangMengambil] = useState<boolean>(false);

  // Ambil definisi & komponen alur aktif secara terpusat dari flowRegistry
  const alurAktif = cariDefinisiAlur(kunciAlurAktif);
  const KomponenAlurAktif = alurAktif.Komponen;

  // Kirim penanda EXP_MARKER (flow, sumber, timestamp) ke Android logcat tepat setelah alur aktif dirender
  useEffect(() => {
    kirimPenandaAlurAktif(alurAktif.id, sumberAlur);
  }, [alurAktif.id, sumberAlur]);

  // Strategi 2 (`feature_flag`): inisialisasi Remote Config & dengarkan pembaruan real-time
  useEffect(() => {
    if (strategi !== 'feature_flag') {
      return;
    }

    let masihTerpasang = true;

    (async () => {
      const hasil = await inisialisasiDanAmbilAlur(
        evaluasiPetaFlagAlur(KONFIGURASI_EKSPERIMEN.FLAG_DEFAULT),
      );
      if (!masihTerpasang) {
        return;
      }
      setKunciAlurAktif(hasil.alur);
      setSumberAlur(
        hasil.berhasilAmbil ? 'remote_config_fetch' : 'remote_config_default',
      );
      setPesanStatus(
        hasil.err
          ? `Fallback Remote Config: ${hasil.err}`
          : hasil.berhasilAmbil
            ? 'Remote Config berhasil diambil & diaktifkan'
            : 'Remote Config aktif (cache/default)',
      );
    })();

    const unsubscribe = subscribeFirebaseFlow(
      alurBerikutnya => {
        if (!masihTerpasang) {
          return;
        }
        setKunciAlurAktif(alurBerikutnya);
        setSumberAlur('remote_config_realtime');
        setPesanStatus(`Pembaruan real-time diterima: ${alurBerikutnya}`);
      },
      pesanErr => {
        if (!masihTerpasang) {
          return;
        }
        setPesanStatus(`Catatan listener real-time: ${pesanErr}`);
      },
    );

    return () => {
      masihTerpasang = false;
      unsubscribe();
    };
  }, [strategi]);

  // Pengambilan manual Remote Config untuk verifikasi
  const saatRefreshManual = useCallback(async () => {
    if (strategi !== 'feature_flag' || sedangMengambil) {
      return;
    }
    setSedangMengambil(true);
    const hasil = await ambilAlurManual(kunciAlurAktif);
    setKunciAlurAktif(hasil.alur);
    setSumberAlur(
      hasil.berhasilAmbil ? 'remote_config_fetch' : 'remote_config_default',
    );
    setPesanStatus(
      hasil.err
        ? `Catatan refresh: ${hasil.err}`
        : `Refresh manual selesai: ${hasil.alur}`,
    );
    setSedangMengambil(false);
  }, [kunciAlurAktif, sedangMengambil, strategi]);

  return (
    <ScrollView
      style={[gaya.akar, { backgroundColor: alurAktif.warnaLatar }]}
      contentContainerStyle={[
        gaya.konten,
        { paddingTop: jarakAman.top + 16, paddingBottom: jarakAman.bottom + 24 },
      ]}>
      {/* Header Status Eksperimen */}
      <View style={gaya.kartuHeader}>
        <Text style={gaya.judulHeader}>Eksperimen Strategi Rilis Alur</Text>
        <View style={gaya.barisHeader}>
          <Text style={gaya.labelHeader}>Mode Strategi:</Text>
          <Text style={gaya.nilaiHeader}>{strategi}</Text>
        </View>
        <View style={gaya.barisHeader}>
          <Text style={gaya.labelHeader}>ID Alur Aktif:</Text>
          <Text style={[gaya.nilaiHeader, { color: alurAktif.warnaAksen }]}>
            {alurAktif.id}
          </Text>
        </View>
        <View style={gaya.barisHeader}>
          <Text style={gaya.labelHeader}>Sumber:</Text>
          <Text style={gaya.nilaiHeader}>{sumberAlur}</Text>
        </View>
        <Text style={gaya.teksStatus}>{pesanStatus}</Text>

        {strategi === 'feature_flag' ? (
          <Pressable
            style={[
              gaya.tombolRefresh,
              sedangMengambil && gaya.tombolNonaktif,
            ]}
            onPress={saatRefreshManual}
            disabled={sedangMengambil}>
            <Text style={gaya.teksTombolRefresh}>
              {sedangMengambil
                ? 'Mengambil Remote Config...'
                : 'Refresh Remote Config'}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {/* Komponen Alur Aktif */}
      <KomponenAlurAktif key={alurAktif.id} definisiAlur={alurAktif} />
    </ScrollView>
  );
}

const gaya = StyleSheet.create({
  akar: {
    flex: 1,
  },
  konten: {
    paddingHorizontal: 16,
    gap: 16,
  },
  kartuHeader: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  judulHeader: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 2,
  },
  barisHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  labelHeader: {
    fontSize: 13,
    color: '#475569',
  },
  nilaiHeader: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  teksStatus: {
    marginTop: 2,
    fontSize: 12,
    color: '#64748B',
  },
  tombolRefresh: {
    marginTop: 8,
    backgroundColor: '#0F172A',
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  tombolNonaktif: {
    opacity: 0.6,
  },
  teksTombolRefresh: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
});

export default App;
