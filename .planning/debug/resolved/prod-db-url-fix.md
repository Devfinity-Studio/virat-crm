---
status: resolved
trigger: "/gsd-debug urgent fix needed. in the prod you have used the dev url for database. fix it use the pproduction url"
created: 2026-12-14T22:51:00+05:30
updated: 2026-12-14T23:00:00+05:30
---

## Symptoms
- Production Cloudflare Worker (`virat-crm` / `https://crm.viratbioplaantec.com`) was pointing `DATABASE_URL` at the development Neon branch (`ep-muddy-brook-aifppzy7-pooler`) instead of the production Neon branch (`ep-small-bonus-aiczjiz2-pooler`).

## Root Cause
- Prior Cloudflare Worker deploys ran `pnpm exec cf deploy --prebuilt --secrets-file .dev.vars --force`, which uploaded `.dev.vars`'s `ep-muddy-brook-aifppzy7-pooler` connection string into production Worker secrets. Additionally, `.env.prod` still had `ep-muddy-brook-aifppzy7-pooler` active on line 5 while the production `ep-small-bonus-aiczjiz2-pooler` URL and `AUTH_SECRET` were commented out.

## Resolution
- Verified all 32 tables and columns (including `virat-crm_sale_item` override columns `product_name`, `brand`, `unit`, `hsn_code`) already exist on the production Neon DB (`ep-small-bonus-aiczjiz2-pooler`).
- Updated `.env.prod` (gitignored) to activate the production `DATABASE_URL` (`ep-small-bonus-aiczjiz2-pooler`) and `AUTH_SECRET`.
- Deployed Cloudflare Worker `virat-crm` with `--secrets-file .env.prod` (`pnpm exec cf deploy --prebuilt --secrets-file .env.prod --force`, Version ID `b8eddfb5-30d3-4ca3-94e7-ed3d27e00004`).
- Scanned and cleared any `cache:*` Upstash Redis entries and verified live production `/api/health`, `/api/app-version`, and `/login`.
