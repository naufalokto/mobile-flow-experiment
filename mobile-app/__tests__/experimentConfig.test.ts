import {
  evaluasiFlagAlurDariJson,
  evaluasiPetaFlagAlur,
  tentukanStrategiRilis,
} from '../src/config/experimentConfig';
import { cariDefinisiAlur } from '../src/flows/flowRegistry';

describe('Skenario S1: Transisi Flow A -> Flow B', () => {
  test('state awal default aktif pada flow_a', () => {
    const kunciAwal = evaluasiFlagAlurDariJson(
      '{"FF_A":true,"FF_B":false,"FF_C":false}',
    );
    expect(kunciAwal).toBe('flow_a');
    expect(cariDefinisiAlur(kunciAwal).id).toBe('flow_a');
  });

  test('berpindah ke flow_b saat FF_B diaktifkan (JSON & compile-time)', () => {
    const dariJson = evaluasiFlagAlurDariJson(
      '{"FF_A":false,"FF_B":true,"FF_C":false}',
    );
    const dariKompilasi = evaluasiPetaFlagAlur({
      FF_A: false,
      FF_B: true,
      FF_C: false,
    });
    expect(dariJson).toBe('flow_b');
    expect(dariKompilasi).toBe('flow_b');
    expect(cariDefinisiAlur(dariJson).id).toBe('flow_b');
  });
});

describe('Skenario S2: Transisi Flow B -> Flow C', () => {
  test('berpindah ke flow_c saat FF_C diaktifkan (JSON & compile-time)', () => {
    const dariJson = evaluasiFlagAlurDariJson(
      '{"FF_A":false,"FF_B":false,"FF_C":true}',
    );
    const dariKompilasi = evaluasiPetaFlagAlur({
      FF_A: false,
      FF_B: false,
      FF_C: true,
    });
    expect(dariJson).toBe('flow_c');
    expect(dariKompilasi).toBe('flow_c');
    expect(cariDefinisiAlur(dariJson).id).toBe('flow_c');
  });
});

describe('Skenario S3: Rollback / Transisi Flow C -> Flow A', () => {
  test('rollback eksplisit ke flow_a (FF_A=true, FF_B=false, FF_C=false)', () => {
    const kunci = evaluasiFlagAlurDariJson(
      '{"FF_A":true,"FF_B":false,"FF_C":false}',
    );
    expect(kunci).toBe('flow_a');
    expect(cariDefinisiAlur(kunci).id).toBe('flow_a');
  });

  test('rollback darurat dengan mematikan semua flag (all-false) tetap aman ke flow_a', () => {
    const kunci = evaluasiFlagAlurDariJson(
      '{"FF_A":false,"FF_B":false,"FF_C":false}',
    );
    expect(kunci).toBe('flow_a');
    expect(cariDefinisiAlur(kunci).id).toBe('flow_a');
  });
});

describe('Pengaman Fallback & Konflik State (Lapis 1, 2, 3)', () => {
  test('Lapis 1: JSON kosong atau spasi fallback ke flow_a', () => {
    expect(evaluasiFlagAlurDariJson('')).toBe('flow_a');
    expect(evaluasiFlagAlurDariJson('   ')).toBe('flow_a');
  });

  test('Lapis 1: JSON rusak atau bukan objek fallback ke flow_a', () => {
    expect(evaluasiFlagAlurDariJson('{bad-json')).toBe('flow_a');
    expect(evaluasiFlagAlurDariJson('null')).toBe('flow_a');
    expect(evaluasiFlagAlurDariJson('["FF_B"]')).toBe('flow_a');
    expect(evaluasiFlagAlurDariJson('"flow_b"')).toBe('flow_a');
  });

  test('Lapis 2 (Precedence Guard FF_C > FF_B > FF_A): konflik semua true -> flow_c', () => {
    expect(
      evaluasiFlagAlurDariJson('{"FF_A":true,"FF_B":true,"FF_C":true}'),
    ).toBe('flow_c');
    expect(
      evaluasiPetaFlagAlur({ FF_A: false, FF_B: true, FF_C: true }),
    ).toBe('flow_c');
    expect(
      evaluasiPetaFlagAlur({ FF_A: true, FF_B: true, FF_C: false }),
    ).toBe('flow_b');
  });

  test('Lapis 3 (All-False Guard): semua false -> flow_a', () => {
    expect(
      evaluasiPetaFlagAlur({ FF_A: false, FF_B: false, FF_C: false }),
    ).toBe('flow_a');
  });
});

describe('Pemetaan Flavor Android (baseline vs flagged)', () => {
  test('baseline (ENABLE_REMOTE_CONFIG=false) -> version_release', () => {
    expect(tentukanStrategiRilis(false)).toBe('version_release');
  });

  test('flagged (ENABLE_REMOTE_CONFIG=true) atau undefined -> feature_flag', () => {
    expect(tentukanStrategiRilis(true)).toBe('feature_flag');
    expect(tentukanStrategiRilis(undefined)).toBe('feature_flag');
  });
});
