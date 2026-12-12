# Phase 67: Employee Phone Number Registration & Onboarding Congratulations SMS

## Context & User Request
- While registering a new employee, add a **Phone Number** field (`AddUserForm` + `signup` + `createUser` / `approveSignupRequest`).
- After successful addition, send a **congratulations SMS** to that phone number with their new **Employee Code**.
- If the employee is registered as a **Manager**, the SMS must also include the **Google Play Store application download link** and **login instructions**.

## Key Files to Inspect During Planning
- `src/app/admin/users/AddUserForm.tsx`
- `src/app/signup/page.tsx`
- `src/server/api/routers/users.ts`
- `src/server/lib/services/userProvisioningService.ts`
- `src/server/lib/communication.ts`
- `src/server/db/schema/users.ts` & `src/server/db/schema/signupRequests.ts`
