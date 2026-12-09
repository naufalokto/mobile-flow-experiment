import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  DefinisiAlur,
  HasilAlur,
  PropertiKomponenAlur,
} from './types';

const PANJANG_MINIMAL_INPUT = 4;
const POLA_KARAKTER_VALID = /^[a-zA-Z0-9 _-]+$/;
const DAFTAR_TAHAP = [1, 2, 3] as const;

export interface HasilAturanValidasi {
  readonly id: string;
  readonly label: string;
  readonly lolos: boolean;
}

// Evaluasi 3 aturan validasi lokal secara deterministik
export function evaluasiAturanAlurB(
  inputMentah: string,
): HasilAturanValidasi[] {
  const inputBersih = inputMentah.trim();
  return [
    {
      id: 'tidak_kosong',
      label: 'Aturan 1: Nilai tidak boleh kosong',
      lolos: inputBersih.length > 0,
    },
    {
      id: 'panjang_minimal',
      label: `Aturan 2: Panjang minimal >= ${PANJANG_MINIMAL_INPUT} karakter`,
      lolos: inputBersih.length >= PANJANG_MINIMAL_INPUT,
    },
    {
      id: 'karakter_valid',
      label: 'Aturan 3: Hanya karakter valid (A-Z, 0-9, spasi, _, -)',
      lolos: POLA_KARAKTER_VALID.test(inputBersih),
    },
  ];
}

// Logika inti Flow B: validasi bertahap + ringkasan hasil
export function jalankanLogikaAlurB(inputMentah: string): HasilAlur {
  const inputNormal = inputMentah.trim().replace(/\s+/g, '_').toUpperCase();
  const daftarAturan = evaluasiAturanAlurB(inputMentah);
  const semuaLolos = daftarAturan.every(aturan => aturan.lolos);

  return {
    idAlur: 'flow_b',
    inputNormal,
    keluaran: semuaLolos ? `VALIDATED::${inputNormal}` : 'VALIDATION_FAILED',
    ringkasan: semuaLolos
      ? 'Semua 3 aturan validasi lokal terpenuhi.'
      : 'Ada satu atau lebih aturan validasi lokal yang gagal.',
    valid: semuaLolos,
    rincian: daftarAturan.map(
      aturan => `${aturan.lolos ? 'LOLOS' : 'GAGAL'} - ${aturan.label}`,
    ),
  };
}

