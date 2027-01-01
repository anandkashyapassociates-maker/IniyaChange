/**
 * Frontend helpers for checking Staff Panel & Inside-Section permissions.
 * Clinic Administrators always pass every permission check.
 */

export function isStaffUser(user) {
  return Boolean(
    user?.role?.toLowerCase() === 'staff' ||
      user?.user_type?.toLowerCase() === 'staff' ||
      user?.is_staff ||
      user?.role === 'Staff Practitioner' ||
      user?.staff_code
  );
}

export function getStaffPermissions(user) {
  return Array.isArray(user?.permissions) ? user.permissions : [];
}

export function hasStaffPermission(user, permission) {
  if (!user) return false;
  if (!isStaffUser(user)) return true; // Full Clinic Admin
  if (!permission) return true;
  return getStaffPermissions(user).includes(permission);
}

export function hasAnyStaffPermission(user, permissions = []) {
  if (!user) return false;
  if (!isStaffUser(user)) return true; // Full Clinic Admin
  if (!Array.isArray(permissions) || permissions.length === 0) return true;
  const granted = getStaffPermissions(user);
  return permissions.some((p) => granted.includes(p));
}
