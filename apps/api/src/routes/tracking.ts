import type { FastifyInstance } from 'fastify';
import type { CadenceRepository } from '../db/repository.js';
import type { LeetCodeFetcher } from '../services/leetcode.js';

export function registerTrackingRoutes(
  app: FastifyInstance,
  repo: CadenceRepository,
  checkLeetCode: LeetCodeFetcher,
) {
  app.get('/leetcode/check', async (req, reply) => {
    const userId = req.userId;
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
    const user = await repo.getUserById(userId);
    if (!user) return reply.status(404).send({ error: 'User not found' });

    const queryUsername = (req.query as { username?: string }).username;
    const username = (queryUsername ?? user.leetcodeUsername).trim();
    if (!username) {
      return reply.status(400).send({ error: 'Set a LeetCode username in Profile first.' });
    }

    try {
      const result = await checkLeetCode(username, user.timezone);
      return reply.send({ result });
    } catch (err) {
      req.log.warn({ err: err instanceof Error ? err.message : 'LeetCode check failed' });
      return reply.status(502).send({ error: 'Could not reach LeetCode right now. Use manual tick instead.' });
    }
  });
}
