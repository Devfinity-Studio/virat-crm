/**
 * Shared Drizzle column projection for user relations.
 * Explicitly omits password hashes and auth lockout state from API responses and Neon egress.
 */
export const SAFE_USER_RELATION_COLUMNS = {
  id: true,
  email: true,
  employeeCode: true,
  firstName: true,
  lastName: true,
  fatherName: true,
  profilePhoto: true,
  joiningDate: true,
  dob: true,
  bloodGroup: true,
  joiningRole: true,
  promotionDate: true,
  role: true,
  branchId: true,
  isActive: true,
  lastActiveAt: true,
  lastLat: true,
  lastLng: true,
  connectivityStatus: true,
  phone: true,
  createdAt: true,
} as const;

export const SAFE_USER_COMPACT_COLUMNS = {
  id: true,
  firstName: true,
  lastName: true,
  employeeCode: true,
  role: true,
  branchId: true,
} as const;
