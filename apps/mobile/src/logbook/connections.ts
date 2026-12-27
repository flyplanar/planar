/** Connections in the logbook, whose list runs from the latest flight to the earliest. */
import { connectionBetween, type Connection, type FlightLeg } from '@planar/shared';

export interface Linkable {
  /** What tells a connection; null for a track without a flight. */
  leg: FlightLeg | null;
  /** The same with the times it was saved with, when `leg` holds the real ones. */
  planned?: FlightLeg | null;
  sortAt: number;
  /** Connection from the flight listed just below, which was flown before. */
  connection: Connection | null;
}

function between(first: Linkable, next: Linkable): Connection | null {
  if (!first.leg || !next.leg) return null;
  const found = connectionBetween(first.leg, null, next.leg, null);
  if (found || !first.planned || !next.planned) return found;
  // Real times of one flight against the planned ones of the other can cross: both were flown, for a time nobody knows.
  const planned = connectionBetween(first.planned, null, next.planned, null);
  return planned && { ...planned, minutes: null };
}

/** Notes the connections of a list sorted by time, and puts flights of one day without a time in the order they must have been flown. */
export function linkConnections<T extends Linkable>(sorted: readonly T[]): T[] {
  const items: T[] = [];
  for (const item of sorted) {
    let at = items.length;
    // Same instant means no time is known: the flight that leads to the other one goes below it.
    while (at > 0 && items[at - 1]!.sortAt === item.sortAt && between(items[at - 1]!, item) && !between(item, items[at - 1]!)) at--;
    items.splice(at, 0, item);
  }
  return items.map((item, index) => {
    const before = items[index + 1];
    return { ...item, connection: before ? between(before, item) : null };
  });
}
