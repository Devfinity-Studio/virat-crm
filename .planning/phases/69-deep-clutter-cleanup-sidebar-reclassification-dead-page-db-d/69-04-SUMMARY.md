---
phase: 69-deep-clutter-cleanup-sidebar-reclassification-dead-page-db-d
plan: 04
status: complete
---

# Summary 69-04: Environment Variable Cleanup & Final Deploy

- Deleted unused `.env.local` (`VERCEL_OIDC_TOKEN`, 0 codebase references).
- Removed 3 unused schema keys from `src/env.js` (`NEXT_PUBLIC_GEOCODING_API_URL`, `NEXT_PUBLIC_MAP_TILE_URL`, `NEXT_PUBLIC_MAP_ATTRIBUTION`) whose values are directly configured in `geocoding.ts` and `LiveTeamMap.tsx`.
- Removed dead `VERCEL_URL` SSR branch from `src/trpc/react.tsx`.
- Retained functional optional runtime hooks (`CRON_SECRET`, `TWILIO_*` / `SMS_WEBHOOK_URL` / `PLAY_STORE_APP_URL` / `NEXT_PUBLIC_APP_URL`, and `MIN_APP_VERSION_*` / `LATEST_APP_VERSION_*` / `PLAY_STORE_URL` / `MARKET_URL`) and preserved all active Cloudflare/Neon/R2/Upstash/VAPID secrets.
