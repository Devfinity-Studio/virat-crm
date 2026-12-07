---
phase: 61
plan: 01
status: complete
wave: 1
requirements: [DB-OPT-01, DB-OPT-02, DB-OPT-07]
---

# Plan 61-01 Summary: Redis Sync Clock, Neon Pooler Hardening & Schema Index Migration

- Installed `@upstash/redis` (`1.41.1`) via `pnpm`.
- Added optional `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` to `src/env.js` and `.env.example`.
- Created zero-DB `src/lib/redis.ts` exporting `LOCATION_TTL_SECONDS = 900`, `STAGING_TTL_SECONDS = 172_800` (48h), `CACHE_TTL_SECONDS = 300`, `FOUR_HOURS_MS = 14_400_000`, `MAX_SYNC_JITTER_MS = 45_000`, `computeDeterministicJitterMs`, `computeGlobalSyncWindow`, `getRedisClient`, `getRedisClientWithTimeout(1500)` (`retry: false`, `AbortSignal.timeout`), `existsWithTimeout`, `verifyFieldGpsSession`, and `readLiveTelemetryFromRedis`.
- Hardened `src/server/db/index.ts` for Neon `-pooler` (`prepare: false`, `max: 5` prod / `10` dev, `idle_timeout: 20`, `connect_timeout: 10`, `max_lifetime: 300`).
- Declared missing FK, composite, polymorphic, and functional `lower(...)` indexes across 17 Drizzle schema files and applied all 44 `CREATE INDEX IF NOT EXISTS` statements cleanly on both Neon `dev` (`br-falling-dawn-ai2d3a5d`) and `production` (`br-tiny-darkness-aid5zfky`).
- Verified `tests/unit/redis-sync-clock.test.ts` (4/4 tests passing).
