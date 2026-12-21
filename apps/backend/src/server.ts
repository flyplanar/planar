import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import swagger from '@fastify/swagger';
import { AERODATABOX_URL } from '@planar/shared';
import { readConfig, type BackendConfig } from './config.ts';
import { BackendDatabase } from './database.ts';
import { providerHttpStatus, FlightStatusService } from './status-service.ts';
import { InstanceSecurity } from './rate-limit.ts';
import { WatchLimitError, WatchScheduleError, WatchService } from './watches.ts';

const FLIGHT_NUMBER = /^(?:[A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])[0-9]{1,5}[A-Z]?$/;

/** Uppercased flight number without spaces (carrier designator, 1-5 digits, optional suffix), or null. */
export function normaliseFlightNumber(raw: string): string | null {
  const number = raw.replace(/\s+/g, '').toUpperCase();
  return FLIGHT_NUMBER.test(number) ? number : null;
}

const invalidFlightNumber = { error: 'invalid_flight_number', message: 'Flight number must be a carrier code followed by 1 to 5 digits' };

const flightParamsSchema = {
  type: 'object',
  required: ['number', 'date'],
  properties: {
    number: { type: 'string', minLength: 2, maxLength: 12, pattern: '^[A-Za-z0-9 ]+$' },
    date: { type: 'string', format: 'date' },
  },
} as const;
const routeQuerySchema = {
  type: 'object',
  required: ['from', 'to'],
  properties: {
    from: { type: 'string', minLength: 3, maxLength: 3, pattern: '^[A-Za-z]{3}$' },
    to: { type: 'string', minLength: 3, maxLength: 3, pattern: '^[A-Za-z]{3}$' },
  },
} as const;
const errorSchema = {
  type: 'object',
  required: ['error', 'message'],
  properties: { error: { type: 'string' }, message: { type: 'string' } },
} as const;
const authSchema = [{ bearerAuth: [] }];
const watchSchema = {
  type: 'object',
  required: ['id', 'nextCheckAt'],
  properties: { id: { type: 'string' }, nextCheckAt: { type: 'string', format: 'date-time' } },
} as const;

export interface BuildServerOptions {
  config?: BackendConfig;
  databasePath?: string;
  fetcher?: typeof fetch;
  now?: () => number;
  startWatcher?: boolean;
  watchIntervalMs?: number;
  onWatchError?: (message: string) => void;
}

