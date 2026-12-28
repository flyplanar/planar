/** Links this phone to an instance: through the browser, or with a token made on the web. */
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { isPrivateHost, planarInstanceUrls } from '@planar/shared';
import { showBackupOutcome } from '@/backup/activity';
import { untrustedCertificate } from '@/network/instance-certificate';
import { acceptedRisk, acceptRisk, type AcceptedRisk } from '@/network/instance-trust';
import { askRisk } from '@/instance/risk';
import { syncBackgroundTasks } from '@/packs/background';
import { useSettings } from '@/settings/store';
import { leaveStatusProvider } from './flight-status';
import { discoverPlanarInstance, exchangePlanarAuthCode, getPlanarInstanceProfile, InstanceRequestError, savePlanarInstanceCredentials, type InstanceInfo } from './instance';
import { base64UrlEncode, createConnectUrl, InstanceAuthError, INSTANCE_REDIRECT_URI, readAuthCallback, sha256Base64ToUrl } from './instance-auth';

type Found = Awaited<ReturnType<typeof discoverPlanarInstance>>;

/** Finds the instance behind what was typed. Null when the person refused a server that is not protected. */
async function findInstance(typed: string): Promise<Found | null> {
  let urls: string[];
  try {
    urls = planarInstanceUrls(typed);
  } catch {
    throw new InstanceRequestError(null, 'invalid-url');
  }
  let failure: unknown;
  for (const url of urls) {
    try {
      return await (url.startsWith('http:') ? findOverHttp(url) : findOverHttps(url));
    } catch (error) {
      // Only silence moves on to the next address: a server that answered is the right one.
      if (!(error instanceof InstanceRequestError) || error.reason !== 'network') throw error;
      failure = error;
    }
  }
  throw failure;
}

async function findOverHttp(url: string): Promise<Found | null> {
  if (await acceptedRisk(url)) return discoverPlanarInstance(url);
  const host = new URL(url).host;
  return ifAccepted(url, { fingerprint: null }, () => askRisk({ kind: 'http', host, nearby: isPrivateHost(new URL(url).hostname) }));
}

async function findOverHttps(url: string): Promise<Found | null> {
  try {
    return await discoverPlanarInstance(url);
  } catch (error) {
    if (!(error instanceof InstanceRequestError) || error.reason !== 'network') throw error;
    const certificate = await untrustedCertificate(url);
    if (!certificate) throw error;
    const changed = !!(await acceptedRisk(url))?.fingerprint;
    return ifAccepted(url, { fingerprint: certificate.fingerprint }, () =>
      askRisk({ kind: 'certificate', host: new URL(url).host, certificate, changed }),
    );
  }
}

/**
 * Checks that an instance is really there before asking anything. Nothing is accepted until the answer:
 * a backup running meanwhile must not hand the token to a server that is still in question.
 */
async function ifAccepted(url: string, risk: AcceptedRisk, ask: () => Promise<boolean>): Promise<Found | null> {
  const found = await discoverPlanarInstance(url, risk);
  // The server may send HTTP visitors to its HTTPS address: nothing to ask then.
  if (found.url !== url) return found;
  if (!(await ask())) return null;
  acceptRisk(url, risk);
  return found;
}

/** The instance signs the person in and hands back a one-time code, exchanged here for this phone's token. */
export async function connectWithBrowser(address: string): Promise<'connected' | 'cancelled'> {
  const found = await findInstance(address);
  if (!found) return 'cancelled';
  const { url, info } = found;
  const [stateBytes, verifierBytes] = await Promise.all([Crypto.getRandomBytesAsync(24), Crypto.getRandomBytesAsync(32)]);
  const state = base64UrlEncode(stateBytes);
  const verifier = base64UrlEncode(verifierBytes);
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 });
  const device = Constants.deviceName ?? (Platform.OS === 'ios' ? 'iPhone' : 'Android');
  const answer = await WebBrowser.openAuthSessionAsync(createConnectUrl(url, state, sha256Base64ToUrl(digest), device), INSTANCE_REDIRECT_URI);
  // Closed by the person, who knows it: nothing to explain.
  if (answer.type !== 'success') return 'cancelled';
  let code: string;
  try {
    code = readAuthCallback(answer.url, state);
  } catch (error) {
    if (error instanceof InstanceAuthError && error.reason === 'access-denied') return 'cancelled';
    throw error;
  }
  const { token } = await exchangePlanarAuthCode(url, code, verifier);
  await finish(url, token, info);
  return 'connected';
}

export async function connectWithToken(address: string, token: string): Promise<'connected' | 'cancelled'> {
  const found = await findInstance(address);
  if (!found) return 'cancelled';
  const { url, info } = found;
  await getPlanarInstanceProfile({ url, token: token.trim() });
  await finish(url, token, info);
  return 'connected';
}

async function finish(url: string, token: string, info: InstanceInfo): Promise<void> {
  await savePlanarInstanceCredentials(url, token);
  const { autoPrepare, widgetBackgroundUpdates, setStatusProvider } = useSettings.getState();
  // An instance without a flight data key still backs up: the current provider must stay in use.
  if (info.features.status) setStatusProvider('instance');
  else await leaveStatusProvider('instance');
  showBackupOutcome(null);
  void syncBackgroundTasks(autoPrepare, widgetBackgroundUpdates);
}

const REASONS = {
  network: 'instance.error.offline',
  'not-found': 'instance.error.notFound',
  'setup-required': 'instance.error.setup',
  'invalid-url': 'instance.error.address',
  'invalid-response': 'instance.error.invalid',
} as const;

/** Text key for a failed connection. */
export function connectErrorKey(error: unknown) {
  if (error instanceof InstanceAuthError) return 'instance.error.invalid';
  if (!(error instanceof InstanceRequestError)) return 'instance.error.failed';
  if (error.reason !== 'http') return REASONS[error.reason];
  if (error.status === 401) return 'instance.error.token';
  if (error.status === 400) return 'instance.error.expired';
  if (error.status === 409) return 'instance.error.tooManyDevices';
  return 'instance.error.failed';
}
