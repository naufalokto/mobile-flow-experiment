import type React from 'react';
import { KunciAlur } from '../config/experimentConfig';

export type IdAlur = KunciAlur;

export interface HasilAlur {
  readonly idAlur: IdAlur;
  readonly inputNormal: string;
  readonly keluaran: string;
  readonly ringkasan: string;
  readonly valid: boolean;
  readonly cabang?: 'Branch Alpha' | 'Branch Beta';
  readonly rincian: readonly string[];
}

export interface PropertiKomponenAlur {
  readonly definisiAlur: DefinisiAlur;
}

export interface DefinisiAlur {
  readonly id: IdAlur;
  readonly label: string;
  readonly deskripsi: string;
  readonly warnaAksen: string;
  readonly warnaLatar: string;
  readonly jalankanLogika: (inputMentah: string) => HasilAlur;
  readonly Komponen: React.ComponentType<PropertiKomponenAlur>;
}
