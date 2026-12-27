/** A cancelled flight: said once, shown until its time has passed, and never in the logbook. */
import { isFlightOver, type FlightStatusReport } from '@planar/shared';
import { getFlight, setFlightCancelled } from '@/db/flights';
import { hasFlightWatch } from '@/providers/instance';

export async function followCancellation(flightId: string, report: FlightStatusReport): Promise<void> {
  const flight = await getFlight(flightId);
  if (!flight) return;
  const cancelled = report.status === 'cancelled';
  // An unclear answer does not bring a cancelled flight back.
  if (cancelled === (flight.cancelled_at !== null) || (!cancelled && report.status === 'unknown')) return;
  await setFlightCancelled(flightId, cancelled ? Date.now() : null);
  const { notifyCancellation, syncReminders } = await import('@/notifications/reminders');
  // The instance that watches the flight already sends its own notification.
  const told = isFlightOver(flight, report, new Date()) || (await hasFlightWatch(flightId).catch(() => false));
  if (!told) await notifyCancellation(flight, cancelled);
  void syncReminders();
}
