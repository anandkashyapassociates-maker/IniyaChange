import React, { useState, useEffect } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  UserPlus,
  User,
  Shield,
  Stethoscope,
  LogOut,
  X,
  Calendar,
  CalendarDays,
  CalendarPlus,
  CalendarCheck,
  ListFilter,
  Sparkles,
  ChevronDown,
  Boxes,
  PlusCircle,
  AlertTriangle,
  Package,
  FolderTree,
  Layers,
  FileText,
  Wallet,
  Clock,
  Building2,
  Lock,
  UserCheck,
  TrendingUp,
  ShoppingBag,
  Receipt,
  History,
  BarChart3,
  Percent,
  BookmarkPlus,
  BookmarkCheck,
  ShieldCheck,
  RotateCcw,
} from 'lucide-react';

import { getImageUrl } from '../utils/imageUrl';

export default function Sidebar({
  role = 'admin', // 'superadmin' | 'admin'
  user,
  onLogout,
  isOpen = false,
  onClose,
}) {
  const isSuperAdmin = role === 'superadmin';
  const location = useLocation();

  const isInProfile = location.pathname.startsWith('/admin/profile') || location.pathname.startsWith('/admin/kyc');
  const [profileOpen, setProfileOpen] = useState(isInProfile);

  const isInClinicManagement = location.pathname.startsWith('/admin/clinic-management') && !location.pathname.startsWith('/admin/clinic-management/staff-biz-commission');
  const [clinicManagementOpen, setClinicManagementOpen] = useState(isInClinicManagement);

  const isAppointmentsActive = location.pathname.startsWith('/admin/appointments') || location.pathname.startsWith('/admin/package');
  const [appointmentsOpen, setAppointmentsOpen] = useState(isAppointmentsActive);

  const isOpenBookingsActive = location.pathname.startsWith('/admin/open-bookings');
  const [openBookingsOpen, setOpenBookingsOpen] = useState(isOpenBookingsActive);

  const isCounsellingActive = location.pathname.startsWith('/admin/counselling');
  const [counsellingOpen, setCounsellingOpen] = useState(isCounsellingActive);

  const isInReports = location.pathname.startsWith('/admin/inventory/reports') || location.pathname.startsWith('/admin/reports') || location.pathname.startsWith('/admin/clinic-management/staff-biz-commission');
  const isInInventory = location.pathname.startsWith('/admin/inventory') && !isInReports;
  const isInSelling = location.pathname.startsWith('/admin/selling-products');
  const [inventoryOpen, setInventoryOpen] = useState(isInInventory);
  const [sellingOpen, setSellingOpen] = useState(isInSelling);
  const [reportsOpen, setReportsOpen] = useState(isInReports);

  useEffect(() => {
    if (isInProfile) {
      setProfileOpen(true);
      setClinicManagementOpen(false);
      setOpenBookingsOpen(false);
      setAppointmentsOpen(false);
      setCounsellingOpen(false);
      setInventoryOpen(false);
      setSellingOpen(false);
      setReportsOpen(false);
    } else if (isInClinicManagement) {
      setProfileOpen(false);
      setClinicManagementOpen(true);
      setAppointmentsOpen(false);
      setOpenBookingsOpen(false);
      setCounsellingOpen(false);
      setInventoryOpen(false);
      setSellingOpen(false);
      setReportsOpen(false);
    } else if (isOpenBookingsActive) {
      setProfileOpen(false);
      setOpenBookingsOpen(true);
      setAppointmentsOpen(false);
      setCounsellingOpen(false);
      setClinicManagementOpen(false);
      setInventoryOpen(false);
      setSellingOpen(false);
      setReportsOpen(false);
    } else if (isAppointmentsActive) {
      setProfileOpen(false);
      setAppointmentsOpen(true);
      setOpenBookingsOpen(false);
      setCounsellingOpen(false);
      setClinicManagementOpen(false);
      setInventoryOpen(false);
      setSellingOpen(false);
      setReportsOpen(false);
    } else if (isCounsellingActive) {
      setProfileOpen(false);
      setCounsellingOpen(true);
      setOpenBookingsOpen(false);
      setAppointmentsOpen(false);
      setClinicManagementOpen(false);
      setInventoryOpen(false);
      setSellingOpen(false);
      setReportsOpen(false);
    } else if (isInReports) {
      setProfileOpen(false);
      setReportsOpen(true);
      setOpenBookingsOpen(false);
      setInventoryOpen(false);
      setSellingOpen(false);
      setAppointmentsOpen(false);
      setCounsellingOpen(false);
      setClinicManagementOpen(false);
    } else if (isInSelling) {
      setProfileOpen(false);
      setSellingOpen(true);
      setOpenBookingsOpen(false);
      setInventoryOpen(false);
      setReportsOpen(false);
      setAppointmentsOpen(false);
      setCounsellingOpen(false);
      setClinicManagementOpen(false);
    } else if (isInInventory) {
      setProfileOpen(false);
      setInventoryOpen(true);
      setOpenBookingsOpen(false);
      setSellingOpen(false);
      setReportsOpen(false);
      setAppointmentsOpen(false);
      setCounsellingOpen(false);
      setClinicManagementOpen(false);
    }
  }, [isInProfile, isInClinicManagement, isOpenBookingsActive, isAppointmentsActive, isCounsellingActive, isInReports, isInSelling, isInInventory]);

  const superAdminNavItems = [
    {
      to: '/superadmin/dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
      color: 'from-blue-600 to-indigo-600',
    },
    {
      to: '/superadmin/admins',
      label: 'Manage Admins',
      icon: Users,
      color: 'from-cyan-600 to-blue-600',
    },
    {
      to: '/superadmin/admins/create',
      label: 'Create Admin',
      icon: UserPlus,
      color: 'from-indigo-600 to-purple-600',
    },
    {
      to: '/superadmin/profile',
      label: 'Profile & Security',
      icon: User,
      color: 'from-violet-600 to-fuchsia-600',
    },
    {
      to: '/superadmin/services',
      label: 'Services',
      icon: Sparkles,
      color: 'from-purple-600 to-pink-600',
    },
  ];

  const isStaff =
    user?.role?.toLowerCase() === 'staff' ||
    user?.user_type?.toLowerCase() === 'staff' ||
    Boolean(user?.is_staff) ||
    user?.role === 'Staff Practitioner' ||
    Boolean(user?.staff_code);

  const adminNavItems = [
    {
      to: '/admin/dashboard',
      label: 'Clinic Dashboard',
      icon: LayoutDashboard,
      color: 'from-blue-600 to-indigo-600',
    },
    {
      key: 'profile',
      label: 'Profile',
      icon: User,
      color: 'from-rose-500 to-pink-600',
      isDropdown: true,
      isOpen: profileOpen,
      onToggle: () => setProfileOpen((prev) => !prev),
      basePath: '/admin/profile',
      activePaths: ['/admin/profile', '/admin/kyc'],
      children: [
        {
          to: '/admin/profile',
          label: 'Profile',
          icon: User,
          end: true,
        },
        ...(isStaff
          ? [
              {
                to: '/admin/kyc',
                label: 'KYC',
                icon: ShieldCheck,
                end: true,
              },
            ]
          : []),
      ],
    },
    // Clinic Management: Visible ONLY to Admin (directly below Profile)
    ...(!isStaff
      ? [
          {
            key: 'clinic-management',
            label: 'Clinic Management',
            icon: Building2,
            color: 'from-emerald-500 to-teal-600',
            isDropdown: true,
            isOpen: clinicManagementOpen,
            onToggle: () => setClinicManagementOpen((prev) => !prev),
            basePath: '/admin/clinic-management',
            children: [
              {
                to: '/admin/clinic-management/staff',
                label: 'Staff Details',
                icon: UserCheck,
              },
              // {
              //   to: '/admin/clinic-management/staff-biz-commission',
              //   label: 'Staff Biz Commission',
              //   icon: Wallet,
              // },
              // {
              //   to: '/admin/clinic-management/sales',
              //   label: 'Sales Team Details',
              //   icon: TrendingUp,
              // },
            ],
          },
        ]
      : []),
    // My Appointments & Payments Report: Only visible to logged-in Staff members (Admin ko show nahi honge)
    ...(isStaff
      ? [
          {
            to: '/admin/my-appointments',
            label: 'My Appointments',
            icon: CalendarCheck,
            color: 'from-emerald-600 to-teal-600',
          },
          {
            to: '/admin/my-biz-volume',
            label: 'Staff Reports',
            icon: Wallet,
            color: 'from-purple-600 to-indigo-600',
          },
          // {
          //   to: '/admin/my-payments',
          //   label: 'Payments Report',
          //   icon: Wallet,
          //   color: 'from-amber-500 to-orange-600',
          // },
        ]
      : []),
    // Patient Directory & Appointments Management: Visible ONLY to Admin (Staff ko show nahi honge)
    ...(!isStaff
      ? [
          {
            to: '/admin/customers',
            label: 'Patient Directory',
            icon: Users,
            color: 'from-teal-500 to-emerald-600',
          },
          {
            key: 'appointments',
            label: 'Packages',
            icon: Calendar,
            color: 'from-blue-600 to-indigo-600',
            isDropdown: true,
            isOpen: appointmentsOpen,
            onToggle: () => setAppointmentsOpen((prev) => !prev),
            basePath: '/admin/appointments',
            children: [
              {
                to: '/admin/package/create',
                label: 'Book Packages',
                icon: CalendarPlus,
              },
              {
                to: '/admin/appointments',
                label: 'Packages Directory',
                icon: ListFilter,
                end: true,
              },
              {
                to: '/admin/appointment-details',
                label: 'Appointment Details',
                icon: CalendarDays,
                end: true,
              },
              {
                to: '/admin/appointments/calendar',
                label: 'Service Calendar',
                icon: CalendarDays,
              },
            ],
          },
          {
            key: 'open_bookings',
            label: 'Open Booking',
            icon: BookmarkCheck,
            color: 'from-indigo-500 to-cyan-600',
            isDropdown: true,
            isOpen: openBookingsOpen,
            onToggle: () => setOpenBookingsOpen((prev) => !prev),
            basePath: '/admin/open-bookings',
            children: [
              {
                to: '/admin/open-bookings/create',
                label: 'Create Openbooking',
                icon: BookmarkPlus,
              },
              {
                to: '/admin/open-bookings',
                label: 'Openbooking Details',
                icon: ListFilter,
                end: true,
              },
            ],
          },
          {
            key: 'counselling',
            label: 'Counselling',
            icon: Stethoscope,
            color: 'from-teal-500 to-cyan-600',
            isDropdown: true,
            isOpen: counsellingOpen,
            onToggle: () => setCounsellingOpen((prev) => !prev),
            basePath: '/admin/counselling',
            children: [
              {
                to: '/admin/counselling/create',
                label: 'Create Counselling',
                icon: CalendarPlus,
              },
              {
                to: '/admin/counselling',
                label: 'Counselling Directory',
                icon: ListFilter,
                end: true,
              },
            ],
          },
        ]
      : []),
  ];

  const inventorySubItems = [
    {
      to: '/admin/inventory/brands',
      label: 'Sub-Categories',
      icon: Layers,
    },
    {
      to: '/admin/inventory/products/create',
      label: 'Create Product',
      icon: PlusCircle,
    },
    {
      to: '/admin/inventory/products',
      label: 'All Products',
      icon: Package,
    },
    {
      to: '/admin/inventory/stocks',
      label: 'Stock Ledger',
      icon: Boxes,
    },
  ];

  const sellingProductSubItems = [
    {
      to: '/admin/selling-products/sell',
      label: 'Product Billing',
      icon: Receipt,
    },
    {
      to: '/admin/selling-products/billing-history',
      label: 'Billing History',
      icon: History,
    },
  ];

  const navItems = isSuperAdmin ? superAdminNavItems : adminNavItems;

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          onClick={onClose}
          className="fixed inset-0 z-40 bg-slate-950/70 backdrop-blur-xs lg:hidden"
        />
      )}

      {/* Sidebar container */}
      <aside
        className={`fixed top-0 left-0 bottom-0 z-50 w-64 bg-slate-900 border-r border-slate-800/90 flex flex-col justify-between transition-transform duration-300 ease-in-out lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Top Branding Section */}
        <div className="flex-1 flex flex-col min-h-0">
          <div className="h-24 px-3.5 border-b border-slate-800/80 flex items-center justify-between shrink-0 bg-slate-950/40">
            <Link
              to={isSuperAdmin ? "/superadmin/dashboard" : "/admin/dashboard"}
              className="flex-1 flex items-center justify-center py-1 group transition-all duration-300"
              title="Iniya Aesthetics &amp; Wellness"
            >
              <img
                src="/logo-gold.png"
                alt="Iniya Aesthetics &amp; Wellness"
                className="h-16 sm:h-[68px] w-auto max-w-[200px] object-contain drop-shadow-[0_3px_16px_rgba(255,230,170,0.3)] group-hover:scale-105 group-hover:drop-shadow-[0_5px_20px_rgba(255,230,170,0.45)] transition-all duration-300"
              />
            </Link>

            <button
              onClick={onClose}
              className="lg:hidden ml-2 text-slate-400 hover:text-white p-1 rounded-lg cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Scrollable Navigation Items */}
          <div className="flex-1 overflow-y-auto py-4 px-3 space-y-1.5 custom-scrollbar">
            <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-widest text-slate-500 micro-label">
              Clinical Desk Modules
            </div>

            {navItems.map((item) => {
              const Icon = item.icon;

              if (item.isDropdown) {
                const isGroupActive = Array.isArray(item.activePaths)
                  ? item.activePaths.some((p) => location.pathname.startsWith(p))
                  : location.pathname.startsWith(item.basePath || '');
                const isDropdownOpen = item.isOpen !== undefined ? item.isOpen : appointmentsOpen;
                const toggleDropdown = item.onToggle || (() => setAppointmentsOpen((prev) => !prev));
                return (
                  <div key={item.key || item.label} className="pt-1.5 pb-1">
                    <button
                      type="button"
                      onClick={toggleDropdown}
                      className={`w-full flex items-center justify-between px-3 py-2.5 rounded-2xl text-xs font-semibold transition-all cursor-pointer group ${
                        isGroupActive
                          ? 'bg-blue-600/15 text-blue-300 border border-blue-500/30'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-8 h-8 rounded-xl bg-gradient-to-tr ${item.color || 'from-blue-600 to-indigo-600'} text-white flex items-center justify-center shrink-0 icon-3d shadow-md group-hover:scale-110 group-hover:-translate-y-0.5 transition-all duration-300`}
                        >
                          <Icon className="w-4 h-4 drop-shadow-sm" />
                        </div>
                        <span className="truncate group-hover:translate-x-0.5 transition-transform">{item.label}</span>
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 transition-transform duration-200 ${
                          isDropdownOpen ? 'rotate-0' : '-rotate-90'
                        }`}
                      />
                    </button>

                    {isDropdownOpen && (
                      <div className="pl-4 pr-1 pt-1.5 space-y-1">
                        {item.children?.map((sub) => {
                          const SubIcon = sub.icon;
                          return (
                            <NavLink
                              key={sub.to}
                              to={sub.to}
                              end={sub.end}
                              onClick={onClose}
                              className={({ isActive }) =>
                                `flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                                  isActive
                                    ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-xs font-semibold'
                                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                                }`
                              }
                            >
                              {SubIcon && <SubIcon className="w-3.5 h-3.5 shrink-0" />}
                              <span className="truncate">{sub.label}</span>
                            </NavLink>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={onClose}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2.5 rounded-2xl text-xs font-semibold transition-all group ${
                      isActive
                        ? 'bg-gradient-to-r from-blue-600/25 via-indigo-600/15 to-transparent text-white border-l-4 border-blue-500 shadow-sm'
                        : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                    }`
                  }
                >
                  <div
                    className={`w-8 h-8 rounded-xl bg-gradient-to-tr ${item.color} text-white flex items-center justify-center shrink-0 icon-3d shadow-md group-hover:scale-110 group-hover:-translate-y-0.5 transition-all duration-300`}
                  >
                    <Icon className="w-4 h-4 drop-shadow-sm" />
                  </div>
                  <span className="truncate group-hover:translate-x-0.5 transition-transform">{item.label}</span>
                </NavLink>
              );
            })}

            {!isSuperAdmin && !isStaff && (
              <>
                {/* INVENTORY MANAGEMENT ACCORDION SECTION */}
                <div className="pt-1.5 pb-1">
                  <button
                    type="button"
                    onClick={() => setInventoryOpen((prev) => !prev)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-2xl text-xs font-semibold transition-all cursor-pointer group ${
                      isInInventory
                        ? 'bg-blue-600/15 text-blue-300 border border-blue-500/30'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-cyan-400 via-teal-500 to-blue-600 text-white flex items-center justify-center shrink-0 icon-3d shadow-md group-hover:scale-110 group-hover:-translate-y-0.5 transition-all duration-300">
                        <Boxes className="w-4 h-4 drop-shadow-sm" />
                      </div>
                      <span className="truncate group-hover:translate-x-0.5 transition-transform">Inventory Management</span>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 transition-transform duration-200 ${
                        inventoryOpen ? 'rotate-0' : '-rotate-90'
                      }`}
                    />
                  </button>

                  {/* Collapsible Submenu */}
                  {inventoryOpen && (
                    <div className="pl-4 pr-1 pt-1.5 space-y-1">
                      {inventorySubItems.map((sub) => {
                        const SubIcon = sub.icon;
                        return (
                          <NavLink
                            key={sub.to}
                            to={sub.to}
                            end
                            onClick={onClose}
                            className={({ isActive }) =>
                              `flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                                isActive
                                  ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-xs'
                                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                              }`
                            }
                          >
                            <SubIcon className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{sub.label}</span>
                          </NavLink>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* SELLING PRODUCT ACCORDION SECTION */}
                <div className="pt-1 pb-1">
                  <button
                    type="button"
                    onClick={() => setSellingOpen((prev) => !prev)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-2xl text-xs font-semibold transition-all cursor-pointer group ${
                      isInSelling
                        ? 'bg-emerald-600/15 text-emerald-300 border border-emerald-500/30'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-emerald-400 via-teal-500 to-green-600 text-white flex items-center justify-center shrink-0 icon-3d shadow-md group-hover:scale-110 group-hover:-translate-y-0.5 transition-all duration-300">
                        <ShoppingBag className="w-4 h-4 drop-shadow-sm" />
                      </div>
                      <span className="truncate group-hover:translate-x-0.5 transition-transform">Retail Products</span>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 transition-transform duration-200 ${
                        sellingOpen ? 'rotate-180 text-emerald-400' : 'text-slate-500'
                      }`}
                    />
                  </button>

                  {sellingOpen && (
                    <div className="mt-1 ml-3 pl-3 border-l border-slate-800 space-y-1">
                      {sellingProductSubItems.map((sub) => {
                        const SubIcon = sub.icon;
                        return (
                          <NavLink
                            key={sub.to}
                            to={sub.to}
                            onClick={onClose}
                            className={({ isActive }) =>
                              `flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                                isActive
                                  ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-600/20'
                                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                              }`
                            }
                          >
                            <SubIcon className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{sub.label}</span>
                          </NavLink>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* DEDICATED REPORTS SECTION BELOW INVENTORY MANAGEMENT */}
                <div className="pt-1 pb-1">
                  <button
                    type="button"
                    onClick={() => setReportsOpen((prev) => !prev)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-2xl text-xs font-semibold transition-all cursor-pointer group ${
                      isInReports
                        ? 'bg-purple-600/15 text-purple-300 border border-purple-500/30'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-purple-500 via-indigo-500 to-blue-600 text-white flex items-center justify-center shrink-0 icon-3d shadow-md group-hover:scale-110 group-hover:-translate-y-0.5 transition-all duration-300">
                        <FileText className="w-4 h-4 drop-shadow-sm" />
                      </div>
                      <span className="truncate group-hover:translate-x-0.5 transition-transform">Reports</span>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 transition-transform duration-200 ${
                        reportsOpen ? 'rotate-0' : '-rotate-90'
                      }`}
                    />
                  </button>

                  {/* Collapsible Submenu */}
                  {reportsOpen && (
                    <div className="pl-4 pr-1 pt-1.5 space-y-1">
                      <NavLink
                        to="/admin/reports/appointments"
                        end
                        onClick={onClose}
                        className={({ isActive }) =>
                          `flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                            isActive
                              ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-xs font-semibold'
                              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                          }`
                        }
                      >
                        <Calendar className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Appointment Reports</span>
                      </NavLink>

                      <NavLink
                        to="/admin/reports/sessions"
                        end
                        onClick={onClose}
                        className={({ isActive }) =>
                          `flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                            isActive
                              ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-xs font-semibold'
                              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                          }`
                        }
                      >
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Service Reports</span>
                      </NavLink>

                      <NavLink
                        to="/admin/reports/packages"
                        onClick={onClose}
                        className={({ isActive }) =>
                          `flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                            isActive
                              ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-xs font-semibold'
                              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                          }`
                        }
                      >
                        <Package className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Package Reports</span>
                      </NavLink>

                      <NavLink
                        to="/admin/reports/categories"
                        onClick={onClose}
                        className={({ isActive }) =>
                          `flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                            isActive
                              ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white shadow-xs font-semibold'
                              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                          }`
                        }
                      >
                        <BarChart3 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Category Reports</span>
                      </NavLink>

                      <NavLink
                        to="/admin/reports/counselling"
                        onClick={onClose}
                        className={({ isActive }) =>
                          `flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                            isActive
                              ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-xs font-semibold'
                              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                          }`
                        }
                      >
                        <Stethoscope className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Counselling Reports</span>
                      </NavLink>

                      <NavLink
                        to="/admin/reports/retail"
                        end
                        onClick={onClose}
                        className={({ isActive }) =>
                          `flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                            isActive
                              ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-xs font-semibold'
                              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                          }`
                        }
                      >
                        <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Retail Reports</span>
                      </NavLink>

                      <NavLink
                        to="/admin/reports/refunds"
                        end
                        onClick={onClose}
                        className={({ isActive }) =>
                          `flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                            isActive
                              ? 'bg-gradient-to-r from-rose-600 to-red-600 text-white shadow-xs font-semibold'
                              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                          }`
                        }
                      >
                        <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Refund Reports</span>
                      </NavLink>

                      <NavLink
                        to="/admin/reports/sales"
                        end
                        onClick={onClose}
                        className={({ isActive }) =>
                          `flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                            isActive
                              ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-xs font-semibold'
                              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                          }`
                        }
                      >
                        <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Sales Report</span>
                      </NavLink>

                      <NavLink
                        to="/admin/reports/tax"
                        end
                        onClick={onClose}
                        className={({ isActive }) =>
                          `flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                            isActive
                              ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-xs font-semibold'
                              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                          }`
                        }
                      >
                        <Percent className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Tax Report</span>
                      </NavLink>

                      <NavLink
                        to="/admin/inventory/reports"
                        end
                        onClick={onClose}
                        className={({ isActive }) =>
                          `flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                            isActive
                              ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-xs font-semibold'
                              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                          }`
                        }
                      >
                        <FileText className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Inventory Reports</span>
                      </NavLink>

                      <NavLink
                        to="/admin/reports/staff-biz-volume"
                        onClick={onClose}
                        className={({ isActive }) =>
                          `flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                            isActive
                              ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-xs font-semibold'
                              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                          }`
                        }
                      >
                        <Wallet className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Staff Reports</span>
                      </NavLink>

                      {/* <NavLink
                        to="/admin/reports/payouts"
                        end
                        onClick={onClose}
                        className={({ isActive }) =>
                          `flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                            isActive
                              ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-xs font-semibold'
                              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                          }`
                        }
                      >
                        <Wallet className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Payouts Reports</span>
                      </NavLink> */}
                    </div>
                  )}
                </div>


              </>
            )}
          </div>
        </div>

        {/* Bottom Section: Sign Out */}
        <div className="p-4 border-t border-slate-800/80 bg-slate-950/40 shrink-0">
          {/* Assigned Clinic Badge & User Card hidden per Admin/Staff UI requirement */}
          {/* {user?.clinic && ( ... )} */}

          <button
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-300 hover:text-rose-400 bg-slate-800/80 hover:bg-slate-800 rounded-xl transition-all cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out Session</span>
          </button>
        </div>
      </aside>
    </>
  );
}
