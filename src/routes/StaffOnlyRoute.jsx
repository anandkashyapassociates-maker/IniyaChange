import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAdminAuth } from '../features/auth/AdminAuthContext';
import LoadingState from '../components/LoadingState';

/**
 * Route Guard that strictly restricts access to logged-in Staff members.
 * Clinic Administrators attempting to navigate to a Staff-only URL (such as /admin/kyc)
 * are redirected back to the Admin dashboard.
 */
export default function StaffOnlyRoute() {
  const { user, isLoading } = useAdminAuth();
  const location = useLocation();

  if (isLoading) {
    return <LoadingState fullPage message="Checking staff access..." />;
  }

  const isStaff =
    user?.role?.toLowerCase() === 'staff' ||
    user?.user_type?.toLowerCase() === 'staff' ||
    Boolean(user?.is_staff) ||
    user?.role === 'Staff Practitioner' ||
    Boolean(user?.staff_code);

  if (!isStaff) {
    return <Navigate to="/admin/dashboard" state={{ from: location }} replace />;
  }

  return <Outlet />;
}
