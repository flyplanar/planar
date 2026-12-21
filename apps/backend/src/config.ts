import type { AeroDataBoxGateway } from '@planar/shared';

export interface BackendConfig {
  instanceToken: string;
  aeroDataBoxKey: string;
  aeroDataBoxGateway: AeroDataBoxGateway;
  host: string;
  port: number;
  databasePath: string;
  rateLimitMax: number;
  rateLimitWindowMs: number;
  /** Active watches allowed for one Expo push token. */
  watchLimitPerToken: number;
  /** Active watches allowed on the whole instance. */
  watchLimitTotal: number;
}

const MIN_TOKEN_LENGTH = 32;
const MIN_DISTINCT_TOKEN_CHARACTERS = 10;
const PLACEHOLDER_PATTERN = /replace|example|changeme|change-me|placeholder|your[-_]?(token|key)|secret|password/i;

/**
 * Rejects instance tokens that are too short, look like a documentation placeholder, or have
 * too little variety to be random (a repeated character or a short repeated pattern).
 */
export function instanceTokenProblem(token: string): string | null {
  if (token.length < MIN_TOKEN_LENGTH) return `must contain at least ${MIN_TOKEN_LENGTH} characters`;
  if (PLACEHOLDER_PATTERN.test(token)) return 'looks like a placeholder value';
  if (new Set(token).size < MIN_DISTINCT_TOKEN_CHARACTERS) return 'is not random enough';
  return null;
}

function positiveInteger(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = env[name]?.trim();
  const value = Number(raw ? raw : fallback);
  if (!Number.isInteger(value) || value < 1) throw new Error(`${name} must be a positive integer`);
  return value;
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): BackendConfig {
  const instanceToken = env.PLANAR_INSTANCE_TOKEN?.trim() ?? '';
  const aeroDataBoxKey = env.AERODATABOX_KEY?.trim() ?? '';
  const gateway = env.AERODATABOX_GATEWAY ?? '';
  const tokenProblem = instanceTokenProblem(instanceToken);
  if (tokenProblem) {
    throw new Error(`PLANAR_INSTANCE_TOKEN ${tokenProblem}; generate one with \`openssl rand -hex 32\``);
  }
  if (!aeroDataBoxKey) throw new Error('AERODATABOX_KEY is required');
  if (PLACEHOLDER_PATTERN.test(aeroDataBoxKey)) throw new Error('AERODATABOX_KEY looks like a placeholder value');
  if (gateway !== 'rapidapi' && gateway !== 'apimarket' && gateway !== 'direct') {
    throw new Error('AERODATABOX_GATEWAY must be rapidapi, apimarket, or direct');
  }

  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error('PORT must be a valid TCP port');

  return {
    instanceToken,
    aeroDataBoxKey,
    aeroDataBoxGateway: gateway,
    host: env.HOST ?? '0.0.0.0',
    port,
    databasePath: env.PLANAR_DATABASE_PATH ?? './data/planar.sqlite',
    rateLimitMax: positiveInteger(env, 'RATE_LIMIT_MAX', 60),
    rateLimitWindowMs: positiveInteger(env, 'RATE_LIMIT_WINDOW_MS', 60_000),
    watchLimitPerToken: positiveInteger(env, 'WATCH_LIMIT_PER_TOKEN', 20),
    watchLimitTotal: positiveInteger(env, 'WATCH_LIMIT_TOTAL', 1000),
  };
}
