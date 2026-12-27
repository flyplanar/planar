/** Consumption of the user's API keys this month, and the limit past which no request leaves. */
import {
  addUsage,
  applyQuota,
  BudgetError,
  currentInstanceUsage,
  currentUsage,
  parseFlightAwareUsage,
  parseInstanceUsage,
  quotaFromHeaders,
  requestCost,
  usageCap,
  type ApiUsage,
  type InstanceUsage,
  type MeteredProvider,
  type QuotaHeaders,
  type StatusProviderId,
} from '@planar/shared';
import { Storage } from 'expo-sqlite/kv-store';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

interface UsageState {
  usage: Partial<Record<MeteredProvider, ApiUsage>>;
  /** Monthly limits chosen by the user. */
  caps: Partial<Record<MeteredProvider, number>>;
  /** Last time FlightAware was asked for its own total (ms). */
  accountAt: number;
  /** What the connected instance last said of its own limits. */
  instance: InstanceUsage | null;
}

export const useApiUsage = create<UsageState>()(
  persist((): UsageState => ({ usage: {}, caps: {}, accountAt: 0, instance: null }), {
    name: 'planar-api-usage',
    // Synchronous, as for the settings: a background run must see what was already spent.
    storage: createJSONStorage(() => ({
      getItem: (key) => Storage.getItemSync(key),
      setItem: (key, value) => Storage.setItemSync(key, value),
      removeItem: (key) => void Storage.removeItemSync(key),
    })),
  }),
);

function update(provider: MeteredProvider, change: (usage: ApiUsage | undefined) => ApiUsage): void {
  useApiUsage.setState((s) => ({ usage: { ...s.usage, [provider]: change(s.usage[provider]) } }));
}

export function setUsageCap(provider: MeteredProvider, cap: number): void {
  useApiUsage.setState((s) => {
    const usage = s.usage[provider];
    // Above the plan known so far: the user may have changed plan, which only the next answer can tell.
    const larger = usage?.limit != null && cap > usage.limit;
    return { caps: { ...s.caps, [provider]: cap }, usage: larger ? { ...s.usage, [provider]: { ...usage, limit: null } } : s.usage };
  });
}

/** Another key is another account: what the previous one used says nothing about it. */
export function forgetUsage(provider: MeteredProvider): void {
  useApiUsage.setState((s) => ({ usage: { ...s.usage, [provider]: undefined }, accountAt: provider === 'flightaware' ? 0 : s.accountAt }));
}

/** Nothing is left to count once the keys are erased. */
export function clearApiUsage(): void {
  useApiUsage.setState({ usage: {}, caps: {}, accountAt: 0, instance: null });
}

/** Another instance, or none: its limits are not those of the previous one. */
export function forgetInstanceUsage(): void {
  useApiUsage.setState({ instance: null });
}

/** Every answer of an instance about a flight says what is used and allowed there; older ones say nothing. */
export function readInstanceUsage(headers: Headers): void {
  const instance = parseInstanceUsage(headers.get('x-planar-usage'), Date.now());
  if (instance) useApiUsage.setState({ instance });
}

export interface UsageSummary extends ApiUsage {
  cap: number;
  exhausted: boolean;
}

export function summarizeUsage(state: Pick<UsageState, 'usage' | 'caps'>, provider: MeteredProvider, now = Date.now()): UsageSummary {
  const usage = currentUsage(state.usage[provider], now);
  const cap = usageCap(provider, state.caps[provider], usage);
  return { ...usage, cap, exhausted: usage.used >= cap };
}

/** Whether the provider's monthly limit is reached. An instance refuses by itself, and still answers from its cache. */
export const isOverBudget = (provider: StatusProviderId): boolean => provider !== 'instance' && summarizeUsage(useApiUsage.getState(), provider).exhausted;

/** Whether less than this share of the limits is used: old flights must not leave today's without requests. An instance asked for one flight decides by itself. */
export function hasRoom(provider: StatusProviderId, share: number): boolean {
  if (provider === 'instance') {
    const { instance } = useApiUsage.getState();
    if (!instance || share >= 1) return true;
    const { day, month } = currentInstanceUsage(instance, Date.now());
    return [day, month].every(({ used, limit }) => limit === null || used < limit * share);
  }
  const { used, cap } = summarizeUsage(useApiUsage.getState(), provider);
  return used < cap * share;
}

/** Refuses a request that would pass the limit, otherwise counts it before it leaves. */
export function spend(provider: MeteredProvider, url: string): number {
  const cost = requestCost(provider, url);
  const { used, cap } = summarizeUsage(useApiUsage.getState(), provider);
  if (cost > 0 && used + cost > cap + 1e-9) throw new BudgetError(provider);
  update(provider, (usage) => addUsage(usage, cost, Date.now()));
  return cost;
}

/** A request that got no answer, or was refused, is not billed. */
export const refund = (provider: MeteredProvider, cost: number): void => {
  update(provider, (usage) => addUsage(usage, -cost, Date.now()));
};

/** What the answer itself says: the plan's quota (RapidAPI) or several pages billed (FlightAware). */
export function correctUsage(provider: MeteredProvider, cost: number, headers: Headers, body: unknown): void {
  if (provider === 'aerodatabox') {
    const found = new Map<string, string>();
    headers.forEach((value, name) => found.set(name.toLowerCase(), value));
    const quota: QuotaHeaders | null = quotaFromHeaders(found, Date.now());
    if (quota) update(provider, (usage) => applyQuota(usage, quota, Date.now()));
  }
  const pages = provider === 'flightaware' ? (body as { num_pages?: unknown } | null)?.num_pages : null;
  if (typeof pages === 'number' && pages > 1) update(provider, (usage) => ({ ...addUsage(usage, cost * (pages - 1), Date.now()), requests: usage?.requests ?? 1 }));
}

const ACCOUNT_INTERVAL_MS = 6 * 3_600_000;

/** FlightAware's own total, free to ask for: it includes the user's other devices and their instance. */
export async function syncFlightAwareUsage(ask: (path: string) => Promise<unknown>, force = false): Promise<void> {
  if (!force && Date.now() - useApiUsage.getState().accountAt < ACCOUNT_INTERVAL_MS) return;
  useApiUsage.setState({ accountAt: Date.now() });
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
  const total = parseFlightAwareUsage(await ask(`/account/usage?start=${start}`));
  if (total !== null) update('flightaware', (usage) => ({ ...currentUsage(usage, Date.now()), used: Math.max(total, currentUsage(usage, Date.now()).used) }));
}
