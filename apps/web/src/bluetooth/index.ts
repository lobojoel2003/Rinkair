/**
 * Optional Bluetooth meter support through Web Bluetooth (Chrome and Edge on
 * Android, ChromeOS, Windows and macOS; not available in iOS Safari).
 *
 * Adapters:
 * - `ess`: the Bluetooth SIG Environmental Sensing Service (0x181A) with the
 *   Carbon Monoxide Concentration (0x2BD0) and Nitrogen Dioxide Concentration
 *   (0x2BD2) characteristics, medfloat16 in kg/m³.
 * - `uart`: Nordic UART Service text lines such as `CO=12 NO2=0.15`, for
 *   DIY and bridge devices.
 * - `simulator`: a fake meter for training and demos.
 */
import { LineBuffer, parseLine } from './parse';
import { decodeSfloat } from './sfloat';
import { kgPerM3ToPpm, roundPpm } from './units';

export interface MeterReading {
  coPpm: number | null;
  no2Ppm: number | null;
  at: number;
}

export interface Meter {
  name: string;
  adapter: AdapterId;
  latest: MeterReading | null;
  onReading(cb: (r: MeterReading) => void): () => void;
  onDisconnect(cb: () => void): () => void;
  disconnect(): void;
}

export type AdapterId = 'ess' | 'uart' | 'simulator';

export const ESS_SERVICE = 0x181a;
export const CO_CONCENTRATION = 0x2bd0;
export const NO2_CONCENTRATION = 0x2bd2;
export const NUS_SERVICE = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
export const NUS_TX = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';

export const ADAPTERS: { id: AdapterId; name: string; description: string }[] = [
  {
    id: 'ess',
    name: 'Standard gas sensor',
    description: 'Bluetooth Environmental Sensing meters that report CO and NO₂ concentration.',
  },
  {
    id: 'uart',
    name: 'Text meter (UART)',
    description:
      'Meters or bridges that send lines like “CO=12 NO2=0.15” over the Nordic UART service.',
  },
  {
    id: 'simulator',
    name: 'Practice meter',
    description: 'A simulated meter for training. Do not use for real records.',
  },
];

export function bluetoothAvailable(): boolean {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
}

class BaseMeter implements Meter {
  latest: MeterReading | null = null;
  private readonly readingCbs = new Set<(r: MeterReading) => void>();
  private readonly disconnectCbs = new Set<() => void>();
  constructor(
    readonly name: string,
    readonly adapter: AdapterId,
    private readonly close: () => void,
  ) {}

  emit(partial: Partial<Omit<MeterReading, 'at'>>): void {
    const next: MeterReading = {
      coPpm: partial.coPpm !== undefined ? partial.coPpm : (this.latest?.coPpm ?? null),
      no2Ppm: partial.no2Ppm !== undefined ? partial.no2Ppm : (this.latest?.no2Ppm ?? null),
      at: Date.now(),
    };
    this.latest = next;
    this.readingCbs.forEach((cb) => cb(next));
  }

  ended(): void {
    this.disconnectCbs.forEach((cb) => cb());
  }

  onReading(cb: (r: MeterReading) => void) {
    this.readingCbs.add(cb);
    return () => void this.readingCbs.delete(cb);
  }

  onDisconnect(cb: () => void) {
    this.disconnectCbs.add(cb);
    return () => void this.disconnectCbs.delete(cb);
  }

  disconnect(): void {
    this.close();
    this.ended();
  }
}

async function connectEss(): Promise<Meter> {
  const device = await navigator.bluetooth.requestDevice({
    filters: [{ services: [ESS_SERVICE] }],
    optionalServices: [ESS_SERVICE],
  });
  const server = await device.gatt!.connect();
  const service = await server.getPrimaryService(ESS_SERVICE);
  const meter = new BaseMeter(device.name ?? 'Gas sensor', 'ess', () => device.gatt?.disconnect());
  device.addEventListener('gattserverdisconnected', () => meter.ended());
  let found = 0;
  for (const [uuid, gas] of [
    [CO_CONCENTRATION, 'co'],
    [NO2_CONCENTRATION, 'no2'],
  ] as const) {
    let ch: BluetoothRemoteGATTCharacteristic;
    try {
      ch = await service.getCharacteristic(uuid);
    } catch {
      continue;
    }
    found++;
    const handle = (view: DataView) => {
      const kg = decodeSfloat(view.getUint16(0, true));
      const ppm = kg === null ? null : roundPpm(kgPerM3ToPpm(kg, gas), gas);
      meter.emit(gas === 'co' ? { coPpm: ppm } : { no2Ppm: ppm });
    };
    if (ch.properties.notify) {
      ch.addEventListener('characteristicvaluechanged', (e) => {
        const value = (e.target as BluetoothRemoteGATTCharacteristic).value;
        if (value) handle(value);
      });
      await ch.startNotifications();
    }
    if (ch.properties.read) handle(await ch.readValue());
  }
  if (found === 0) {
    device.gatt?.disconnect();
    throw new Error(
      'This sensor does not report carbon monoxide or nitrogen dioxide concentration.',
    );
  }
  return meter;
}

async function connectUart(): Promise<Meter> {
  const device = await navigator.bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: [NUS_SERVICE],
  });
  const server = await device.gatt!.connect();
  const service = await server.getPrimaryService(NUS_SERVICE);
  const tx = await service.getCharacteristic(NUS_TX);
  const meter = new BaseMeter(device.name ?? 'Text meter', 'uart', () => device.gatt?.disconnect());
  device.addEventListener('gattserverdisconnected', () => meter.ended());
  const decoder = new TextDecoder();
  const lines = new LineBuffer();
  tx.addEventListener('characteristicvaluechanged', (e) => {
    const value = (e.target as BluetoothRemoteGATTCharacteristic).value;
    if (!value) return;
    for (const line of lines.push(decoder.decode(value, { stream: true }))) {
      const parsed = parseLine(line);
      if (parsed) meter.emit(parsed);
    }
  });
  await tx.startNotifications();
  return meter;
}

function connectSimulator(): Promise<Meter> {
  const handle: { timer?: ReturnType<typeof setInterval> } = {};
  const meter = new BaseMeter('Practice meter', 'simulator', () => clearInterval(handle.timer));
  let co = 8 + Math.random() * 4;
  const tick = () => {
    co = Math.max(2, co + (Math.random() - 0.5) * 1.5);
    meter.emit({
      coPpm: Math.round(co * 10) / 10,
      no2Ppm: Math.round((0.08 + Math.random() * 0.06) * 100) / 100,
    });
  };
  tick();
  handle.timer = setInterval(tick, 2000);
  return Promise.resolve(meter);
}

export async function connectMeter(adapter: AdapterId): Promise<Meter> {
  if (adapter === 'simulator') return connectSimulator();
  if (!bluetoothAvailable())
    throw new Error(
      'This browser cannot use Bluetooth. Try Chrome or Edge on Android or a computer.',
    );
  return adapter === 'ess' ? connectEss() : connectUart();
}
