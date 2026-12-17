import { describe, expect, it } from 'vitest';
import { LineBuffer, parseLine } from '../src/bluetooth/parse';
import { decodeSfloat, encodeSfloat } from '../src/bluetooth/sfloat';
import { kgPerM3ToPpm, ppmToKgPerM3, roundPpm } from '../src/bluetooth/units';

describe('SFLOAT', () => {
  it('decodes mantissa and exponent', () => {
    expect(decodeSfloat(0x007b)).toBe(123); // 123 × 10^0
    expect(decodeSfloat(0xf07b)).toBe(12.3); // 123 × 10^-1
    expect(decodeSfloat(0xe07b)).toBe(1.23);
    expect(decodeSfloat(0x1005)).toBe(50); // 5 × 10^1
    expect(decodeSfloat(0x0fff)).toBe(-1); // mantissa -1
  });

  it('returns null for special values', () => {
    for (const v of [0x07ff, 0x0800, 0x07fe, 0x0802, 0x0801]) expect(decodeSfloat(v)).toBeNull();
  });

  it('round-trips through the encoder', () => {
    for (const v of [0, 1, 12.3, 0.000034, 2.29e-5, 1500, -4.2]) {
      const decoded = decodeSfloat(encodeSfloat(v))!;
      expect(Math.abs(decoded - v)).toBeLessThanOrEqual(Math.abs(v) * 0.001 + 1e-9);
    }
  });
});

describe('unit conversion', () => {
  it('converts kg/m³ to ppm at 25 °C', () => {
    // 1 ppm CO ≈ 1.145 mg/m³; 1 ppm NO₂ ≈ 1.88 mg/m³.
    expect(kgPerM3ToPpm(1.145e-6, 'co')).toBeCloseTo(1, 2);
    expect(kgPerM3ToPpm(1.881e-6, 'no2')).toBeCloseTo(1, 2);
    expect(kgPerM3ToPpm(ppmToKgPerM3(25, 'co'), 'co')).toBeCloseTo(25, 6);
  });

  it('rounds to meter resolution', () => {
    expect(roundPpm(23.4, 'co')).toBe(23);
    expect(roundPpm(4.26, 'co')).toBe(4.3);
    expect(roundPpm(0.1234, 'no2')).toBe(0.12);
  });

  it('reads a GATT CO value end to end', () => {
    const raw = encodeSfloat(ppmToKgPerM3(30, 'co'));
    expect(roundPpm(kgPerM3ToPpm(decodeSfloat(raw)!, 'co'), 'co')).toBe(30);
  });
});

describe('text meter lines', () => {
  it('parses common formats', () => {
    expect(parseLine('CO=12.3 NO2=0.15')).toEqual({ coPpm: 12.3, no2Ppm: 0.15 });
    expect(parseLine('co: 9 ppm, no2: 150 ppb')).toEqual({ coPpm: 9, no2Ppm: 0.15 });
    expect(parseLine('CO 21,5')).toEqual({ coPpm: 21.5, no2Ppm: null });
    expect(parseLine('{"co": 7, "no2_ppb": 80}')).toEqual({ coPpm: 7, no2Ppm: 0.08 });
    expect(parseLine('{"CO_ppm": 4.5}')).toEqual({ coPpm: 4.5, no2Ppm: null });
  });

  it('ignores noise', () => {
    expect(parseLine('')).toBeNull();
    expect(parseLine('battery 87%')).toBeNull();
    expect(parseLine('{broken')).toBeNull();
    expect(parseLine('{"temp": 4}')).toBeNull();
  });

  it('reassembles lines split across notifications', () => {
    const buf = new LineBuffer();
    expect(buf.push('CO=1')).toEqual([]);
    expect(buf.push('2 NO2=0.1\r\nCO=')).toEqual(['CO=12 NO2=0.1']);
    expect(buf.push('3\n')).toEqual(['CO=3']);
  });
});
