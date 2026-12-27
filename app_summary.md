# Day by Day — Detailed App Summary

**Day by Day** (monorepo package slug `cadence`, Android package `com.cadence.app`) is an offline-first Android app for tracking daily habits (`walking`, `workout`, `aptitude`, `leetcode`, `custom`) and self-made courses as dated to-dos, backed by a Fastify + PostgreSQL API.

---

## 1. Repository & Stack

| Workspace | Purpose | Key Technologies | Path |
| --- | --- | --- | --- |
| `@cadence/shared` | Types, Zod schemas, pure domain logic | TypeScript, Zod | [`packages/shared`](packages/shared) |
| `@cadence/api` | REST API, auth, sync, LeetCode check | Fastify 5, Drizzle ORM, PostgreSQL, `jose`, `google-auth-library` | [`apps/api`](apps/api) |
| `@cadence/mobile` | Android app | Expo SDK 53, Expo Router 5, React Native 0.79, `expo-sqlite`, Zustand, TanStack Query | [`apps/mobile`](apps/mobile) |

---

## 2. Backend (`@cadence/api`)

### Database Schema ([`schema.ts`](apps/api/src/db/schema.ts))
- **`users`**: `id`, `google_sub` (unique), `email`, `display_name`, `timezone`, `leetcode_username`, `daily_study_budget_minutes` (default `60`), `reminders_enabled`, `quiet_hours_enabled`, `quiet_hours_start`, `quiet_hours_end`, `theme`, `text_scale`, `onboarding_completed`, timestamps.
- **`refresh_tokens`**: `id`, `user_id` (cascade delete), `token_hash` (SHA-256), `expires_at`, `revoked_at`.
- **`habits`**: `id`, `user_id`, `name`, `type`, `target`, `unit`, `repeat_days` (JSONB `number[]`), `reminder_time`, `reminder_enabled`, `archived`.
- **`habit_logs`**: `id`, `user_id`, `habit_id`, `local_date` (`YYYY-MM-DD` in user timezone), `value`, `status` (`completed`, `skipped`, `partial`), `source` (`manual`, `pedometer`, `health_connect`, `timer`, `leetcode`), unique on `(habit_id, local_date)`.
- **`courses`**: `id`, `user_id`, `title`, `days` (1–90), `minutes_per_day`, `level` (`beginner`, `intermediate`, `advanced`), `start_date`, `status` (`active`, `completed`, `archived`).
- **`course_tasks`**: `id`, `course_id` (cascade delete), `day_number`, `week_number`, `order_index`, `due_date`, `title`, `details`, `est_minutes`, `kind`, `done_at`.
- **`sync_mutations`**: `mutation_id` (primary key), `user_id`, `entity`, `processed_at` — ensures `POST /sync` is idempotent on retries.
- **`leetcode_cache`**: `username`, `payload` (JSONB), `fetched_at` (15-minute cache TTL).

### API Endpoints
| Method & Path | Purpose | Source |
| --- | --- | --- |
| `GET /health` | Health check (`{"ok":true,"service":"cadence-api"}`) | [`app.ts`](apps/api/src/app.ts) |
| `POST /auth/google` | Verifies Google ID token (`google-auth-library`) & issues 15m access + 30d rotating refresh JWT | [`auth.ts`](apps/api/src/routes/auth.ts) |
| `POST /auth/refresh` | Rotates refresh token & revokes prior token | [`auth.ts`](apps/api/src/routes/auth.ts) |
| `POST /auth/logout` | Revokes all user refresh tokens | [`auth.ts`](apps/api/src/routes/auth.ts) |
| `GET, PATCH, DELETE /me`, `GET /me/export` | Profile settings, JSON export, cascading account deletion | [`auth.ts`](apps/api/src/routes/auth.ts) |
| `GET, POST /habits`, `PATCH, DELETE /habits/:id` | Habit creation, editing, archiving, deletion | [`habits.ts`](apps/api/src/routes/habits.ts) |
| `GET /today?date=` | Habits due, logs, course tasks due, daily progress %, and daily study budget usage | [`habits.ts`](apps/api/src/routes/habits.ts) |
| `POST /sync` | Applies offline outbox mutations idempotently (LWW by `clientUpdatedAt`) & returns updated state | [`habits.ts`](apps/api/src/routes/habits.ts) |
| `GET /stats` | Overall streaks, 7-day completion bars, 10-week calendar heatmap | [`habits.ts`](apps/api/src/routes/habits.ts) |
| `GET, POST /courses`, `GET, PATCH, DELETE /courses/:id` | Manual course creation, metadata editing, deletion, daily budget summary | [`courses.ts`](apps/api/src/routes/courses.ts) |
| `POST /courses/:id/tasks`, `PATCH, DELETE /tasks/:id` | Add, complete, edit, reorder, or delete course tasks | [`courses.ts`](apps/api/src/routes/courses.ts) |
| `POST /courses/:id/reschedule` | Re-anchors earliest unfinished task to today (or `anchorDate`) preserving day gaps | [`courses.ts`](apps/api/src/routes/courses.ts) |
| `GET /leetcode/check` | Public LeetCode GraphQL check (`matchedUser` + `recentAcSubmissionList`, 15m cache) | [`tracking.ts`](apps/api/src/routes/tracking.ts) |

