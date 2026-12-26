import React, { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import Topbar from './Topbar';
import ToastNotifications from '../components/ToastNotifications';
import { useAdminAuth } from '../features/auth/AdminAuthContext';

export default function AdminLayout() {
  const { user, logout } = useAdminAuth();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const location = useLocation();
  const isWideCalendar = location.pathname.startsWith('/admin/appointments/calendar');

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Toast notifications container */}
      <ToastNotifications />

      {/* Admin Navigation Sidebar */}
      <Sidebar
        role="admin"
        user={user}
        onLogout={logout}
        isOpen={mobileSidebarOpen}
        onClose={() => setMobileSidebarOpen(false)}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        <Topbar
          role="admin"
          user={user}
          onLogout={logout}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
        />

        <main className={`flex-1 ${isWideCalendar ? 'p-3 sm:p-4' : 'px-4 py-4 sm:px-6 sm:py-5 lg:px-7 lg:py-5'} max-w-full w-full`}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}

