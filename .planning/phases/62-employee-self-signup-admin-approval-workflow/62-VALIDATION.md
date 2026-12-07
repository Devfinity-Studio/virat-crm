---
phase: 62
slug: employee-self-signup-admin-approval-workflow
status: ready
nyquist_compliant: true
wave_count: 3
plan_count: 3
---

# Phase 62: Validation & Verification Contract (Nyquist)

## 1. Baseline
- `pnpm tsc --noEmit` -> **0 errors**
- `pnpm vitest run` -> **11 test files passed (11), 74 tests passed (74)**

## 2. Per-Plan Verification Matrix
| Plan | Wave | Requirements | Tests / Checks | Commands |
|---|---|---|---|---|
| `62-01` | 1 | `SIGNUP-02` | Schema compilation, Neon `dev`/`production` `virat-crm_signup_request` table creation, shared `provisionEmployeeUser` helper type safety | `pnpm tsc --noEmit` |
| `62-02` | 2 | `SIGNUP-01`, `SIGNUP-02`, `SIGNUP-03` | `tests/integration/signup-approval.test.ts` (public signup writes pending `signupRequests` with hashed password and ZERO `users` insert; rejects missing 5 docs / duplicate email / `Developer` role; `approveSignupRequest` atomically creates `users` + `userManagers` + `userDocuments`; `rejectSignupRequest` marks rejected; `getPublicSignupUploadUrl` rejects disallowed MIME types) | `pnpm tsc --noEmit && pnpm vitest run tests/integration/signup-approval.test.ts` |
| `62-03` | 3 | `SIGNUP-01`, `SIGNUP-03` | Full `pnpm tsc --noEmit && pnpm vitest run` confirming zero regressions + UI parity check across `/signup`, `/login?signup=pending`, and `/admin/users` Pending Approvals tab | `pnpm tsc --noEmit && pnpm vitest run` |
