/** Links this phone to an instance: through the browser, or with a token made on the web. */
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { showBackupOutcome } from '@/backup/activity';
import { syncBackgroundTasks } from '@/packs/background';
import { useSettings } from '@/settings/store';
import { leaveStatusProvider } from './flight-status';
import { discoverPlanarInstance, exchangePlanarAuthCode, getPlanarInstanceProfile, InstanceRequestError, savePlanarInstanceCredentials, type InstanceInfo } from './instance';
import { base64UrlEncode, createConnectUrl, InstanceAuthError, INSTANCE_REDIRECT_URI, readAuthCallback, sha256Base64ToUrl } from './instance-auth';

/** The instance signs the person in and hands back a one-time code, exchanged here for this phone's token. */
export async function connectWithBrowser(address: string): Promise<'connected' | 'cancelled'> {
  const { url, info } = await discoverPlanarInstance(address);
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

export async function connectWithToken(address: string, token: string): Promise<void> {
  const { url, info } = await discoverPlanarInstance(address);
  await getPlanarInstanceProfile({ url, token: token.trim() });
  await finish(url, token, info);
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
  'invalid-url': 'instance.error.https',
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
