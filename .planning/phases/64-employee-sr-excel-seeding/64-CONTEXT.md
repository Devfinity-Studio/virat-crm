# Phase 64 Context: Employee & E-Code Bulk Seeding from SRs Excel Workbook

## Source Workbook
`E:\work\virat-crm\data\3. SB-LB Sep26  GANDHI NAGAR Rough.xlsx`, sheet `SRs `:
- `BRANCH:AHMEDABAD` (`branch_id = 2`)
- Columns: `B = SL`, `C = E-Code`, `D = Name of SR /SE`, `E = Desig.`, `F = DOJ`
- Verified counts: `77` employee rows total — `74` with valid E-Codes and `3` (`ST`) with blank E-Codes.
- Group hierarchy: Each group starts with a `GL` (`Group Leader`, e.g., `SL = 1.1`, `2.1`, `3.1`, ...) followed by `ST`/`SR` members until a `TOTAL` row.

## Integrity Rules
1. **Zero False Entries:** Skip `TOTAL` rows, empty rows, and the `3` rows with blank `E-Code`. Never invent fake E-Codes.
2. **Preserve Existing Logins:** If an `employee_code` already exists in `virat-crm_user`, skip modifying that user's credentials/profile (idempotent).
3. **Common Initial Password:** Hash `"EMP001"` with `bcrypt` (`saltRounds = 10`) for newly seeded accounts.
4. **Role & Hierarchy Mapping:** `GL` maps to `Manager` (`joiningRole: "GL"`); `ST` / `SR` map to `Employee` (`joiningRole: "ST" | "SR"`), linked to their group's `GL` via `virat-crm_user_managers`.
