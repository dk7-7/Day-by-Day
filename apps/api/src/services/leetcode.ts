import { toLocalDateKeyInTimezone, type LeetCodeCheckResult } from '@cadence/shared';
import type { CadenceRepository } from '../db/repository.js';

const CACHE_TTL_MS = 15 * 60 * 1000;

export type LeetCodeFetcher = (username: string, timezone: string) => Promise<LeetCodeCheckResult>;

export function createLeetCodeService(repo: CadenceRepository, customFetch?: typeof fetch) {
  const fetchImpl = customFetch ?? fetch;

  const checkUsername = async (username: string, timezone: string): Promise<LeetCodeCheckResult> => {
    const clean = username.trim();
    if (!clean) {
      throw new Error('LeetCode username is empty');
    }

    const cached = await repo.getCachedLeetCode(clean);
    if (cached && Date.now() - new Date(cached.fetchedAt).getTime() < CACHE_TTL_MS) {
      return { ...cached.payload, fromCache: true };
    }

    const query = `
      query userSubmissions($username: String!, $limit: Int!) {
        matchedUser(username: $username) {
          username
          submitStatsGlobal {
            acSubmissionNum {
              difficulty
              count
            }
          }
        }
        recentAcSubmissionList(username: $username, limit: $limit) {
          title
          titleSlug
          timestamp
        }
      }
    `;

    const response = await fetchImpl('https://leetcode.com/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'CadenceApp/1.0',
      },
      body: JSON.stringify({
        query,
        variables: { username: clean, limit: 20 },
      }),
    });

    if (!response.ok) {
      if (cached) {
        return { ...cached.payload, fromCache: true };
      }
      throw new Error(`LeetCode upstream returned ${response.status}`);
    }

    const json = (await response.json()) as {
      data?: {
        matchedUser?: {
          username: string;
          submitStatsGlobal?: {
            acSubmissionNum?: Array<{ difficulty: string; count: number }>;
          };
        } | null;
        recentAcSubmissionList?: Array<{
          title: string;
          titleSlug: string;
          timestamp: string;
        }>;
      };
    };

    const matched = json.data?.matchedUser;
    if (!matched) {
      const notFound: LeetCodeCheckResult = {
        username: clean,
        found: false,
        recentAcceptedToday: 0,
        acceptedTitlesToday: [],
        totalSolved: 0,
        easySolved: 0,
        mediumSolved: 0,
        hardSolved: 0,
        checkedAt: new Date().toISOString(),
        fromCache: false,
      };
      await repo.setCachedLeetCode(clean, notFound);
      return notFound;
    }

    const counts = new Map<string, number>();
    for (const row of matched.submitStatsGlobal?.acSubmissionNum ?? []) {
      counts.set(row.difficulty, row.count);
    }

    const todayKey = toLocalDateKeyInTimezone(timezone);
    const uniqueTitles = new Set<string>();
    for (const sub of json.data?.recentAcSubmissionList ?? []) {
      const tsMs = Number(sub.timestamp) * 1000;
      if (!Number.isFinite(tsMs)) continue;
      const subDate = toLocalDateKeyInTimezone(timezone, new Date(tsMs));
      if (subDate === todayKey) {
        uniqueTitles.add(sub.title);
      }
    }

    const result: LeetCodeCheckResult = {
      username: matched.username,
      found: true,
      recentAcceptedToday: uniqueTitles.size,
      acceptedTitlesToday: Array.from(uniqueTitles),
      totalSolved: counts.get('All') ?? 0,
      easySolved: counts.get('Easy') ?? 0,
      mediumSolved: counts.get('Medium') ?? 0,
      hardSolved: counts.get('Hard') ?? 0,
      checkedAt: new Date().toISOString(),
      fromCache: false,
    };

    await repo.setCachedLeetCode(clean, result);
    return result;
  };

  return { checkUsername };
}