function KomponenAlurB({ definisiAlur }: PropertiKomponenAlur) {
  const [tahapAktif, setTahapAktif] = useState<1 | 2 | 3>(1);
  const [nilaiInput, setNilaiInput] = useState<string>('node_42');

  const daftarAturan = evaluasiAturanAlurB(nilaiInput);
  const semuaValid = daftarAturan.every(aturan => aturan.lolos);
  const hasilRingkasan = definisiAlur.jalankanLogika(nilaiInput);

  return (
    <View style={[gaya.kartu, { borderColor: definisiAlur.warnaAksen }]}>
      <View
        style={[gaya.lencana, { backgroundColor: definisiAlur.warnaAksen }]}>
        <Text style={gaya.teksLencana}>
          FLOW B · MULTI-TAHAP (TAHAP {tahapAktif}/3)
        </Text>
      </View>

      <Text style={gaya.judul}>{definisiAlur.label}</Text>
      <Text style={gaya.deskripsi}>{definisiAlur.deskripsi}</Text>

      {/* Indikator Progres 3 Tahap */}
      <View style={gaya.barisTahap}>
        {DAFTAR_TAHAP.map(nomorTahap => (
          <View
            key={nomorTahap}
            style={[
              gaya.chipTahap,
              tahapAktif === nomorTahap && {
                backgroundColor: definisiAlur.warnaAksen,
                borderColor: definisiAlur.warnaAksen,
              },
            ]}>
            <Text
              style={[
                gaya.teksChipTahap,
                tahapAktif === nomorTahap && gaya.teksChipTahapAktif,
              ]}>
              Tahap {nomorTahap}
            </Text>
          </View>
        ))}
      </View>

      {tahapAktif === 1 ? (
        <View style={gaya.kotakTahap}>
          <Text style={gaya.judulTahap}>Tahap 1: Masukkan Input</Text>
          <TextInput
            style={gaya.kotakInput}
            value={nilaiInput}
            onChangeText={setNilaiInput}
            placeholder="Masukkan nilai (minimal 4 karakter)..."
            placeholderTextColor="#94A3B8"
            autoCapitalize="none"
          />
          <Pressable
            style={[
              gaya.tombolUtama,
              { backgroundColor: definisiAlur.warnaAksen },
            ]}
            onPress={() => setTahapAktif(2)}>
            <Text style={gaya.teksTombolUtama}>Lanjut: Validasi Aturan</Text>
          </Pressable>
        </View>
      ) : null}

      {tahapAktif === 2 ? (
        <View style={gaya.kotakTahap}>
          <Text style={gaya.judulTahap}>Tahap 2: Validasi Aturan Lokal</Text>
          {daftarAturan.map(aturan => (
            <View key={aturan.id} style={gaya.barisAturan}>
              <Text
                style={[
                  gaya.statusAturan,
                  { color: aturan.lolos ? '#047857' : '#B91C1C' },
                ]}>
                {aturan.lolos ? 'LOLOS' : 'GAGAL'}
              </Text>
              <Text style={gaya.labelAturan}>{aturan.label}</Text>
            </View>
          ))}
          <View style={gaya.barisNavigasi}>
            <Pressable
              style={gaya.tombolSekunder}
              onPress={() => setTahapAktif(1)}>
              <Text style={gaya.teksTombolSekunder}>Kembali</Text>
            </Pressable>
            <Pressable
              style={[
                gaya.tombolUtama,
                gaya.lebarPenuh,
                { backgroundColor: definisiAlur.warnaAksen },
              ]}
              onPress={() => setTahapAktif(3)}>
              <Text style={gaya.teksTombolUtama}>
                {semuaValid ? 'Lanjut: Ringkasan Hasil' : 'Tetap Lihat Ringkasan'}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {tahapAktif === 3 ? (
        <View style={gaya.kotakTahap}>
          <Text style={gaya.judulTahap}>Tahap 3: Ringkasan Output</Text>
          <Text style={gaya.judulHasil}>Hasil: {hasilRingkasan.keluaran}</Text>
          <Text style={gaya.ringkasanHasil}>{hasilRingkasan.ringkasan}</Text>
          {hasilRingkasan.rincian.map(baris => (
            <Text key={baris} style={gaya.barisRincian}>
              • {baris}
            </Text>
          ))}
          <View style={gaya.barisNavigasi}>
            <Pressable
              style={gaya.tombolSekunder}
              onPress={() => setTahapAktif(2)}>
              <Text style={gaya.teksTombolSekunder}>Kembali</Text>
            </Pressable>
            <Pressable
              style={[
                gaya.tombolUtama,
                gaya.lebarPenuh,
                { backgroundColor: definisiAlur.warnaAksen },
              ]}
              onPress={() => setTahapAktif(1)}>
              <Text style={gaya.teksTombolUtama}>Ulangi Alur</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

export const ALUR_B: DefinisiAlur = {
  id: 'flow_b',
  label: 'Alur Validasi Multi-Tahap',
  deskripsi:
    'Alur berurutan 3 tahap lokal: Tahap 1 input data, Tahap 2 pemeriksaan aturan validasi lokal, dan Tahap 3 ringkasan hasil akhir.',
  warnaAksen: '#047857',
  warnaLatar: '#ECFDF5',
  jalankanLogika: jalankanLogikaAlurB,
  Komponen: KomponenAlurB,
};

const gaya = StyleSheet.create({
  kartu: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 18,
    borderWidth: 2,
    gap: 12,
  },
  lencana: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  teksLencana: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  judul: {
    fontSize: 21,
    fontWeight: '800',
    color: '#0F172A',
  },
  deskripsi: {
    fontSize: 13,
    lineHeight: 19,
    color: '#334155',
  },
  barisTahap: {
    flexDirection: 'row',
    gap: 8,
  },
  chipTahap: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
  },
  teksChipTahap: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  teksChipTahapAktif: {
    color: '#FFFFFF',
  },
  kotakTahap: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  judulTahap: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  kotakInput: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
    backgroundColor: '#FFFFFF',
  },
  barisAturan: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusAturan: {
    fontSize: 12,
    fontWeight: '800',
    width: 46,
  },
  labelAturan: {
    fontSize: 12,
    color: '#334155',
    flex: 1,
  },
  barisNavigasi: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  lebarPenuh: {
    flex: 1,
  },
  tombolUtama: {
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  teksTombolUtama: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  tombolSekunder: {
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  teksTombolSekunder: {
    color: '#0F172A',
    fontSize: 13,
    fontWeight: '600',
  },
  judulHasil: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  ringkasanHasil: {
    fontSize: 13,
    color: '#334155',
  },
  barisRincian: {
    fontSize: 12,
    color: '#475569',
  },
});
