/**
 * Feeds the iOS "Next flight" widget: a timeline with one entry per change (now, each local
 * midnight for a week, and an hour after each known departure), so "Tomorrow" becomes "Today"
 * and a departed flight gives way to the next one without the app running.
 * Android only gets a single snapshot that stays on screen until the next sync, so it shows an
 * absolute date and only carries provider data that cannot outlive its 7-day limit there.
 */
import { localDateString, STATUS_PROVIDER_INFO, type FlightStatusReport } from '@planar/shared';
import { Platform } from 'react-native';
import { formatFlightDate } from '@/components/format';
import { listFlights, type FlightRow } from '@/db/flights';
import { displayFlightNumber } from '@/db/airlines';
import { getFlightStatus, STATUS_MAX_AGE_MS } from '@/db/flight-status';
import i18n, { t } from '@/i18n';
import { useSettings } from '@/settings/store';
import type { NextFlightProps } from './next-flight.types';

const DAYS_AHEAD = 7;
const MAX_FLIGHTS = 8;
/** A flight stays on the widget this long after its known departure. */
const AFTER_DEPARTURE_MS = 60 * 60_000;
const QUIET_STATUSES = new Set(['scheduled', 'on_time', 'unknown']);
const DONE_STATUSES = new Set(['landed', 'arrived']);
let updatesPaused = false;
const activeUpdates = new Set<Promise<void>>();
/**
 * How long an Android snapshot may stay on screen before the background task replaces it. The
 * task asks for hourly runs, but WorkManager defers them under Doze and in the rarer standby
 * buckets (down to about once a day), so provider data must stay valid at least this long.
 */
const ANDROID_REFRESH_MARGIN_MS = 24 * 60 * 60_000;

interface SnapshotOptions {
  /** Show the departure date instead of "Today"/"Tomorrow", which no timeline would update. */
  absoluteDate: boolean;
  /** Extra time the provider data must remain valid past `at`; null leaves it out entirely. */
  providerMarginMs: number | null;
}

const TIMELINE: SnapshotOptions = { absoluteDate: false, providerMarginMs: 0 };

interface Candidate {
  flight: FlightRow;
  report: FlightStatusReport | null;
  departsAt: number;
}

const dayDiff = (from: string, to: string) => {
  const [a, b] = [from, to].map((d) => {
    const [y, m, day] = d.split('-').map(Number) as [number, number, number];
    return Date.UTC(y, m - 1, day);
  });
  return Math.round((b! - a!) / 86_400_000);
};

/** Short weekday and date without the year ("Mon 21 Dec"), compact enough for the widget. */
function shortDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Intl.DateTimeFormat(i18n.language, { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(y, m - 1, d));
}

async function propsAt(at: number, candidates: Candidate[], options: SnapshotOptions = TIMELINE): Promise<NextFlightProps> {
  const today = localDateString(new Date(at));
  const next = candidates.find((c) => {
    if (c.report && DONE_STATUSES.has(c.report.status)) return false;
    // A known departure time decides (a late-evening flight stays past midnight); else the date.
    if (c.departsAt) return at < c.departsAt + AFTER_DEPARTURE_MS;
    return c.flight.departure_date >= today;
  });
  const empty = { emptyTitle: t('widgets.emptyTitle'), emptyHint: t('widgets.emptyHint') };
  if (!next) return { id: '', number: '', from: '', to: '', fromCity: '', toCity: '', when: '', time: '', departsAt: 0, gate: '', status: '', source: '', ...empty };
  const { flight: f } = next;
  const flightNumber = await displayFlightNumber({ carrier: f.carrier, number: f.number });
  // Provider content is shown at most STATUS_MAX_AGE_MS after it was fetched (AeroDataBox terms),
  // including on a snapshot that may stay on screen for providerMarginMs without a refresh.
  const { providerMarginMs } = options;
  const r =
    next.report && providerMarginMs !== null && at + providerMarginMs < next.report.fetchedAt + STATUS_MAX_AGE_MS ? next.report : null;
  const days = dayDiff(today, f.departure_date);
  const when = options.absoluteDate
    ? shortDate(f.departure_date)
    : days <= 0
      ? t('widgets.today')
      : days === 1
        ? t('widgets.tomorrow')
        : days < 7
          ? t('widgets.inDays', { count: days })
          : formatFlightDate(f.departure_date, i18n.language);
  return {
    id: f.id,
    number: flightNumber ?? '',
    from: f.dep_code,
    to: f.arr_code,
    fromCity: f.dep_name,
    toCity: f.arr_name,
    when,
    time: r ? (r.departure.estimatedLocal ?? r.departure.scheduledLocal ?? '') : '',
    departsAt: r ? next.departsAt : 0,
    gate: r?.departure.gate ? t('status.gate', { v: r.departure.gate }) : '',
    status: r?.mayBeCancelled ? t('status.mayBeCancelled') : r && !QUIET_STATUSES.has(r.status) ? t(`status.values.${r.status}`) : '',
    source: r ? (STATUS_PROVIDER_INFO[r.provider]?.name ?? '') : '',
    ...empty,
  };
}

