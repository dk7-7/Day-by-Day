# Cadence — App Summary

Cadence is a mobile-first daily progress and course planning app built as a TypeScript monorepo (`@cadence/shared`, `@cadence/api`, `@cadence/mobile`). Users track daily habits on an offline-first Today screen and turn any course or syllabus into dated daily to-dos using Gemini.

## Architecture Overview

| Layer | Stack | Location |
| --- | --- | --- |
| Shared domain & schemas | TypeScript, Zod | [`packages/shared`](packages/shared) |
| Backend API | Fastify, Drizzle ORM, PostgreSQL | [`apps/api`](apps/api) |
| Mobile & Web app | Expo (React Native), Expo Router, Zustand, TanStack Query | [`apps/mobile`](apps/mobile) |

- **Secret isolation**: The mobile/web app never calls Gemini or LeetCode directly; all AI generation, OAuth verification, and LeetCode queries run through [`apps/api`](apps/api).
- **Offline-first on phones**: [`sqlite.ts`](apps/mobile/src/db/sqlite.ts) persists habits, logs, courses, profile, and an idempotent `outbox` queue in `expo-sqlite`. Web uses [`sqlite.web.ts`](apps/mobile/src/db/sqlite.web.ts) as an online-only session mirror.

## Backend (`@cadence/api`)

### Database Schema ([`schema.ts`](apps/api/src/db/schema.ts) / [`0000_initial.sql`](apps/api/src/db/migrations/0000_initial.sql))
- `users`: Google `google_sub`, `email`, `display_name`, `timezone`, `leetcode_username`, `daily_study_budget_minutes`, reminder/quiet-hours settings, `theme`, `text_scale`, `onboarding_completed`
- `refresh_tokens`: SHA-256 hashed rotating refresh tokens with expiration and revocation
- `habits`: User-scoped habits (`walking`, `workout`, `aptitude`, `leetcode`, `custom`), targets, units, `repeat_days`, reminder times, `archived`
- `habit_logs`: One log per `(habit_id, local_date)` with `value`, `status` (`completed`, `skipped`, `partial`), and `source` (`manual`, `pedometer`, `health_connect`, `timer`, `leetcode`)
- `courses` & `course_tasks`: Accepted courses and dated daily tasks (`day_number`, `week_number`, `due_date`, `est_minutes`, `kind`, `done_at`)
- `plan_jobs`: Async Gemini course generation jobs (`queued`, `running`, `ready`, `failed`, `accepted`)
- `sync_mutations`: Processed `mutation_id` log for idempotent `/sync` retries
- `leetcode_cache`: 15-minute cached public LeetCode submission lookups

### API Endpoints
| Endpoint | Purpose | Source |
| --- | --- | --- |
| `GET /health` | Health check | [`app.ts`](apps/api/src/app.ts) |
| `POST /auth/google`, `POST /auth/refresh`, `POST /auth/logout` | Google ID token verification & rotating JWTs | [`auth.ts`](apps/api/src/routes/auth.ts) |
| `GET, PATCH, DELETE /me`, `GET /me/export` | Profile, settings, JSON export, account deletion | [`auth.ts`](apps/api/src/routes/auth.ts) |
| `GET, POST /habits`, `PATCH, DELETE /habits/:id` | Habit CRUD & archiving | [`habits.ts`](apps/api/src/routes/habits.ts) |
| `GET /today?date=` | Habits, logs, course tasks, progress, daily study budget | [`habits.ts`](apps/api/src/routes/habits.ts) |
| `POST /sync` | Idempotent outbox batch sync + delta pull | [`habits.ts`](apps/api/src/routes/habits.ts) |
| `GET /stats` | Overall streaks, 7-day bars, 10-week heatmap | [`habits.ts`](apps/api/src/routes/habits.ts) |
| `POST /plans`, `GET /plans/:id`, `POST /plans/:id/accept` | Async Gemini course drafting & transactional acceptance | [`courses.ts`](apps/api/src/routes/courses.ts) |
| `GET /courses`, `GET, DELETE /courses/:id` | Courses & daily budget usage | [`courses.ts`](apps/api/src/routes/courses.ts) |
| `PATCH /tasks/:id` | Tick, edit, or move a course task | [`courses.ts`](apps/api/src/routes/courses.ts) |
| `POST /courses/:id/reschedule` | Re-anchor earliest overdue task to today preserving gaps | [`courses.ts`](apps/api/src/routes/courses.ts) |
| `GET /leetcode/check` | Public LeetCode `recentAcSubmissionList` check (15m cache) | [`tracking.ts`](apps/api/src/routes/tracking.ts) |

## Frontend (`@cadence/mobile`)

- **Onboarding** ([`onboarding.tsx`](apps/mobile/app/onboarding.tsx)): Google Sign-In (plus dev sign-in when `ALLOW_DEV_AUTH_BYPASS=true`), preset chips (Walking, Workout, Aptitude, LeetCode, Custom), and notification permission request.
- **Today** ([`today.tsx`](apps/mobile/app/(tabs)/today.tsx)): Date switcher, [`ProgressRing`](apps/mobile/src/components/ProgressRing.tsx), offline/outbox banner, missed-yesterday reschedule prompt, soft daily study budget warning, [`HabitRow`](apps/mobile/src/components/HabitRow.tsx) with 1-tap tick, skip, 5-second [`UndoToast`](apps/mobile/src/components/UndoToast.tsx), workout timer, aptitude counter, Health Connect / Pedometer step sync ([`steps.ts`](apps/mobile/src/services/steps.ts)), and LeetCode refresh.
- **Add / Edit Habit** ([`habit-modal.tsx`](apps/mobile/app/habit-modal.tsx)): Type selector, numeric target, unit, repeat days, reminder toggle/time, and archive.
- **Courses & AI Planner**:
  - [`courses.tsx`](apps/mobile/app/(tabs)/courses.tsx): Active courses with completion bars, next task, and daily budget summary.
  - [`plan-course.tsx`](apps/mobile/app/plan-course.tsx): 1–90 day course form showing remaining daily study budget.
  - [`plan-preview.tsx`](apps/mobile/app/plan-preview.tsx): Polls `GET /plans/:id`, collapsible weeks, inline task editing/deletion, and acceptance.
  - [`course/[id].tsx`](apps/mobile/app/course/[id].tsx): Collapsible weeks, task checkboxes, delete, and one-tap reschedule.
- **Progress** ([`progress.tsx`](apps/mobile/app/(tabs)/progress.tsx)): Current/best streaks, 7-day completion bar chart, 10-week calendar heat map, and per-habit 14-day completion rates.
- **Profile** ([`profile.tsx`](apps/mobile/app/(tabs)/profile.tsx)): Daily study budget, public LeetCode username, reminder & quiet-hours toggles, light/dark/system theme, scalable text (`standard`, `large`, `xlarge`), CSV export, sign out, and account deletion.

## Verification Status
- `@cadence/shared`: `vitest run` — 4/4 tests passed ([`habitLogic.test.ts`](packages/shared/tests/habitLogic.test.ts)).
- `@cadence/api`: `vitest run` — 4/4 tests passed ([`api.test.ts`](apps/api/tests/api.test.ts) with `InMemoryRepository` and mocked external providers).
- Typecheck (`npm run lint`): `tsc --noEmit` passed across `@cadence/shared`, `@cadence/api`, and `@cadence/mobile`.
- API build (`npm run build:api`): `tsc -p tsconfig.json` compiled cleanly.
