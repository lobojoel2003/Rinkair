export interface ParsedReading {
  coPpm: number | null;
  no2Ppm: number | null;
}

const NUM = String.raw`(-?\d+(?:[.,]\d+)?)`;

function num(text: string): number {
  return Number(text.replace(',', '.'));
}

/**
 * Parses one line of text from a DIY or serial-over-Bluetooth meter. Accepts
 * `CO=12.3 NO2=0.15`, `CO:12 ppm, NO2:150 ppb`, `co 12 no2 0.1` and JSON such
 * as `{"co":12.3,"no2":0.15}`. NO₂ in ppb is converted to ppm.
 */
export function parseLine(line: string): ParsedReading | null {
  const text = line.trim();
  if (!text) return null;
  if (text.startsWith('{')) {
    try {
      const obj = JSON.parse(text) as Record<string, unknown>;
      const pick = (...keys: string[]) => {
        for (const k of Object.keys(obj)) if (keys.includes(k.toLowerCase())) return Number(obj[k]);
        return null;
      };
      const co = pick('co', 'co_ppm', 'coppm');
      let no2 = pick('no2', 'no2_ppm', 'no2ppm');
      const no2ppb = pick('no2_ppb', 'no2ppb');
      if (no2 === null && no2ppb !== null) no2 = no2ppb / 1000;
      if ((co === null || Number.isNaN(co)) && (no2 === null || Number.isNaN(no2))) return null;
      return {
        coPpm: co !== null && Number.isFinite(co) ? co : null,
        no2Ppm: no2 !== null && Number.isFinite(no2) ? no2 : null,
      };
    } catch {
      return null;
    }
  }
  const co = new RegExp(String.raw`\bco\b\s*[:=]?\s*${NUM}\s*(ppm|ppb)?`, 'i').exec(text);
  const no2 = new RegExp(String.raw`\bno2\b\s*[:=]?\s*${NUM}\s*(ppm|ppb)?`, 'i').exec(text);
  if (!co && !no2) return null;
  const scale = (m: RegExpExecArray | null) => (m?.[2]?.toLowerCase() === 'ppb' ? 1 / 1000 : 1);
  return {
    coPpm: co ? num(co[1]!) * scale(co) : null,
    no2Ppm: no2 ? Math.round(num(no2[1]!) * scale(no2) * 1000) / 1000 : null,
  };
}

/** Splits a stream of text chunks into complete lines. */
export class LineBuffer {
  private buffer = '';
  push(chunk: string): string[] {
    this.buffer += chunk;
    const parts = this.buffer.split(/\r?\n/);
    this.buffer = parts.pop() ?? '';
    if (this.buffer.length > 1000) this.buffer = '';
    return parts;
  }
}
