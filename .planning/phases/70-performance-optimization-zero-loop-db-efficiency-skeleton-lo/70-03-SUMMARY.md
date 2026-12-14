# Phase 70-03 Summary: Shared Primitives, Auth, Dashboard & Operational UI Upgrades

## Changes Implemented
- **Shared Components (`src/app/_components/`):**
  - `NotificationBell.tsx`: migrated custom `useRef` dropdown to ShadCN `<Popover>`, `<ScrollArea>`, `<Badge>`, and `<Skeleton>` loaders.
  - `EmployeeSearchCombobox.tsx` & `MultiSelectInput.tsx`: replaced manual autocomplete dropdowns with ShadCN `<Popover>` + `<Command>` (`CommandInput`, `CommandList`, `CommandItem`).
  - `FileUploader.tsx` & `FileGallery.tsx`: replaced custom progress bar & error box with `<Progress>` + `<Alert>` and replaced native `alert()` with `toast.error()`.
  - `QuickAddProductModal.tsx`: replaced `fixed inset-0` overlay and raw `<select>`s with ShadCN `<Dialog>` and `<Select>`.
  - `SaleItemsTable.tsx`: upgraded interactive items `<table>` and raw `<select>` to ShadCN `<Table>` and searchable `<Popover>` + `<Command>` product picker (preserving all per-instance overrides and `__NEW__` quick-add).
  - `FeatureGate.tsx` & `PermissionRequiredModal.tsx`: replaced raw loading blocks and `alert()` with `<RoutePageSkeleton />` and `toast.info()`.
- **Core Operational Pages (`DashboardView`, `login`, `crm`, `sales`, `advances`, `replacements`, `inventory`, `products`):**
  - `DashboardView.tsx`: applied Aceternity `BentoGrid` / `BentoGridItem` for KPI metrics, ShadCN `<Alert>` for low-stock banners, and `<Skeleton>` placeholders while permissions resolve.
  - `login/page.tsx`, `sales/new/page.tsx`, `sales/[id]/edit/page.tsx`, `advances/new/page.tsx`, `replacements/new/page.tsx`: replaced all raw `<select>`s and `<table>`s with ShadCN `<Select>`, `<Table>`, `<Checkbox>`, and `<FormSkeleton>`/`<TableSkeleton>`.
  - `sales/page.tsx`, `advances/page.tsx`, `replacements/page.tsx`, `inventory/page.tsx`, `products/page.tsx`, `crm/**`: removed dummy `"ORD-000000"` / placeholder text, replaced loading spinners with `<TableSkeleton>` / `<CardGridSkeleton>` / `<DetailSkeleton>`, replaced `fixed inset-0` modals with `<Dialog>`, replaced native `confirm()`/`alert()` with `<ConfirmDialog>` and Sonner toasts, and removed redundant inner `p-8` wrappers.
