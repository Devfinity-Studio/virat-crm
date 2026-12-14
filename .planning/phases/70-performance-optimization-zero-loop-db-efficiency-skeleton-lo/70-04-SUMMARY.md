# Phase 70-04 Summary: Admin, Live Map, Reports & Deployment

## Changes Implemented
- **Admin & Reports (`admin/reports`, `BpsReportTab`, `admin/users`, `admin/manage`, `admin/feature-access`, `admin/org-chart`, `admin/developer`, `admin/exports`, `admin/imports`):**
  - `admin/reports/page.tsx` & `BpsReportTab.tsx`: converted raw `<select>` controls to ShadCN `<Select>`, replaced `TargetUserSelect` manual overlay with ShadCN `<Popover>` + `<Command>`, converted the Add BPS Entry modal to ShadCN `<Dialog>`, replaced spinners with `<RoutePageSkeleton>`/`<TableSkeleton>`/`<Skeleton>`, while preserving print/Excel individual report tables untouched.
  - `admin/feature-access/page.tsx`: replaced custom `<table>`, `<button role="switch">` toggles, and info banners with ShadCN `<Table>`, `<Switch>`, `<Alert>`, and `<TableSkeleton>` gated on `rolesLoading || permissionsLoading`.
  - `admin/manage/page.tsx`, `admin/users/page.tsx`, `admin/users/[id]/page.tsx`, `AddUserForm.tsx`, `admin/developer/page.tsx`, `admin/exports/page.tsx`, `admin/imports/page.tsx`, `admin/org-chart/page.tsx`: migrated manual modals to ShadCN `<Dialog>`, native `confirm()`/`alert()` calls to `<ConfirmDialog>` + `toast`, `<table>`s to `<Table>`, custom view tabs to ShadCN `<Tabs>`, and spinners to Skeletons.
- **Live Map, Field Reports & Profile (`LiveTeamMap`, `admin/live-map`, `MileageReportList`, `reports/field-support/new`, `profile`):**
  - Ensured `LiveTeamMap` slideout panel and right-click pin context menu sit above Leaflet panes (`z-[1200]` / `z-[1250]`), upgraded `admin/live-map` loading fallback to `<MapSkeleton />`, upgraded `MileageReportList` & `reports/field-support/new` to `<Table>` + `<Select>` + `<TableSkeleton>`, and added `<DetailSkeleton />` in `profile/page.tsx`.
