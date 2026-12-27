# Day by Day

Day by Day is an Android app for daily habits (walking, workout, aptitude, LeetCode, custom) and self-made courses tracked as dated to-dos, with reminders, streaks, progress charts, and offline sync.

## Monorepo Structure

- `packages/shared` (`@cadence/shared`): TypeScript types, Zod schemas, and pure logic (streaks, heatmaps, quiet hours, rescheduling, daily study budget).
- `apps/api` (`@cadence/api`): Fastify + Drizzle ORM + PostgreSQL backend (Google Sign-In, JWT rotation, idempotent `/sync`, manual courses & tasks, public LeetCode check).
- `apps/mobile` (`@cadence/mobile`): Expo (React Native) Android app with `expo-sqlite` offline storage, outbox sync, `expo-notifications` reminders, and Android Health Connect / Pedometer step tracking.

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start PostgreSQL and configure environment variables:
   ```bash
   cp .env.example .env
   docker compose up -d
   npm --workspace=@cadence/api run db:migrate
   ```
3. Run the API:
   ```bash
   npm run dev:api
   ```
4. Run the Android app (requires an Expo dev build for Health Connect, Pedometer, and SQLite):
   ```bash
   npm run dev:android
   ```

## Scripts

- `npm run test` — Run `@cadence/shared` and `@cadence/api` Vitest suites
- `npm run lint` — Typecheck `@cadence/shared`, `@cadence/api`, and `@cadence/mobile`
- `npm run build:shared` — Build `@cadence/shared`
- `npm run build:api` — Build `@cadence/api`
