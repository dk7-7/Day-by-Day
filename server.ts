import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

function addDaysToIso(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + delta);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Generate structured multi-week course plan using Gemini Interactions API
  app.post('/api/courses/plan', async (req, res) => {
    try {
      const { title, days, minutesPerDay, level, startDate, feedback } = req.body ?? {};

      const cleanTitle = typeof title === 'string' ? title.trim() : '';
      const totalDays = Math.floor(Number(days));
      const cleanMinutes = Math.floor(Number(minutesPerDay));
      const cleanLevel =
        level === 'beginner' || level === 'intermediate' || level === 'advanced'
          ? level
          : 'intermediate';
      const cleanStartDate =
        typeof startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(startDate)
          ? startDate
          : new Date().toISOString().slice(0, 10);
      const cleanFeedback = typeof feedback === 'string' ? feedback.trim().slice(0, 300) : '';

      if (!cleanTitle || cleanTitle.length > 100) {
        res.status(400).json({ error: 'Enter a course title between 1 and 100 characters.' });
        return;
      }
      if (!Number.isFinite(totalDays) || totalDays < 1 || totalDays > 60) {
        res.status(400).json({ error: 'Choose between 1 and 60 days for your course plan.' });
        return;
      }
      if (!Number.isFinite(cleanMinutes) || cleanMinutes < 5 || cleanMinutes > 360) {
        res.status(400).json({ error: 'Minutes per day must be between 5 and 360.' });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'Course plan generation is temporarily unavailable. Check your API key in Settings > Secrets.',
        });
        return;
      }

      const prompt = [
        `Design a practical, day-by-day study plan for the course "${cleanTitle}".`,
        `Target audience level: ${cleanLevel}.`,
        `Total days: ${totalDays}.`,
        `Daily time budget: ${cleanMinutes} minutes per day.`,
        cleanFeedback ? `Adjustment requested by learner: ${cleanFeedback}` : '',
        `Return exactly ${totalDays} sequential items (dayNumber 1 through ${totalDays}).`,
        `Keep titles crisp and concrete (under 80 characters) and notes actionable (1 short sentence telling the learner what to practice or build).`,
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction:
          'You are a pragmatic curriculum designer. Create clear, progressive daily study tasks sized accurately to the daily minute budget. Avoid filler or hype.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              tasks: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    dayNumber: { type: 'integer', description: 'Sequential day starting from 1' },
                    title: { type: 'string', description: 'Concise action-oriented lesson title' },
                    minutes: { type: 'integer', description: 'Estimated study time in minutes' },
                    note: { type: 'string', description: 'One concise practical focus note' },
                  },
                  required: ['dayNumber', 'title', 'minutes', 'note'],
                },
              },
            },
            required: ['tasks'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'The planner returned an empty response. Please try again.' });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        tasks?: Array<{ dayNumber: number; title: string; minutes: number; note: string }>;
      };
      if (!Array.isArray(parsed.tasks) || parsed.tasks.length === 0) {
        res.status(502).json({ error: 'Could not parse the generated plan. Please regenerate.' });
        return;
      }

      const tasks = parsed.tasks.slice(0, totalDays).map((t, index) => {
        const dayNum = index + 1;
        return {
          id: `day-${dayNum}-${Date.now().toString(36)}-${index}`,
          dayNumber: dayNum,
          weekNumber: Math.ceil(dayNum / 7),
          title: String(t.title || `Day ${dayNum} study session`).slice(0, 120),
          minutes: Math.max(5, Math.min(360, Math.round(Number(t.minutes) || cleanMinutes))),
          note: String(t.note || '').slice(0, 280),
          dueDate: addDaysToIso(cleanStartDate, index),
          completed: false,
        };
      });

      res.json({
        title: cleanTitle,
        level: cleanLevel,
        totalDays: tasks.length,
        minutesPerDay: cleanMinutes,
        startDate: cleanStartDate,
        tasks,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unexpected server error.';
      console.error('Error generating course plan:', message);
      res.status(500).json({
        error: `Failed to generate course plan: ${message}`,
      });
    }
  });

  // Real LeetCode public GraphQL proxy to verify today's submissions & totals
  app.get('/api/leetcode/:username', async (req, res) => {
    const username = String(req.params.username ?? '').trim();
    if (!username || username.length > 40 || !/^[a-zA-Z0-9_\-.]+$/.test(username)) {
      res.status(400).json({ error: 'Enter a valid LeetCode username.' });
      return;
    }

    try {
      const query = `
        query getUserProfile($username: String!) {
          matchedUser(username: $username) {
            username
            submitStatsGlobal {
              acSubmissionNum {
                difficulty
                count
              }
            }
          }
          recentAcSubmissionList(username: $username, limit: 15) {
            id
            title
            timestamp
          }
        }
      `;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);

      const response = await fetch('https://leetcode.com/graphql', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'CadenceHabitTracker/1.0',
        },
        body: JSON.stringify({ query, variables: { username } }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!response.ok) {
        res.status(502).json({ error: `LeetCode returned status ${response.status}. Try again later or tick manually.` });
        return;
      }

      const json = (await response.json()) as {
        data?: {
          matchedUser?: {
            username: string;
            submitStatsGlobal?: {
              acSubmissionNum?: Array<{ difficulty: string; count: number }>;
            };
          } | null;
          recentAcSubmissionList?: Array<{ id: string; title: string; timestamp: string }> | null;
        };
      };

      const user = json.data?.matchedUser;
      if (!user) {
        res.status(404).json({ error: `LeetCode profile "${username}" was not found.` });
        return;
      }

      const stats = user.submitStatsGlobal?.acSubmissionNum ?? [];
      const getCount = (diff: string) => stats.find((s) => s.difficulty === diff)?.count ?? 0;

      const startOfTodayUtc = new Date();
      startOfTodayUtc.setUTCHours(0, 0, 0, 0);
      const startEpochSec = Math.floor(startOfTodayUtc.getTime() / 1000);
      const recent = json.data?.recentAcSubmissionList ?? [];
      const uniqueToday = new Set(
        recent
          .filter((item) => Number(item.timestamp) >= startEpochSec)
          .map((item) => item.title),
      );

      res.json({
        username: user.username,
        found: true,
        totalSolved: getCount('All'),
        easySolved: getCount('Easy'),
        mediumSolved: getCount('Medium'),
        hardSolved: getCount('Hard'),
        recentAcceptedToday: uniqueToday.size,
        checkedAt: new Date().toISOString(),
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Network error';
      res.status(502).json({
        error: `Could not reach LeetCode right now (${msg}). You can tick the habit manually.`,
      });
    }
  });

  if (isProduction) {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cadence server running on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
