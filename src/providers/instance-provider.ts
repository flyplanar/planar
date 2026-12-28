/** Which provider the connected instance asks: the app needs it to say what comes with it, and can change it. */
import { parseInstanceProvider, type InstanceProvider } from '@planar/shared';
import { create } from 'zustand';
import { requestWithTimeout } from '@/network/request';
import { clearFlightStatusMemoryCache } from './flight-status';
import { getPlanarInstanceCredentials } from './instance';

/** `null` until the instance has told; an instance too old to tell stays there. */
export const useInstanceProvider = create<{ choice: InstanceProvider | null }>()(() => ({ choice: null }));

async function ask(change?: InstanceProvider['current']): Promise<{ status: number; choice: InstanceProvider | null }> {
  const instance = await getPlanarInstanceCredentials();
  if (!instance) return { status: 401, choice: null };
  return requestWithTimeout(
    `${instance.url}/v1/provider`,
    {
      method: change ? 'PUT' : 'GET',
      headers: { Accept: 'application/json', Authorization: `Bearer ${instance.token}`, ...(change ? { 'Content-Type': 'application/json' } : null) },
      ...(change ? { body: JSON.stringify({ provider: change }) } : null),
      redirect: 'error',
    },
    15_000,
    async (response) => ({ status: response.status, choice: response.ok ? parseInstanceProvider(await response.json()) : null }),
  );
}

export async function refreshInstanceProvider(): Promise<void> {
  const answer = await ask().catch(() => null);
  // Out of reach: what it said last is still the best there is.
  if (answer) useInstanceProvider.setState({ choice: answer.choice });
}

/** For everyone on the instance. */
export async function changeInstanceProvider(provider: InstanceProvider['current']): Promise<'ok' | 'refused' | 'error'> {
  const answer = await ask(provider).catch(() => null);
  if (!answer?.choice) return answer && [403, 409, 422].includes(answer.status) ? 'refused' : 'error';
  useInstanceProvider.setState({ choice: answer.choice });
  // It may have been left alone because of the previous provider's quota.
  clearFlightStatusMemoryCache();
  return 'ok';
}
