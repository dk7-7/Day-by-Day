# Security Specification — Cadence

## Data Invariants
1. Every document lives under `/users/{userId}/...` and is strictly isolated to `request.auth.uid == userId`.
2. Users cannot read, list, create, update, or delete another user's settings, habits, logs, or courses.
3. All document IDs (`userId`, `habitId`, `logId`, `courseId`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
4. `ownerId` inside every document must equal `request.auth.uid` on create and remain immutable on update.
5. `createdAt` is immutable and must equal `request.time` on create; `updatedAt` must equal `request.time` on create and update.
6. Only explicitly allowed schema keys are accepted (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly` on update).
7. Every string field is bounded in `.size()`, every number is range-bounded, and every list (`repeatDays`, `tasks`) is strictly size-bounded.
8. Unauthenticated requests and unverified email accounts are denied all reads and writes.

## Dirty Dozen Adversarial Payloads
1. **Cross-user read**: Authenticated user A attempts `get(/users/userB/habits/h1)` -> DENIED.
2. **Cross-user list**: Authenticated user A attempts `list(/users/userB/courses)` -> DENIED.
3. **Owner spoofing on create**: User A creates `/users/userA/habits/h1` with `ownerId: "userB"` -> DENIED.
4. **Shadow field on create**: User A creates a habit containing extra key `isAdmin: true` -> DENIED.
5. **Shadow field on update**: User A updates a habit adding `verified: true` -> DENIED.
6. **ID poisoning**: User A creates `/users/userA/habits/` with a 200-char ID or invalid characters (`$bad!`) -> DENIED.
7. **Target value poisoning**: User A sets `habit.target` to `-5` or `"1000"` or `9999999` -> DENIED.
8. **Unbounded repeatDays**: User A submits 50 entries in `repeatDays` -> DENIED.
9. **Immutable field mutation**: User A modifies `createdAt` or `ownerId` during update -> DENIED.
10. **Forged timestamp**: User A sends a client timestamp from 2020 for `updatedAt` -> DENIED.
11. **Unverified email write**: Token with `email_verified: false` writes to `/users/userA/logs/l1` -> DENIED.
12. **Blanket root access**: Any user reads or writes `/otherCollection/doc1` -> DENIED by catch-all rule.