---

## 3. Android App (`@cadence/mobile`)

### Navigation & Screens
- **Bottom Tabs** ([`(tabs)/_layout.tsx`](apps/mobile/app/(tabs)/_layout.tsx)): `Today`, `Courses`, `Progress`, `Profile`, plus a floating `+` Add Habit button.
- **Onboarding** ([`onboarding.tsx`](apps/mobile/app/onboarding.tsx)): Google Sign-In via `@react-native-google-signin/google-signin` (plus Dev Sign-In when `ALLOW_DEV_AUTH_BYPASS=true`), preset habit chips (`Walking`, `Workout`, `Aptitude`, `LeetCode`), and custom habit entry.
- **Today** ([`today.tsx`](apps/mobile/app/(tabs)/today.tsx)):
  - Date switcher (`<`, `Today`, `>`), SVG [`ProgressRing`](apps/mobile/src/components/ProgressRing.tsx), offline/outbox status banner, missed-yesterday `Reschedule` prompt, and soft daily study budget warning.
  - [`HabitRow`](apps/mobile/src/components/HabitRow.tsx): 1-tap completion, Skip button (preserves streaks neutrally), 5-second [`UndoToast`](apps/mobile/src/components/UndoToast.tsx), manual step input + **Sync** button (Health Connect / Pedometer), workout stopwatch timer + `+10 min`, aptitude `+1` / `+5` counter, and LeetCode `+1 problem` / **Check LC**.
- **Add / Edit Habit** ([`habit-modal.tsx`](apps/mobile/app/habit-modal.tsx)): Type chips, target, unit, repeat days, reminder time/toggle, and archive.
- **Create / Edit Course** ([`create-course.tsx`](apps/mobile/app/create-course.tsx)):
  - **Step 1**: Title, level (`beginner`, `intermediate`, `advanced`), days (`1–90`), minutes/day (`5–360`), start date (`YYYY-MM-DD`).
  - **Step 2**: Day selector (`Day 1..N`) with non-blocking over-budget warning, add/edit/delete/reorder to-dos (`title`, `minutes`, optional `notes`), and **Copy to other days** modal (`All remaining`, `Every 2nd day`, or specific days).
  - Auto-saves an in-progress `CourseDraft` to SQLite (`course_draft`) so closing the app loses nothing.
  - Computes `dueDate = addDays(startDate, dayNumber - 1)` in the user's timezone.
  - Supports editing any saved course via `create-course?id=<courseId>`.
- **Courses & Course To-Dos** ([`courses.tsx`](apps/mobile/app/(tabs)/courses.tsx), [`course/[id].tsx`](apps/mobile/app/course/[id].tsx)): Course cards with % progress and next task; dedicated course detail page with collapsible weeks, task checkboxes, edit button, delete, and reschedule.
- **Progress** ([`progress.tsx`](apps/mobile/app/(tabs)/progress.tsx)): Current/best streak cards, 7-day bar chart, 10-week calendar heatmap, and per-habit 14-day completion rates.
- **Profile** ([`profile.tsx`](apps/mobile/app/(tabs)/profile.tsx)): Daily study budget, public LeetCode username, reminder & quiet-hours toggles, light/dark/system theme, scalable text (`standard`, `large`, `xlarge`), CSV share export, sign out, and account deletion.

### Offline Storage, Permissions & Android Polish
- **Offline SQLite + Outbox** ([`sqlite.ts`](apps/mobile/src/db/sqlite.ts), [`useAppStore.ts`](apps/mobile/src/store/useAppStore.ts)): All habit, habit log, course, task, and profile changes write to `expo-sqlite` immediately and queue idempotent mutations in `outbox` for `POST /sync`.
- **Just-in-time permissions**:
  - Notification permissions ([`notifications.ts`](apps/mobile/src/services/notifications.ts)) are requested only when enabling a habit reminder or toggling Reminders on in Profile.
  - Step permissions ([`steps.ts`](apps/mobile/src/services/steps.ts), Android `minSdkVersion: 26` for Health Connect) are requested only when tapping **Sync** on a Walking habit.
- **Android UX**: `SafeAreaProvider` + `SafeAreaView` edges, `KeyboardAvoidingView` on form screens, `BackHandler` in `create-course.tsx` (Step 2 returns to Step 1), and 48dp+ touch targets.

---

## 4. Deployment & Verification

- **Backend hosting**: [`render.yaml`](render.yaml) (Render Node web service `cadence-api` + PostgreSQL 18 `cadence-db`, live at `https://cadence-api-q03u.onrender.com`) and [`apps/api/Dockerfile`](apps/api/Dockerfile).
- **Android APK builds**: [`apps/mobile/eas.json`](apps/mobile/eas.json) (`development`, `preview`, and `production` APK profiles).
- **Verified checks**:
  - `npm run test`: `@cadence/shared` ([`habitLogic.test.ts`](packages/shared/tests/habitLogic.test.ts), 4/4 passed) and `@cadence/api` ([`api.test.ts`](apps/api/tests/api.test.ts), 4/4 passed with `InMemoryRepository`).
  - `npm run lint`: `tsc --noEmit` passed across `@cadence/shared`, `@cadence/api`, and `@cadence/mobile`.
  - `npm run build:api`: `tsc -p tsconfig.json` passed.
