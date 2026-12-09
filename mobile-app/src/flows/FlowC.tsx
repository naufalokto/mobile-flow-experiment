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

const BATAS_ANGKA_ALPHA = 50;
const BATAS_PANJANG_TEKS_ALPHA = 6;

// Logika inti Flow C: percabangan deterministik (Branch Alpha vs Branch Beta)
export function jalankanLogikaAlurC(inputMentah: string): HasilAlur {
  const inputBersih = inputMentah.trim();
  if (!inputBersih) {
    return {
      idAlur: 'flow_c',
      inputNormal: '',
      keluaran: 'EMPTY_INPUT',
      ringkasan: 'Evaluasi kondisi membutuhkan input yang tidak kosong.',
      valid: false,
      cabang: 'Branch Beta',
      rincian: ['Diarahkan ke Branch Beta karena input kosong.'],
    };
  }

  const nilaiAngka = Number(inputBersih);
  const adalahAngka = !Number.isNaN(nilaiAngka);

  const masukCabangAlpha = adalahAngka
    ? nilaiAngka >= BATAS_ANGKA_ALPHA
    : inputBersih.length >= BATAS_PANJANG_TEKS_ALPHA;

  const cabangTerpilih: 'Branch Alpha' | 'Branch Beta' = masukCabangAlpha
    ? 'Branch Alpha'
    : 'Branch Beta';

  const inputNormal = inputBersih.toUpperCase();
  const keluaran = masukCabangAlpha
    ? `ALPHA::${inputNormal.split('').reverse().join('')}`
    : `BETA::${inputNormal}::LEN=${inputBersih.length}`;

  const penjelasanKondisi = adalahAngka
    ? `Input angka (${nilaiAngka}) ${masukCabangAlpha ? `>= ${BATAS_ANGKA_ALPHA}` : `< ${BATAS_ANGKA_ALPHA}`}`
    : `Panjang teks (${inputBersih.length}) ${masukCabangAlpha ? `>= ${BATAS_PANJANG_TEKS_ALPHA}` : `< ${BATAS_PANJANG_TEKS_ALPHA}`}`;

  return {
    idAlur: 'flow_c',
    inputNormal,
    keluaran,
    ringkasan: `Diarahkan secara deterministik ke ${cabangTerpilih}.`,
    valid: true,
    cabang: cabangTerpilih,
    rincian: [
      `Kondisi: ${penjelasanKondisi}`,
      `Jalur Terpilih: ${cabangTerpilih}`,
      `Hasil Evaluasi: ${keluaran}`,
    ],
  };
}

function KomponenAlurC({ definisiAlur }: PropertiKomponenAlur) {
  const [nilaiInput, setNilaiInput] = useState<string>('75');
  const [hasilEvaluasi, setHasilEvaluasi] = useState<HasilAlur | null>(null);

  const saatEvaluasi = () => {
    setHasilEvaluasi(definisiAlur.jalankanLogika(nilaiInput));
  };

  return (
    <View style={[gaya.kartu, { borderColor: definisiAlur.warnaAksen }]}>
      <View
        style={[gaya.lencana, { backgroundColor: definisiAlur.warnaAksen }]}>
        <Text style={gaya.teksLencana}>FLOW C · PERCABANGAN KONDISIONAL</Text>
      </View>

      <Text style={gaya.judul}>{definisiAlur.label}</Text>
      <Text style={gaya.deskripsi}>{definisiAlur.deskripsi}</Text>

      <View style={gaya.kotakPetunjukAturan}>
        <Text style={gaya.teksPetunjukAturan}>
          Branch Alpha: angka &gt;= {BATAS_ANGKA_ALPHA} ATAU panjang teks &gt;={' '}
          {BATAS_PANJANG_TEKS_ALPHA}
        </Text>
        <Text style={gaya.teksPetunjukAturan}>
          Branch Beta: angka &lt; {BATAS_ANGKA_ALPHA} ATAU panjang teks &lt;{' '}
          {BATAS_PANJANG_TEKS_ALPHA}
        </Text>
      </View>

      <View style={gaya.grupInput}>
        <Text style={gaya.labelInput}>Nilai Input (Angka atau Teks)</Text>
        <TextInput
          style={gaya.kotakInput}
          value={nilaiInput}
          onChangeText={setNilaiInput}
          placeholder="Coba 75, 20, teks-panjang, atau abc"
          placeholderTextColor="#94A3B8"
          autoCapitalize="none"
        />
      </View>

      <Pressable
        style={[gaya.tombol, { backgroundColor: definisiAlur.warnaAksen }]}
        onPress={saatEvaluasi}>
        <Text style={gaya.teksTombol}>Evaluasi Kondisi Cabang</Text>
      </Pressable>

      {hasilEvaluasi ? (
        <View style={gaya.kotakHasil}>
          <View
            style={[
              gaya.pilCabang,
              {
                backgroundColor:
                  hasilEvaluasi.cabang === 'Branch Alpha'
                    ? '#7C3AED'
                    : '#D97706',
              },
            ]}>
            <Text style={gaya.teksPilCabang}>
              {hasilEvaluasi.cabang ?? 'Branch Beta'}
            </Text>
          </View>
          <Text style={gaya.judulHasil}>Hasil: {hasilEvaluasi.keluaran}</Text>
          <Text style={gaya.ringkasanHasil}>{hasilEvaluasi.ringkasan}</Text>
          {hasilEvaluasi.rincian.map(baris => (
            <Text key={baris} style={gaya.barisRincian}>
              • {baris}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export const ALUR_C: DefinisiAlur = {
  id: 'flow_c',
  label: 'Alur Percabangan Kondisional',
  deskripsi:
    'Alur bercabang secara deterministik: mengevaluasi kondisi input lokal untuk memilih jalur Branch Alpha atau Branch Beta.',
  warnaAksen: '#7C3AED',
  warnaLatar: '#F5F3FF',
  jalankanLogika: jalankanLogikaAlurC,
  Komponen: KomponenAlurC,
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
  kotakPetunjukAturan: {
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 2,
  },
  teksPetunjukAturan: {
    fontSize: 12,
    color: '#475569',
  },
  grupInput: {
    gap: 6,
  },
  labelInput: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  kotakInput: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  tombol: {
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
  },
  teksTombol: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  kotakHasil: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 4,
  },
  pilCabang: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginBottom: 4,
  },
  teksPilCabang: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  judulHasil: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  ringkasanHasil: {
    fontSize: 13,
    color: '#334155',
    marginBottom: 4,
  },
  barisRincian: {
    fontSize: 12,
    color: '#475569',
  },
});
