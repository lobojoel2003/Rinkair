/**
 * IEEE 11073-20601 16-bit SFLOAT ("medfloat16" in the Bluetooth GATT
 * Specification Supplement): a 4-bit signed base-10 exponent followed by a
 * 12-bit signed mantissa. Special values (NaN, NRes, ±INFINITY, reserved)
 * decode to null.
 */
const SPECIAL = new Set([0x07fe, 0x07ff, 0x0800, 0x0801, 0x0802]);

export function decodeSfloat(raw: number): number | null {
  const word = raw & 0xffff;
  const mantissaBits = word & 0x0fff;
  let exponent = word >> 12;
  if (exponent >= 0x8) exponent -= 0x10;
  if (exponent === 0 && SPECIAL.has(mantissaBits)) return null;
  const mantissa = mantissaBits >= 0x0800 ? mantissaBits - 0x1000 : mantissaBits;
  const value = mantissa * 10 ** exponent;
  return exponent < 0 ? Number(value.toFixed(-exponent)) : value;
}

/** Encodes a value as SFLOAT (used by tests and the simulator). */
export function encodeSfloat(value: number): number {
  for (let exponent = -8; exponent <= 7; exponent++) {
    const mantissa = Math.round(value / 10 ** exponent);
    if (
      mantissa >= -2046 &&
      mantissa <= 2045 &&
      Math.abs(mantissa * 10 ** exponent - value) < 10 ** exponent / 2 + 1e-12
    ) {
      return (((exponent & 0xf) << 12) | (mantissa & 0x0fff)) & 0xffff;
    }
  }
  return 0x07ff;
}
