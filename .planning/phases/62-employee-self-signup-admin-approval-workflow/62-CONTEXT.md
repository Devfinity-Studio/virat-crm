# Phase 62: Employee Self-Signup & Admin Approval Workflow — Context

**Added via:** `/gsd-phase add`
**Planned via:** Gravitas Engineering Reliability Runtime + GSD
**Date:** 2026-12-07

---

## 1. User Request
> add signup function with all the details as mentioned in the "add new employee" form in user management. but dont save and send it for approval. the admin will approve through user management and then the login will be saved

---

## 2. Field Parity Inventory (`AddUserForm.tsx` -> `/signup`)
Verified from [src/app/admin/users/AddUserForm.tsx](file:///e:/work/virat-crm/src/app/admin/users/AddUserForm.tsx):
- **Identity & Auth:** `firstName`, `lastName`, `fatherName`, `email`, `password`
- **Employment & Personal:** `joiningDate`, `dob`, `bloodGroup` (`A+`, `A-`, `B+`, `B-`, `O+`, `O-`, `AB+`, `AB-`), `role`, `joiningRole`, `branchId`, `managerIds` (reporting managers)
- **Employee Code:** Auto-generated sequential (`codeSeries`) OR optional manual `employeeCode` with real-time uniqueness check
- **Uploads:** `profilePhoto` + 5 required onboarding documents (`"10th marksheet"`, `"12th marksheet"`, `"character certificate"`, `"stamp papers"`, `"requirement form"`)

---

## 3. Requirements (`SIGNUP-01` .. `SIGNUP-03`)
- **`SIGNUP-01`**: Expand `/signup` ([src/app/signup/page.tsx](file:///e:/work/virat-crm/src/app/signup/page.tsx)) to collect all "Add New Employee" fields, profile photo, and all 5 required onboarding documents via public-safe R2 upload.
- **`SIGNUP-02`**: Persist self-signup submissions in a dedicated `virat-crm_signup_request` pending-approval table (with bcrypt-hashed password) **without** creating an active `virat-crm_user` login row, and notify Admins.
- **`SIGNUP-03`**: Add a **Pending Approvals** workflow in Admin User Management ([src/app/admin/users/page.tsx](file:///e:/work/virat-crm/src/app/admin/users/page.tsx)) allowing Admins to inspect submitted details/documents, optionally adjust role/branch/E-Code, and **Approve** (creating & saving the user login, manager links, and documents) or **Reject**.

---

## <decisions>
- **D-01:** Pending signups are stored in a dedicated `virat-crm_signup_request` table (`status: "Pending" | "Approved" | "Rejected"`) rather than `isActive: false` rows in `virat-crm_user`, guaranteeing that no login credentials, employee code slot, or active user record exists until an Admin explicitly approves.
- **D-02:** Passwords submitted on `/signup` are hashed immediately with `bcrypt.hash(password, 10)` into `passwordHash` and never stored in plaintext; upon approval, `passwordHash` is copied directly into `users.password` without requiring re-entry.
- **D-03:** `GenericUploader.tsx` supports an optional `publicSignup?: boolean` mode calling a dedicated `publicProcedure` `storage.getPublicSignupUploadUrl` restricted to image/PDF MIME types (`image/jpeg`, `image/png`, `image/webp`, `application/pdf`), max 10MB validation, `signup-pending/` key prefix, and Upstash Redis IP rate limiting (15 requests / 10 min, failing open if Redis is unconfigured).
- **D-04:** Public signup reference options (`users.getPublicSignupOptions`) expose only active branches, non-Developer roles (`name !== "Developer"`), and minimal manager labels (`id`, `firstName`, `lastName`, `branchId`) — never exposing user emails, phones, or Developer accounts; `users.signup` rejects `"Developer"` role requests server-side.
- **D-05:** `users.signup` enforces all 5 required documents (`"10th marksheet"`, `"12th marksheet"`, `"character certificate"`, `"stamp papers"`, `"requirement form"`) and validates uniqueness of `email` and `employeeCode` across BOTH `virat-crm_user` AND `"Pending"` rows in `virat-crm_signup_request`.
- **D-06:** User provisioning logic (employee code generation, `users` insert, `syncUserManagers`, `userDocuments` insert, onboarding email/SMS dispatch, and audit logging) is extracted into a shared transactional helper `provisionEmployeeUser` in `src/server/lib/services/userService.ts` reused by both `users.createUser` and `users.approveSignupRequest` to prevent drift or duplicated logic.
- **D-07:** Admin approval (`users.approveSignupRequest`) runs inside `db.transaction`, verifies `status === "Pending"` (preventing double-approval race conditions), enforces `ctx.settings.maxUsers`, allows optional Admin overrides (`role`, `branchId`, `managerIds`, `employeeCode`), and updates `signupRequests` with `status: "Approved"`, `reviewedById`, `reviewedAt`, and `createdUserId`.
- **D-08:** `/signup` redirects on submit to `/login?signup=pending` showing an explicit pending-approval confirmation banner (no auto-login).
</decisions>

---

## 4. Adversarial Failure Modes & Guardrails
| Risk / Failure Mode | Mitigation Strategy |
|---|---|
| Unauthenticated abuse of public R2 upload URLs (`storage.getPublicSignupUploadUrl`) | `D-03`: Enforce MIME allowlist (`image/*`, `application/pdf`), prefix `signup-pending/`, and Upstash Redis per-IP rate limit. |
| Privilege escalation (`role: "Developer"` or `"Admin"` abuse via public `/signup`) | `D-04`: Exclude `"Developer"` from `getPublicSignupOptions`, reject `"Developer"` in `users.signup` Zod/server validation, and require Admin review before any login is created (`D-07`). |
| Race condition: two Admins click Approve simultaneously on the same pending request | `D-07`: Conditional `UPDATE ... WHERE id = ? AND status = 'Pending' RETURNING *` inside `db.transaction` before creating `users` row. |
| Duplicate email/E-Code submitted while another signup is still `Pending` | `D-05`: Check `lower(email)` & `lower(employee_code)` against both `users` and pending `signupRequests`. |
