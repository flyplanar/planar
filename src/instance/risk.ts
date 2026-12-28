import { router } from 'expo-router';
import type { ServerCertificate } from '@/network/instance-certificate';

/** Why a server cannot be contacted the usual way. The user decides, once per server or certificate. */
export type InstanceRisk =
  /** `nearby`: on this network or behind a VPN, as far as the address tells. */
  | { kind: 'http'; host: string; nearby: boolean }
  /** `changed`: another certificate had been accepted for this server. */
  | { kind: 'certificate'; host: string; certificate: ServerCertificate; changed: boolean };

let current: { risk: InstanceRisk; answer: (accepted: boolean) => void } | null = null;

/** Opens the warning sheet. Closing it in any way other than its accept button is a no. */
export function askRisk(risk: InstanceRisk): Promise<boolean> {
  return new Promise((resolve) => {
    current = { risk, answer: resolve };
    router.push('/settings/instance-warning');
  });
}

export const currentRisk = () => current?.risk ?? null;

export function answerRisk(accepted: boolean): void {
  current?.answer(accepted);
  current = null;
}
