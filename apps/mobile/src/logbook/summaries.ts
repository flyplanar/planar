import { summarizeTrack, type TrackSummary } from '@planar/stats';
import { listEndedTracks, loadPoints, saveTrackSummary, type LoggedTrack } from '@/db/tracks';

export interface LogbookEntry extends LoggedTrack {
  stats: TrackSummary;
}

/** Bump when TrackSummary changes, so cached summaries are recomputed. */
const SUMMARY_VERSION = 1;

/** Summary of a track, computed once from its points and cached in the database. */
export async function summaryOf(track: LoggedTrack): Promise<TrackSummary> {
  if (track.summary) {
    try {
      const cached = JSON.parse(track.summary) as TrackSummary & { v?: number };
      if (cached.v === SUMMARY_VERSION) return cached;
    } catch {
      // Recompute below.
    }
  }
  const stats = summarizeTrack(await loadPoints(track.id));
  await saveTrackSummary(track.id, { ...stats, v: SUMMARY_VERSION });
  return stats;
}

export async function loadLogbook(): Promise<LogbookEntry[]> {
  const tracks = await listEndedTracks();
  const out: LogbookEntry[] = [];
  for (const t of tracks) out.push({ ...t, stats: await summaryOf(t) });
  return out;
}
