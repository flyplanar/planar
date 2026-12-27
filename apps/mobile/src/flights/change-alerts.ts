/** Tells the user what changed on one of their flights, unless their instance already does. */
import { isFlightOver, type FlightStatusReport } from '@planar/shared';
import type { FlightRow } from '@/db/flights';
import { getFlightStatus } from '@/db/flight-status';
import { hasFlightWatch } from '@/providers/instance';
import { flightChanges, type FlightChange, type StoredReport } from './changes';

/** Compares an answer with the stored one. The report to store remembers what was told. */
export async function compareWithStored(flight: FlightRow, report: FlightStatusReport): Promise<{ stored: StoredReport; changes: FlightChange[] }> {
  const { changes, told } = flightChanges(await getFlightStatus(flight.id), report);
  return { stored: { ...report, told }, changes };
}

export async function tellChanges(flight: FlightRow, report: FlightStatusReport, changes: FlightChange[]): Promise<void> {
  if (!changes.length || isFlightOver(flight, report, new Date())) return;
  if (await hasFlightWatch(flight.id).catch(() => false)) return;
  const { notifyChanges } = await import('@/notifications/reminders');
  await notifyChanges(flight, changes);
}
