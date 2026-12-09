import { apakahKunciAlurValid } from '../config/experimentConfig';
import { ALUR_A } from './FlowA';
import { ALUR_B } from './FlowB';
import { ALUR_C } from './FlowC';
import { DefinisiAlur, IdAlur } from './types';

// Peta terpusat seluruh alur eksperimen
export const DAFTAR_ALUR: Record<IdAlur, DefinisiAlur> = {
  flow_a: ALUR_A,
  flow_b: ALUR_B,
  flow_c: ALUR_C,
};

// Resolver terpusat dengan fallback aman ke 'flow_a' jika kunci tidak dikenal
export function cariDefinisiAlur(
  kunciMentah: string,
  cadangan: IdAlur = 'flow_a',
): DefinisiAlur {
  if (apakahKunciAlurValid(kunciMentah)) {
    return DAFTAR_ALUR[kunciMentah];
  }
  return DAFTAR_ALUR[cadangan];
}
