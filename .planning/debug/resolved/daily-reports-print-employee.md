---
status: resolved
trigger: "/gsd-debug the print button beisdes the download button after the search bar doesnt give option to print that employee's report"
created: 2026-12-15T15:02:35+05:30
updated: 2026-12-15T15:07:00+05:30
---

## Symptoms
- Clicking **Print** beside **Download** after the search bar in Daily Activity Reports (`ReportList.tsx`) only offered `"Open Blank Printable A4 Sheet"` (without `mode=filled`) and `"Download Daily Report (PDF)"` in `PrintReportDialog`, and was disabled unless the separate inline employee dropdown was changed first.
- `/reports/print` dropped `userId`/`date` when toggling between Blank and Pre-filled, ignored date ranges, and fell back to the logged-in admin's profile/branch when loading an employee with 0 reports on a single day.

## Resolution
- [PrintReportDialog.tsx](file:///e:/work/virat-crm/src/app/_components/reports/PrintReportDialog.tsx): Added **Print Employee Report (Filled A4)** button opening `/reports/print?userId=...&date=...&startDate=...&endDate=...&mode=filled`, plus an in-dialog Employee selector when `employees` are passed.
- [ReportList.tsx](file:///e:/work/virat-crm/src/app/_components/reports/ReportList.tsx): Synced the top team filter selection into `printEmployeeId`, kept the **Print** button beside Download clickable, and passed `usersForPrint` to `PrintReportDialog`.
- [page.tsx](file:///e:/work/virat-crm/src/app/reports/print/page.tsx) & [PrintButton.tsx](file:///e:/work/virat-crm/src/app/reports/print/PrintButton.tsx): Added `startDate`/`endDate` support to `listScopedReports`, resolved the selected employee's name/designation/branch/e-code accurately, and preserved `userId`/`date`/`startDate`/`endDate` across Blank/Pre-filled toggles.

## Verification
- `pnpm tsc --noEmit` exit `0`; `pnpm vitest run` passed all `20` test files (`102 passed`); `pnpm run build:vinext` built in `5.70s`.
- Headless Chrome against `vite preview` verified `/reports` **Print** button opens `Print Daily Reports` with `"Print Employee Report (Filled A4)"`, `"Open Blank Printable A4 Sheet"`, and `"Download Daily Report (PDF)"`, and `/reports/print?userId=...&mode=filled` renders that employee's name and e-code with `0` console errors.