export async function buildServer(options: BuildServerOptions = {}): Promise<FastifyInstance> {
  const config = options.config ?? readConfig();
  const database = new BackendDatabase(options.databasePath ?? config.databasePath);
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? Date.now;
  const security = new InstanceSecurity(config, now);
  const statusService = new FlightStatusService(config, database, fetcher, now);
  const watches = new WatchService(database, statusService, {
    fetcher,
    now,
    onError: options.onWatchError,
    limits: { perToken: config.watchLimitPerToken, total: config.watchLimitTotal },
  });
  const app = Fastify({ logger: false, bodyLimit: 16 * 1024 });

  await app.register(swagger, {
    openapi: {
      openapi: '3.0.3',
      info: {
        title: 'Planar Instance API',
        description: 'Self-hosted flight status and watch service.',
        version: '1.0.0',
      },
      servers: [{ url: '/' }],
      components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } } },
      security: [{ bearerAuth: [] }],
    },
  });

  const authenticate = async (request: FastifyRequest, reply: FastifyReply) => {
    const authorization = request.headers.authorization;
    if (!security.accepts(authorization)) {
      return reply.code(401).send({ error: 'unauthorized', message: 'A valid instance bearer token is required' });
    }
    const token = authorization!.slice(7);
    const rate = security.takeRequest(token);
    if (!rate.allowed) {
      reply.header('Retry-After', String(rate.retryAfterSeconds));
      return reply.code(429).send({ error: 'rate_limited', message: 'Instance request limit reached' });
    }
  };

  app.get('/health', { schema: { hide: true } }, async () => ({ status: 'ok' }));
  app.get('/openapi.json', { schema: { hide: true } }, async () => app.swagger());

  // This API returns instance-specific data and is not intended for embedding in other sites.
  // Apply headers centrally so error responses receive the same protections as successful ones.
  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('Cross-Origin-Resource-Policy', 'same-origin');
    reply.header('Cache-Control', 'no-store');
    return payload;
  });

  app.get<{ Params: { number: string; date: string }; Querystring: { from: string; to: string } }>('/v1/flights/:number/:date', {
    preHandler: authenticate,
    schema: {
      tags: ['Flights'],
      summary: 'Get normalized flight status',
      security: authSchema,
      params: flightParamsSchema,
      querystring: routeQuerySchema,
      response: {
        200: {
          type: 'object',
          required: ['report', 'attribution'],
          properties: {
            report: { type: 'object', additionalProperties: true },
            attribution: {
              type: 'object', required: ['name', 'url'],
              properties: { name: { type: 'string' }, url: { type: 'string', format: 'uri' } },
            },
          },
        },
        400: errorSchema,
        401: errorSchema,
        404: errorSchema,
        429: errorSchema,
        502: errorSchema,
      },
    },
  }, async (request, reply) => {
    const number = normaliseFlightNumber(request.params.number);
    if (!number) return reply.code(400).send(invalidFlightNumber);
    const query = {
      number,
      date: request.params.date,
      from: request.query.from.toUpperCase(),
      to: request.query.to.toUpperCase(),
    };
    try {
      const result = await statusService.getStatus(query, { allowStale: true });
      reply.header('X-Planar-Cache', result.stale ? 'STALE' : result.cached ? 'HIT' : 'MISS');
      if (!result.report) return reply.code(404).send({ error: 'flight_not_found', message: 'No matching flight was found' });
      return {
        report: result.report,
        attribution: { name: 'AeroDataBox', url: AERODATABOX_URL },
      };
    } catch (error) {
      const mapped = providerHttpStatus(error);
      return reply.code(mapped.status).send({ error: mapped.code, message: mapped.message });
    }
  });

  app.post<{ Body: { number: string; date: string; from: string; to: string; expoPushToken: string; locale?: 'en' | 'fr' } }>('/v1/watches', {
    preHandler: authenticate,
    schema: {
      tags: ['Watches'],
      summary: 'Watch a flight with an Expo push token',
      security: authSchema,
      body: {
        type: 'object',
        required: ['number', 'date', 'from', 'to', 'expoPushToken'],
        additionalProperties: false,
        properties: {
          number: { type: 'string', minLength: 2, maxLength: 12, pattern: '^[A-Za-z0-9 ]+$' },
          date: { type: 'string', format: 'date' },
          from: { type: 'string', minLength: 3, maxLength: 3, pattern: '^[A-Za-z]{3}$' },
          to: { type: 'string', minLength: 3, maxLength: 3, pattern: '^[A-Za-z]{3}$' },
          expoPushToken: { type: 'string', minLength: 20, maxLength: 256 },
          locale: { type: 'string', enum: ['en', 'fr'], default: 'en' },
        },
      },
      response: {
        200: watchSchema,
        201: watchSchema,
        400: errorSchema,
        401: errorSchema,
        404: errorSchema,
        422: errorSchema,
        429: errorSchema,
        502: errorSchema,
      },
    },
  }, async (request, reply) => {
    if (!/^(Expo|Exponent)PushToken\[[A-Za-z0-9_-]+\]$/.test(request.body.expoPushToken)) {
      return reply.code(400).send({ error: 'invalid_push_token', message: 'A valid Expo push token is required' });
    }
    const number = normaliseFlightNumber(request.body.number);
    if (!number) return reply.code(400).send(invalidFlightNumber);
    try {
      const result = await watches.create({
        number,
        date: request.body.date,
        from: request.body.from.toUpperCase(),
        to: request.body.to.toUpperCase(),
        expoPushToken: request.body.expoPushToken,
        locale: request.body.locale ?? 'en',
      });
      if (!result) return reply.code(404).send({ error: 'flight_not_found', message: 'No matching flight was found' });
      return reply.code(result.created ? 201 : 200).send({
        id: result.watch.id,
        nextCheckAt: new Date(result.watch.nextCheckAt).toISOString(),
      });
    } catch (error) {
      if (error instanceof WatchLimitError) {
        return reply.code(429).send({
          error: error.scope === 'token' ? 'watch_limit_device' : 'watch_limit_instance',
          message: error.message,
        });
      }
      if (error instanceof WatchScheduleError) {
        return reply.code(422).send({ error: error.code, message: error.message });
      }
      const mapped = providerHttpStatus(error);
      return reply.code(mapped.status).send({ error: mapped.code, message: mapped.message });
    }
  });

  app.delete<{ Params: { id: string } }>('/v1/watches/:id', {
    preHandler: authenticate,
    schema: {
      tags: ['Watches'],
      summary: 'Stop watching a flight',
      security: authSchema,
      params: { type: 'object', required: ['id'], properties: { id: { type: 'string', format: 'uuid' } } },
      response: { 204: { type: 'null' }, 401: errorSchema, 404: errorSchema },
    },
  }, async (request, reply) => {
    if (!watches.delete(request.params.id)) return reply.code(404).send({ error: 'watch_not_found', message: 'Watch was not found' });
    return reply.code(204).send();
  });

  app.addHook('onReady', async () => {
    if (options.startWatcher) watches.start(options.watchIntervalMs);
  });
  app.addHook('onClose', async () => {
    await watches.stop();
    database.close();
  });

  return app;
}

if (import.meta.main) {
  const config = readConfig();
  const server = await buildServer({
    config,
    startWatcher: true,
    // WatchService emits fixed, credential-free messages; do not print raw provider errors.
    onWatchError: (message) => console.error(message),
  });
  let closing = false;
  const shutdown = (signal: NodeJS.Signals) => {
    if (closing) return;
    closing = true;
    console.log(`${signal} received, shutting down`);
    server.close().then(
      () => process.exit(0),
      () => {
        // Shutdown errors can carry filesystem paths or adapter details; keep logs credential-free.
        console.error('Shutdown failed');
        process.exit(1);
      },
    );
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
  await server.listen({ host: config.host, port: config.port });
}
