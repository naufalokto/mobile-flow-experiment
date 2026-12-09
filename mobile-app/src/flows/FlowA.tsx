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

const MODULUS_CHECKSUM = 997;

// Hitung checksum sederhana secara determine dari karakter input
function komputasiChecksum(nilai: string): number {
  let totalNilai = 0;
  for (let indeks = 0; indeks < nilai.length; indeks += 1) {
    totalNilai += nilai.charCodeAt(indeks) * (indeks + 1);
  }
  return totalNilai % MODULUS_CHECKSUM;
}

// Logic inti a tanpa percabangan, satu tahap
export function jalankanLogikaAlurA(inputMentah: string): HasilAlur {
  const inputNormal = inputMentah.trim().toUpperCase();
  if (!inputNormal) {
    return {
      idAlur: 'flow_a',
      inputNormal: '',
      keluaran: 'EMPTY_INPUT',
      ringkasan: 'Tahap 1 dilewati: nilai input masih kosong.',
      valid: false,
      rincian: ['Input minimal harus berisi 1 karakter selain spasi.'],
    };
  }

  const nilaiChecksum = komputasiChecksum(inputNormal);
  const keluaran = `A-${inputNormal.length}-${nilaiChecksum}-${inputNormal}`;

  return {
    idAlur: 'flow_a',
    inputNormal,
    keluaran,
    ringkasan: `Transformasi deterministik 1 tahap selesai (${inputNormal.length} karakter).`,
    valid: true,
    rincian: [
      `Hasil normalisasi: ${inputNormal}`,
      `Panjang karakter: ${inputNormal.length}`,
      `Checksum (mod ${MODULUS_CHECKSUM}): ${nilaiChecksum}`,
    ],
  };
}

function KomponenAlurA({ definisiAlur }: PropertiKomponenAlur) {
  const [nilaiInput, setNilaiInput] = useState<string>('sample-01');
  const [hasilEvaluasi, setHasilEvaluasi] = useState<HasilAlur | null>(null);

  const saatJalankan = () => {
    setHasilEvaluasi(definisiAlur.jalankanLogika(nilaiInput));
  };

  return (
    <View style={[gaya.kartu, { borderColor: definisiAlur.warnaAksen }]}>
      <View
        style={[gaya.lencana, { backgroundColor: definisiAlur.warnaAksen }]}>
        <Text style={gaya.teksLencana}>FLOW A · ALUR 1 TAHAP</Text>
      </View>

      <Text style={gaya.judul}>{definisiAlur.label}</Text>
      <Text style={gaya.deskripsi}>{definisiAlur.deskripsi}</Text>

      <View style={gaya.grupInput}>
        <Text style={gaya.labelInput}>Nilai Input</Text>
        <TextInput
          style={gaya.kotakInput}
          value={nilaiInput}
          onChangeText={setNilaiInput}
          placeholder="Masukkan nilai lokal apa saja..."
          placeholderTextColor="#94A3B8"
          autoCapitalize="none"
        />
      </View>

      <Pressable
        style={[gaya.tombol, { backgroundColor: definisiAlur.warnaAksen }]}
        onPress={saatJalankan}>
        <Text style={gaya.teksTombol}>Jalankan Transformasi 1 Tahap</Text>
      </Pressable>

      {hasilEvaluasi ? (
        <View style={gaya.kotakHasil}>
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

export const ALUR_A: DefinisiAlur = {
  id: 'flow_a',
  label: 'Alur 1 Tahap (Single-Stage)',
  deskripsi:
    'Alur pemrosesan lokal langsung 1 tahap: menerima input, menjalankan satu transformasi deterministik, lalu menampilkan hasilnya.',
  warnaAksen: '#1D4ED8',
  warnaLatar: '#EFF6FF',
  jalankanLogika: jalankanLogikaAlurA,
  Komponen: KomponenAlurA,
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
