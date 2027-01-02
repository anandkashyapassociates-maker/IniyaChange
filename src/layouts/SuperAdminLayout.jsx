import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import Topbar from './Topbar';
import ToastNotifications from '../components/ToastNotifications';
import { useSuperAdminAuth } from '../features/auth/SuperAdminAuthContext';

export default function SuperAdminLayout() {
  const { user, logout } = useSuperAdminAuth();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Toast notifications container */}
      <ToastNotifications />

      {/* Super Admin Navigation Sidebar */}
      <Sidebar
        role="superadmin"
        user={user}
        onLogout={logout}
        isOpen={mobileSidebarOpen}
        onClose={() => setMobileSidebarOpen(false)}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        <Topbar
          role="superadmin"
          user={user}
          onLogout={logout}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
        />

        <main className="flex-1 px-4 py-4 sm:px-6 sm:py-5 lg:px-7 lg:py-5 max-w-full w-full">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

