---
phase: 69-deep-clutter-cleanup-sidebar-reclassification-dead-page-db-d
plan: 01
status: complete
---

# Summary 69-01: Dead/Duplicate Pages, Dead UI Buttons & Sidebar Reclassification

- Deleted 5 dead, mockup, duplicate, or orphaned App Router pages (`src/app/documents/page.tsx`, `src/app/attendance/page.tsx`, `src/app/reports/advance-register/page.tsx`, `src/app/reports/replacement-register/page.tsx`, `src/app/inventory/transfers/page.tsx`) and removed orphaned `getAdvanceRegister` & `getReplacementRegister` endpoints from `src/server/api/routers/reports.ts`.
- Reclassified `DesktopSidebar.tsx` into 5 categories (`Overview`, `Sales & Customers`, `Catalog & Stock`, `Field & Reports`, `Admin & Account`) with functional labels and distinct icons, and updated `DashboardLayout.tsx` titles and `DashboardView.tsx` quick-launch cards cleanly.
- Fixed broken links (`/admin` in `admin/imports/page.tsx`, `/sales/${order.id}` in `crm/[id]/page.tsx`), wrapped `admin/exports`, `admin/imports`, `admin/feature-access`, and `replacements` in `<DashboardLayout>` / `<FeatureGate>`, aligned `FeatureGate.tsx` Developer bypass, and updated `AVAILABLE_FEATURES` in `admin/developer/page.tsx`.
- Removed dead `Filters` buttons (`inventory/page.tsx`, `CustomerList.tsx`), permanently disabled SKU input handler, unused `updateStatus` in `replacements/page.tsx`, and replaced the misaligned items table in `advances/new/page.tsx` with `<SaleItemsTable />`.
