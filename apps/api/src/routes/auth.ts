import type { FastifyInstance } from 'fastify';
import { googleAuthSchema, refreshTokenSchema, updateProfileSchema } from '@cadence/shared';
import type { CadenceRepository } from '../db/repository.js';
import { hashToken, type AuthService, type GoogleTokenVerifier } from '../services/auth.js';

export function registerAuthRoutes(
  app: FastifyInstance,
  repo: CadenceRepository,
  auth: AuthService,
  verifyGoogle: GoogleTokenVerifier,
) {
  app.post('/auth/google', async (req, reply) => {
    const parsed = googleAuthSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message || 'Invalid request' });
    }
    try {
      const gUser = await verifyGoogle(parsed.data.idToken);
      const user = await repo.upsertUserByGoogleSub({
        googleSub: gUser.sub,
        email: gUser.email,
        displayName: gUser.name,
        timezone: parsed.data.timezone,
      });
      const tokens = await auth.issueTokenPair(user.id);
      return reply.send({ user, ...tokens });
    } catch (err) {
      req.log.warn({ err: err instanceof Error ? err.message : 'Google auth failed' });
      return reply.status(401).send({ error: 'Google sign-in verification failed.' });
    }
  });

  app.post('/auth/refresh', async (req, reply) => {
    const parsed = refreshTokenSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Refresh token is required.' });
    }
    try {
      const rotated = await auth.rotateRefreshToken(parsed.data.refreshToken);
      const user = await repo.getUserById(rotated.userId);
      if (!user) return reply.status(401).send({ error: 'Account not found.' });
      return reply.send({
        user,
        accessToken: rotated.accessToken,
        refreshToken: rotated.refreshToken,
      });
    } catch {
      return reply.status(401).send({ error: 'Invalid or expired refresh token.' });
    }
  });

  app.post('/auth/logout', async (req, reply) => {
    const userId = req.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
    const parsed = refreshTokenSchema.partial().safeParse(req.body ?? {});
    if (parsed.success && parsed.data.refreshToken) {
      await repo.revokeRefreshTokenByHash(userId, hashToken(parsed.data.refreshToken));
    }
    return reply.send({ ok: true });
  });

  app.get('/me', async (req, reply) => {
    const userId = req.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
    const user = await repo.getUserById(userId);
    if (!user) return reply.status(404).send({ error: 'User not found' });
    return reply.send({ user });
  });

  app.patch('/me', async (req, reply) => {
    const userId = req.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message || 'Invalid profile data' });
    }
    const user = await repo.updateUser(userId, parsed.data);
    if (!user) return reply.status(404).send({ error: 'User not found' });
    return reply.send({ user });
  });

  app.get('/me/export', async (req, reply) => {
    const userId = req.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
    const [user, habits, logs, courses] = await Promise.all([
      repo.getUserById(userId),
      repo.listHabits(userId, true),
      repo.listHabitLogs(userId),
      repo.listCourses(userId),
    ]);
    return reply.send({
      exportedAt: new Date().toISOString(),
      user,
      habits,
      habitLogs: logs,
      courses,
    });
  });

  app.delete('/me', async (req, reply) => {
    const userId = req.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
    const deleted = await repo.deleteUser(userId);
    if (!deleted) return reply.status(404).send({ error: 'User not found' });
    return reply.send({ deleted: true });
  });
}
