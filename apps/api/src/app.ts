import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import { loadConfig, type ApiConfig } from './config.js';
import type { CadenceRepository } from './db/repository.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerCourseRoutes } from './routes/courses.js';
import { registerHabitRoutes } from './routes/habits.js';
import { registerTrackingRoutes } from './routes/tracking.js';
import { AuthService, createGoogleVerifier, type GoogleTokenVerifier } from './services/auth.js';
import { createLeetCodeService, type LeetCodeFetcher } from './services/leetcode.js';

declare module 'fastify' {
  interface FastifyRequest {
    userId?: string;
  }
}

export interface BuildAppOptions {
  config?: ApiConfig;
  repo: CadenceRepository;
  verifyGoogle?: GoogleTokenVerifier;
  leetCodeFetcher?: LeetCodeFetcher;
  enableRateLimit?: boolean;
}

const PUBLIC_PATHS = new Set(['/health', '/auth/google', '/auth/refresh']);

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const config = options.config ?? loadConfig();
  if (config.nodeEnv === 'production' && config.allowDevAuthBypass) {
    throw new Error('Refusing to start in production with ALLOW_DEV_AUTH_BYPASS=true.');
  }
  const app = Fastify({
    logger: {
      level: config.nodeEnv === 'test' ? 'silent' : 'info',
      redact: ['req.headers.authorization', 'req.body.idToken', 'req.body.refreshToken'],
    },
  });

  await app.register(cors, {
    origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((s) => s.trim()),
    credentials: true,
  });

  if (options.enableRateLimit !== false) {
    await app.register(rateLimit, {
      max: 120,
      timeWindow: '1 minute',
    });
  }

  const authService = new AuthService(config, options.repo);
  const verifyGoogle = options.verifyGoogle ?? createGoogleVerifier(config);
  const leetCodeService = createLeetCodeService(options.repo);
  const checkLeetCode = options.leetCodeFetcher ?? leetCodeService.checkUsername;

  app.get('/health', async () => ({ ok: true, service: 'cadence-api' }));

  app.addHook('onRequest', async (req, reply) => {
    const path = req.url.split('?')[0];
    if (PUBLIC_PATHS.has(path) || req.method === 'OPTIONS') return;

    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      return reply.status(401).send({ error: 'Missing Bearer token' });
    }
    const token = header.slice(7).trim();
    try {
      const { userId } = await authService.verifyAccessToken(token);
      req.userId = userId;
    } catch {
      return reply.status(401).send({ error: 'Invalid or expired access token' });
    }
  });

  registerAuthRoutes(app, options.repo, authService, verifyGoogle);
  registerHabitRoutes(app, options.repo);
  registerCourseRoutes(app, options.repo);
  registerTrackingRoutes(app, options.repo, checkLeetCode);

  return app;
}
