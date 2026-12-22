/** Read-only questions the instance screen asks the user's own server while it is open. */
import { untrustedCertificate } from '@/network/instance-certificate';
import { acceptedRisk } from '@/network/instance-trust';
import { requestWithTimeout } from '@/network/request';
import { readBackupContents, readInstanceInfo, type BackupContents, type InstanceInfo } from '@/instance/overview';
import type { PlanarInstanceCredentials } from './instance';

const TIMEOUT_MS = 10_000;

export type InstanceOverview =
  | { state: 'online'; info: InstanceInfo | null; contents: BackupContents | null }
  /** `untrusted`: it answers with a certificate that is neither valid nor the accepted one. */
  | { state: 'refused' | 'unreachable' | 'untrusted' };

const getJson = (url: string, token?: string) =>
  requestWithTimeout(
    url,
    { headers: { Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : null) } },
    TIMEOUT_MS,
    async (response) => ({ status: response.status, body: response.ok ? ((await response.json()) as unknown) : null }),
  );

/** Name, version and what is saved. Servers older than the backup only answer the status part. */
export async function fetchInstanceOverview({ url, token }: PlanarInstanceCredentials): Promise<InstanceOverview> {
  try {
    const info = readInstanceInfo((await getJson(`${url}/v1/instance`)).body);
    // Always one request with the token, so a phone disconnected from the web is noticed even without backup.
    const answer = await getJson(`${url}/v1/${info?.backup ? 'backup/manifest' : 'me'}`, token);
    if (answer.status === 401) return { state: 'refused' };
    return { state: 'online', info, contents: info?.backup ? readBackupContents(answer.body) : null };
  } catch {
    return { state: 'unreachable' };
  }
}

/** Why an instance stopped answering. */
export async function instanceProblem(url: string): Promise<'unreachable' | 'untrusted'> {
  const certificate = await untrustedCertificate(url);
  if (!certificate) return 'unreachable';
  return (await acceptedRisk(url))?.fingerprint === certificate.fingerprint ? 'unreachable' : 'untrusted';
}

/** Time of one round trip to the server, or null when it does not answer. */
export async function pingInstance(url: string): Promise<number | null> {
  const started = performance.now();
  try {
    const ok = await requestWithTimeout(`${url}/health`, {}, TIMEOUT_MS, async (response) => {
      await response.text();
      return response.ok;
    });
    return ok ? performance.now() - started : null;
  } catch {
    return null;
  }
}
