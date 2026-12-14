---
phase: 69-deep-clutter-cleanup-sidebar-reclassification-dead-page-db-d
plan: 02
status: complete
---

# Summary 69-02: Unused Files, Root Clutter & Dependency Pruning

- Deleted 4 dead non-UI files (`src/app/sales/new/page_form.txt`, `MockLocationPinger.tsx`, `Footer.tsx`, `PageTransition.tsx`), `use-mobile.ts`, 37 unused `src/components/ui/*` components (33 direct + 4 transitive), 5 legacy one-off DB scripts (`src/server/db/*`), 10 ad-hoc scripts (`scripts/*`), `public/index.html`, `start-database.sh`, `.next/`, `.vercel/`, and `tsconfig.tsbuildinfo`.
- Consolidated `form.tsx` to `radix-ui`, simplified `sonner.tsx` to light theme without `next-themes`, and fixed Turf v7 `{ units: "meters" }` in `src/app/api/cron/mileage/route.ts` while dropping `@turf/helpers`.
- Removed 28 unused/duplicate packages in `package.json`, moved `@types/leaflet` to `devDependencies`, ran `pnpm install`, and synced Capacitor plugins cleanly (`npx cap sync android`).
