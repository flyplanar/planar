/** What the instance screen plots. Pure functions: requests live in `providers/instance-overview.ts`. */

export interface InstanceInfo {
  name: string | null;
  version: string | null;
  backup: boolean;
}

export interface BackupContents {
  /** Ids kept by the instance, records in its trash left out. */
  flights: ReadonlySet<string>;
  tracks: ReadonlySet<string>;
  bytes: number;
  /** Null without a limit. */
  quotaBytes: number | null;
}

const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);
const size = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);

/** Reads `GET /v1/instance`; null when the answer is not one of a Planar instance. */
export function readInstanceInfo(body: unknown): InstanceInfo | null {
  const info = record(body);
  if (!info || typeof info.api !== 'number') return null;
  return { name: text(info.name), version: text(info.version), backup: record(info.features)?.backup === true };
}

/** Reads `GET /v1/backup/manifest`; null when the answer is not usable. */
export function readBackupContents(body: unknown): BackupContents | null {
  const manifest = record(body);
  const usage = record(manifest?.usage);
  const bytes = size(usage?.bytes);
  if (!manifest || !usage || bytes === null || !Array.isArray(manifest.flights) || !Array.isArray(manifest.tracks)) return null;
  const ids = (items: unknown[]) =>
    new Set(items.flatMap((item) => {
      const entry = record(item);
      return typeof entry?.id === 'string' && entry.deleted !== true ? [entry.id] : [];
    }));
  return { flights: ids(manifest.flights), tracks: ids(manifest.tracks), bytes, quotaBytes: size(usage.quotaBytes) };
}

/** Part of `ids` the instance has, 0 to 1; 0 when there is nothing to save. */
export function savedShare(ids: readonly string[], saved: ReadonlySet<string>): { saved: number; total: number; share: number } {
  const count = ids.filter((id) => saved.has(id)).length;
  return { saved: count, total: ids.length, share: ids.length ? count / ids.length : 0 };
}

/** Middle value of the response times, which one slow request does not move. */
export function typicalMs(samples: readonly number[]): number | null {
  if (!samples.length) return null;
  const sorted = [...samples].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}