/** Rebuild the iOS timeline or refresh the Android snapshot from the flight list; never throws. */
export async function syncNextFlightWidget(): Promise<void> {
  if (updatesPaused) return;
  const update = doSyncNextFlightWidget();
  activeUpdates.add(update);
  try {
    await update;
  } finally {
    activeUpdates.delete(update);
  }
}

/** Wait for widget writes already in flight and hold off new ones while its data is cleared. */
export async function withWidgetUpdatesPaused<T>(task: () => Promise<T>): Promise<T> {
  updatesPaused = true;
  try {
    await Promise.all([...activeUpdates]);
    return await task();
  } finally {
    updatesPaused = false;
  }
}

async function doSyncNextFlightWidget(): Promise<void> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return;
  try {
    const now = Date.now();
    const { upcoming } = await listFlights(localDateString(new Date(now - 86_400_000)));
    const candidates: Candidate[] = [];
    for (const flight of upcoming.slice(0, MAX_FLIGHTS)) {
      const report = await getFlightStatus(flight.id);
      const iso = report?.departure.gateTime.estimated ?? report?.departure.gateTime.scheduled ?? null;
      candidates.push({ flight, report, departsAt: iso ? Date.parse(iso) : 0 });
    }
    // Same-day legs in departure order when the times are known (the list is in creation order).
    candidates.sort(
      (a, b) =>
        a.flight.departure_date.localeCompare(b.flight.departure_date) ||
        (a.departsAt || Infinity) - (b.departsAt || Infinity) ||
        a.flight.created_at - b.flight.created_at,
    );
    if (Platform.OS === 'android') {
      // Without the background refresh nothing would remove provider data once it expires.
      const { widgetBackgroundUpdates } = useSettings.getState();
      const props = await propsAt(now, candidates, { absoluteDate: true, providerMarginMs: widgetBackgroundUpdates ? ANDROID_REFRESH_MARGIN_MS : null });
      const { default: NextFlight } = await import('./next-flight');
      NextFlight.updateSnapshot(props);
      return;
    }
    const points = new Set<number>([now]);
    const midnight = new Date(now);
    midnight.setHours(0, 0, 0, 0);
    for (let d = 1; d <= DAYS_AHEAD; d++) points.add(new Date(midnight.getFullYear(), midnight.getMonth(), midnight.getDate() + d).getTime());
    for (const c of candidates) {
      if (c.departsAt > now) points.add(c.departsAt);
      if (c.departsAt && c.departsAt + AFTER_DEPARTURE_MS > now) points.add(c.departsAt + AFTER_DEPARTURE_MS);
      if (c.report && c.report.fetchedAt + STATUS_MAX_AGE_MS > now) points.add(c.report.fetchedAt + STATUS_MAX_AGE_MS);
    }
    const entries = await Promise.all(
      [...points].sort((a, b) => a - b).map(async (at) => ({ date: new Date(at), props: await propsAt(at, candidates) })),
    );
    const { default: NextFlight } = await import('./next-flight');
    NextFlight.updateTimeline(entries);
  } catch (e) {
    // Older builds without the native module, or no widget extension: nothing to update.
    if (__DEV__) console.warn('syncNextFlightWidget failed', e);
  }
}
