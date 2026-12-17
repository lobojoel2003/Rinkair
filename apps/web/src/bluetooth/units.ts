/** Molar masses in g/mol. */
export const MOLAR_MASS = { co: 28.01, no2: 46.0055 } as const;

const R = 0.0820574; // L·atm/(mol·K)

/**
 * Converts a mass concentration in kg/m³ (the unit of the GATT "Carbon
 * Monoxide Concentration" and "Nitrogen Dioxide Concentration"
 * characteristics) to parts per million by volume, at `tempC` and 1 atm.
 * The 25 °C default follows the usual occupational-exposure convention.
 */
export function kgPerM3ToPpm(kgPerM3: number, gas: 'co' | 'no2', tempC = 25): number {
  const mgPerM3 = kgPerM3 * 1e6;
  const molarVolume = R * (273.15 + tempC);
  return (mgPerM3 * molarVolume) / MOLAR_MASS[gas];
}

export function ppmToKgPerM3(ppm: number, gas: 'co' | 'no2', tempC = 25): number {
  const molarVolume = R * (273.15 + tempC);
  return (ppm * MOLAR_MASS[gas]) / molarVolume / 1e6;
}

/** Rounds to meter resolution: CO in 1 ppm steps above 10, NO₂ in 0.01 ppm steps. */
export function roundPpm(value: number, gas: 'co' | 'no2'): number {
  if (gas === 'co') return value >= 10 ? Math.round(value) : Math.round(value * 10) / 10;
  return Math.round(value * 100) / 100;
}
