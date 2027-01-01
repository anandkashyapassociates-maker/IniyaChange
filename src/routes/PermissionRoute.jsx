import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAdminAuth } from '../features/auth/AdminAuthContext';
import LoadingState from '../components/LoadingState';
import { hasAnyStaffPermission, isStaffUser } from '../utils/staffPermissions';

/**
 * Route guard enforcing granular SuperAdmin-assigned permissions for Staff.
 * Clinic Administrators always have full access.
 * Staff users lacking all required permissions are redirected to /admin/dashboard.
 */
export default function PermissionRoute({ anyOf = [] }) {
  const { user, isLoading } = useAdminAuth();
  const location = useLocation();

  if (isLoading) {
    return <LoadingState fullPage message="Verifying access permissions..." />;
  }

  if (isStaffUser(user) && !hasAnyStaffPermission(user, anyOf)) {
    return <Navigate to="/admin/dashboard" state={{ from: location }} replace />;
  }

  return <Outlet />;
}
