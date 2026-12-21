import { requireOptionalNativeModule } from 'expo-modules-core';

export interface BatterySnapshot {
  level: number;
  charging: boolean;
}

export interface PressureReading {
  pressureHpa: number;
  relativeAltitudeM?: number;
}

export interface AbsoluteAltitudeReading {
  altitudeM: number;
  accuracyM: number;
  precisionM: number;
}

export interface GnssReading {
  satellitesInView: number;
  satellitesUsedInFix: number;
  meanCn0DbHz: number | null;
}

interface NativeSubscription {
  remove(): void;
}

interface NativePlanarSensors {
  addListener(name: string, listener: (event: unknown) => void): NativeSubscription;
  isPressureAvailableAsync(): Promise<boolean>;
  isAbsoluteAltitudeAvailableAsync(): Promise<boolean>;
  getBatterySnapshotAsync(): Promise<BatterySnapshot>;
}

const native = requireOptionalNativeModule<NativePlanarSensors>('PlanarSensors');

export const isNativeSensorsAvailable = native !== null;

export async function isPressureAvailable(): Promise<boolean> {
  return native ? native.isPressureAvailableAsync() : false;
}

export async function isAbsoluteAltitudeAvailable(): Promise<boolean> {
  return native ? native.isAbsoluteAltitudeAvailableAsync() : false;
}

export async function getBatterySnapshot(): Promise<BatterySnapshot | null> {
  if (!native) return null;
  try {
    const value = await native.getBatterySnapshotAsync();
    if (!Number.isFinite(value.level) || value.level < 0 || value.level > 1 || typeof value.charging !== 'boolean') return null;
    return value;
  } catch {
    return null;
  }
}

export function addPressureListener(listener: (reading: PressureReading) => void): NativeSubscription | null {
  if (!native) return null;
  return native.addListener('pressureDidUpdate', (event) => {
    if (event === null || typeof event !== 'object') return;
    const row = event as Record<string, unknown>;
    const pressureHpa = row.pressureHpa;
    const relativeAltitudeM = row.relativeAltitudeM;
    if (typeof pressureHpa !== 'number' || !Number.isFinite(pressureHpa) || pressureHpa <= 0) return;
    listener({
      pressureHpa,
      ...(typeof relativeAltitudeM === 'number' && Number.isFinite(relativeAltitudeM) ? { relativeAltitudeM } : {}),
    });
  });
}

export function addAbsoluteAltitudeListener(listener: (reading: AbsoluteAltitudeReading) => void): NativeSubscription | null {
  if (!native) return null;
  return native.addListener('absoluteAltitudeDidUpdate', (event) => {
    if (event === null || typeof event !== 'object') return;
    const row = event as Record<string, unknown>;
    if (
      typeof row.altitudeM !== 'number' ||
      !Number.isFinite(row.altitudeM) ||
      typeof row.accuracyM !== 'number' ||
      !Number.isFinite(row.accuracyM) ||
      typeof row.precisionM !== 'number' ||
      !Number.isFinite(row.precisionM)
    ) return;
    listener({ altitudeM: row.altitudeM, accuracyM: row.accuracyM, precisionM: row.precisionM });
  });
}

export function addGnssListener(listener: (reading: GnssReading) => void): NativeSubscription | null {
  if (!native) return null;
  return native.addListener('gnssStatusDidUpdate', (event) => {
    if (event === null || typeof event !== 'object') return;
    const row = event as Record<string, unknown>;
    if (
      typeof row.satellitesInView !== 'number' ||
      !Number.isFinite(row.satellitesInView) ||
      typeof row.satellitesUsedInFix !== 'number' ||
      !Number.isFinite(row.satellitesUsedInFix)
    ) return;
    listener({
      satellitesInView: row.satellitesInView,
      satellitesUsedInFix: row.satellitesUsedInFix,
      meanCn0DbHz: typeof row.meanCn0DbHz === 'number' && Number.isFinite(row.meanCn0DbHz) ? row.meanCn0DbHz : null,
    });
  });
}
