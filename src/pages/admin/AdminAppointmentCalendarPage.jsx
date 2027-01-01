import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Calendar as CalendarIcon,
  Clock,
  User,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Search,
  Plus,
  Loader2,
  RotateCw,
  Eye,
  Ban,
  X,
  RefreshCw,
  ArrowLeft,
  Maximize2,
  Columns3,
} from 'lucide-react';
import adminMasterAppointmentService from '../../services/adminMasterAppointmentService';
import CalendarAppointmentDrawer from '../../components/admin/CalendarAppointmentDrawer';
import SessionRescheduleModal from '../../components/admin/SessionRescheduleModal';
import ConfirmDialog from '../../components/ConfirmDialog';
import { useToast } from '../../context/ToastContext';
import { useAdminAuth } from '../../features/auth/AdminAuthContext';
import { getImageUrl } from '../../utils/imageUrl';

const BASE_LANE_HEIGHT = 76; // px per vertical lane in a staff row
const TOP_PADDING = 8;

const formatLocalDate = (d) => {
  if (!d) return '';
  const dateObj = d instanceof Date ? d : new Date(d);
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const parseTimeToMinutes = (timeStr) => {
  if (!timeStr) return 10 * 60;
  const m = String(timeStr).trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return 10 * 60;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
};

const formatHourHeader = (hour24) => {
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const h12 = hour24 % 12 || 12;
  return `${h12} ${period}`;
};

const formatSlotSubLabel = (hour24, minute) => {
  const h12 = hour24 % 12 || 12;
  return `${h12}:${String(minute).padStart(2, '0')}`;
};

const formatMinutes12h = (totalMins) => {
  const h24 = Math.floor(totalMins / 60) % 24;
  const m = totalMins % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 || 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
};

const formatMinutes24h = (totalMins) => {
  const h24 = Math.floor(totalMins / 60) % 24;
  const m = totalMins % 60;
  return `${String(h24).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

const formatTime12h = (timeStr) => {
  if (!timeStr) return '';
  return formatMinutes12h(parseTimeToMinutes(timeStr));
};

const getSessionCardTheme = (ses) => {
  const s = String(ses.status || '').toLowerCase();
  const master = ses.master_appointment;
  const isPaid =
    master &&
    Number(master.appointment_fees || 0) > 0 &&
    Number(master.balance_remaining ?? (Number(master.appointment_fees) - Number(master.total_paid || 0))) <= 0.01;

  if (s === 'cancelled') {
    return {
      card: 'bg-rose-50 border-rose-200 border-l-rose-500 hover:bg-rose-100/80 text-rose-950',
      dot: 'bg-rose-500',
      pill: 'bg-rose-100 text-rose-700 border border-rose-200',
      pillText: 'CANCELLED',
    };
  }
  if (s === 'completed') {
    return {
      card: 'bg-emerald-50 border-emerald-200 border-l-emerald-600 hover:bg-emerald-100/80 text-emerald-950',
      dot: 'bg-emerald-600',
      pill: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
      pillText: isPaid ? 'PAID' : 'COMPLETED',
    };
  }
  if (isPaid) {
    return {
      card: 'bg-teal-50/90 border-teal-200 border-l-teal-600 hover:bg-teal-100/80 text-slate-900',
      dot: 'bg-teal-600',
      pill: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
      pillText: 'PAID',
    };
  }
  if (s === 'in_progress') {
    return {
      card: 'bg-purple-50 border-purple-200 border-l-purple-600 hover:bg-purple-100/80 text-purple-950',
      dot: 'bg-purple-600',
      pill: 'bg-purple-100 text-purple-800 border border-purple-200',
      pillText: 'IN PROGRESS',
    };
  }
  const isCounselling =
    master?.booking_type === 'counselling' ||
    String(master?.appointment_number || '').startsWith('CNS-');
  if (isCounselling) {
    return {
      card: 'bg-cyan-50/95 border-cyan-200 border-l-cyan-600 hover:bg-cyan-100/80 text-slate-900',
      dot: 'bg-cyan-600',
      pill: 'bg-white text-cyan-800 border border-cyan-200',
      pillText: 'COUNSELLING',
    };
  }
  return {
    card: 'bg-indigo-50/90 border-indigo-200 border-l-indigo-600 hover:bg-indigo-100/80 text-slate-900',
    dot: 'bg-indigo-600',
    pill: 'bg-white text-indigo-700 border border-indigo-200',
    pillText: 'NEW',
  };
};

// Assign non-overlapping vertical sub-lanes for concurrent sessions on the same staff row
const layoutRowSessions = (rowSessions) => {
  const sorted = [...rowSessions].sort(
    (a, b) => parseTimeToMinutes(a.session_time) - parseTimeToMinutes(b.session_time)
  );
  const laneEnds = [];
  const placed = sorted.map((ses) => {
    const start = parseTimeToMinutes(ses.session_time);
    const dur = Math.max(15, Number(ses.duration_minutes || 60));
    const end = start + dur;
    let lane = laneEnds.findIndex((laneEnd) => laneEnd <= start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(end);
    } else {
      laneEnds[lane] = end;
    }
    return { ...ses, _startMins: start, _durMins: dur, _lane: lane };
  });
  return { placed, laneCount: Math.max(1, laneEnds.length) };
};

export default function AdminAppointmentCalendarPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const { user, hasPermission, hasAnyPermission } = useAdminAuth();
  const timelineScrollRef = useRef(null);
  const drawerContainerRef = useRef(null);

  const isStaff =
    user?.role?.toLowerCase() === 'staff' ||
    user?.user_type?.toLowerCase() === 'staff' ||
    Boolean(user?.is_staff) ||
    user?.role === 'Staff Practitioner' ||
    Boolean(user?.staff_code);

  const canCalendarViewClinic = !isStaff || hasAnyPermission(['packages.calendar.view', 'packages.calendar.book']);
  const canCalendarBook = !isStaff || hasPermission('packages.calendar.book');
  const canOpenMasterPackage = !isStaff || hasPermission('packages.directory.view');
  const canRescheduleSession = !isStaff || hasAnyPermission(['packages.directory.edit', 'packages.calendar.book']);
  const isIsolatedStaffView = isStaff && !canCalendarViewClinic;

  const initialDate = useMemo(() => {
    const paramDate = searchParams.get('date');
    if (paramDate && /^\d{4}-\d{2}-\d{2}$/.test(paramDate)) {
      const [y, m, d] = paramDate.split('-').map(Number);
      return new Date(y, m - 1, d);
    }
    return new Date();
  }, [searchParams]);

  const [viewMode, setViewMode] = useState('day'); // 'day' | 'week' | 'month'
  const [slotDensity, setSlotDensity] = useState('fit'); // 'fit' (60px) | 'wide' (88px)
  const [currentDate, setCurrentDate] = useState(initialDate);
  const [sessions, setSessions] = useState([]);
  const [timeBlocks, setTimeBlocks] = useState([]);
  const [loading, setLoading] = useState(true);

  const SLOT_WIDTH = slotDensity === 'wide' ? 88 : 58;

  // Filters & options
  const [staffList, setStaffList] = useState([]);
  const [servicesTree, setServicesTree] = useState([]);
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Selected session for Bottom Appointment Info Drawer (Image 1)
  const [selectedSession, setSelectedSession] = useState(null);
  const [rescheduleSession, setRescheduleSession] = useState(null);

  // Empty Slot Floating Context Menu (Image 3)
  const [slotMenu, setSlotMenu] = useState(null);
  const [savingBlock, setSavingBlock] = useState(false);
  const [blockToDelete, setBlockToDelete] = useState(null);

  const handleOpenSessionDetails = (ses) => {
    if (!ses) return;
    if (ses.id) {
      navigate(`/admin/appointment-details/${ses.id}`, {
        state: { from: '/admin/appointments/calendar' },
      });
      return;
    }
    if (ses.master_appointment_id && canOpenMasterPackage) {
      navigate(`/admin/appointments/${ses.master_appointment_id}`);
    }
  };

  // Live Clock ticker for current time red line on Today's calendar
  const [nowMinutes, setNowMinutes] = useState(() => {
    const n = new Date();
    return n.getHours() * 60 + n.getMinutes();
  });

  useEffect(() => {
    const timer = setInterval(() => {
      const n = new Date();
      setNowMinutes(n.getHours() * 60 + n.getMinutes());
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  // Sync URL ?date= param if navigated externally
  useEffect(() => {
    const paramDate = searchParams.get('date');
    if (paramDate && /^\d{4}-\d{2}-\d{2}$/.test(paramDate)) {
      const [y, m, d] = paramDate.split('-').map(Number);
      setCurrentDate(new Date(y, m - 1, d));
    }
  }, [searchParams]);

  // Load options (staff, services tree)
  useEffect(() => {
    if (canCalendarViewClinic || canCalendarBook) {
      adminMasterAppointmentService.getOptions()
        .then((res) => {
          if (res.success && res.data) {
            setStaffList(res.data.staff || []);
            setServicesTree(res.data.services_tree || []);
          }
        })
        .catch((err) => console.error(err));
    }
  }, [canCalendarViewClinic, canCalendarBook]);

  // Compute start & end date range
  const dateRange = useMemo(() => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();

    if (viewMode === 'month') {
      return {
        start: formatLocalDate(new Date(year, month, 1)),
        end: formatLocalDate(new Date(year, month + 1, 0)),
      };
    }
    if (viewMode === 'week') {
      const curr = new Date(currentDate);
      const first = curr.getDate() - curr.getDay();
      return {
        start: formatLocalDate(new Date(curr.getFullYear(), curr.getMonth(), first)),
        end: formatLocalDate(new Date(curr.getFullYear(), curr.getMonth(), first + 6)),
      };
    }
    const dayStr = formatLocalDate(currentDate);
    return { start: dayStr, end: dayStr };
  }, [currentDate, viewMode]);

  // Fetch calendar sessions + staff + time blocks
  const fetchCalendarSessions = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        start_date: dateRange.start,
        end_date: dateRange.end,
      };
      if (isIsolatedStaffView && user?.id) {
        params.staff_id = user.id;
      } else if (selectedStaffId) {
        params.staff_id = selectedStaffId;
      }
      if (selectedStatus && selectedStatus !== 'all') params.status = selectedStatus;

      const res = await adminMasterAppointmentService.getCalendarSessions(params);
      if (res.success) {
        let list = res.data || [];
        if (isIsolatedStaffView && user) {
          list = list.filter(
            (s) =>
              (user.id && String(s.staff_id) === String(user.id)) ||
              (s.executed_by_staff_id && user.id && String(s.executed_by_staff_id) === String(user.id)) ||
              (s.staff && user.id && String(s.staff.id) === String(user.id)) ||
              (user.staff_code && s.staff?.staff_code === user.staff_code)
          );
        }
        setSessions(list);
        setTimeBlocks(res.time_blocks || []);
        if (Array.isArray(res.staff) && res.staff.length > 0 && staffList.length === 0) {
          setStaffList(res.staff);
        }

        setSelectedSession((prev) => {
          if (!prev) return null;
          return list.find((item) => String(item.id) === String(prev.id)) || null;
        });

        const targetSid = searchParams.get('session_id');
        if (targetSid) {
          const found = list.find((item) => String(item.id) === String(targetSid));
          if (found) setSelectedSession(found);
        }
      }
    } catch (err) {
      console.error(err);
      toast.error('Failed to load calendar sessions.');
    } finally {
      setLoading(false);
    }
  }, [dateRange, selectedStaffId, selectedStatus, isIsolatedStaffView, user, toast, staffList.length, searchParams]);

  useEffect(() => {
    fetchCalendarSessions();
  }, [fetchCalendarSessions]);

  // Close empty-slot context menu on Escape
  useEffect(() => {
    if (!slotMenu) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') setSlotMenu(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [slotMenu]);

  // Keep calendar grid and drawer both visible when drawer opens
  useEffect(() => {
    if (selectedSession && drawerContainerRef.current) {
      drawerContainerRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [selectedSession?.id]);

  // Filter sessions client-side for Guest/Service search and Category dropdown
  const filteredSessions = useMemo(() => {
    return sessions.filter((ses) => {
      if (selectedCategoryId) {
        const parentCatId = ses.service?.category?.parent_id || ses.service?.category?.id;
        if (String(parentCatId) !== String(selectedCategoryId)) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const guest = ses.master_appointment?.customer?.name?.toLowerCase() || '';
        const mobile = ses.master_appointment?.customer?.mobile?.toLowerCase() || '';
        const svc = (ses.service?.name || ses.treatment_details || '').toLowerCase();
        const staffName = (ses.executed_by?.name || ses.staff?.name || '').toLowerCase();
        const aptNo = (ses.master_appointment?.appointment_number || '').toLowerCase();
        if (!guest.includes(q) && !mobile.includes(q) && !svc.includes(q) && !staffName.includes(q) && !aptNo.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [sessions, selectedCategoryId, searchQuery]);

  // Date navigation
  const updateDate = (newDate) => {
    setCurrentDate(newDate);
    setSlotMenu(null);
    if (searchParams.has('session_id') || searchParams.has('date')) {
      setSearchParams({ date: formatLocalDate(newDate) }, { replace: true });
    }
  };

  const handlePrev = () => {
    const copy = new Date(currentDate);
    if (viewMode === 'month') copy.setMonth(copy.getMonth() - 1);
    else if (viewMode === 'week') copy.setDate(copy.getDate() - 7);
    else copy.setDate(copy.getDate() - 1);
    updateDate(copy);
  };

  const handleNext = () => {
    const copy = new Date(currentDate);
    if (viewMode === 'month') copy.setMonth(copy.getMonth() + 1);
    else if (viewMode === 'week') copy.setDate(copy.getDate() + 7);
    else copy.setDate(copy.getDate() + 1);
    updateDate(copy);
  };

  const handleToday = () => updateDate(new Date());

  const handleDatePickerChange = (val) => {
    if (!val) return;
    const [y, m, d] = val.split('-').map(Number);
    updateDate(new Date(y, m - 1, d));
  };

  const currentDayStr = formatLocalDate(currentDate);
  const todayStr = formatLocalDate(new Date());
  const isViewingToday = currentDayStr === todayStr;

  // Compute Day Timeline Grid Hours (default 09:00 AM to 08:00 PM, expanding dynamically if needed)
  const { startHour, endHour, hoursArray, halfHourSlots } = useMemo(() => {
    let minH = 9;
    let maxH = 20; // 9 AM through 7:30 PM
    filteredSessions.forEach((ses) => {
      const m = parseTimeToMinutes(ses.session_time);
      const endM = m + Number(ses.duration_minutes || 60);
      minH = Math.min(minH, Math.floor(m / 60));
      maxH = Math.max(maxH, Math.ceil(endM / 60));
    });
    timeBlocks.forEach((blk) => {
      const m = parseTimeToMinutes(blk.start_time);
      const endM = m + Number(blk.duration_minutes || 30);
      minH = Math.min(minH, Math.floor(m / 60));
      maxH = Math.max(maxH, Math.ceil(endM / 60));
    });
    minH = Math.max(0, minH);
    maxH = Math.min(24, Math.max(minH + 1, maxH));

    const hrs = [];
    const slots = [];
    for (let h = minH; h < maxH; h++) {
      hrs.push(h);
      slots.push({
        hour: h,
        minute: 0,
        totalMins: h * 60,
        shortLabel: formatSlotSubLabel(h, 0),
        label: formatMinutes12h(h * 60),
        time24: formatMinutes24h(h * 60),
      });
      slots.push({
        hour: h,
        minute: 30,
        totalMins: h * 60 + 30,
        shortLabel: formatSlotSubLabel(h, 30),
        label: formatMinutes12h(h * 60 + 30),
        time24: formatMinutes24h(h * 60 + 30),
      });
    }
    return { startHour: minH, endHour: maxH, hoursArray: hrs, halfHourSlots: slots };
  }, [filteredSessions, timeBlocks]);

  const gridStartMins = startHour * 60;
  const gridTotalMins = (endHour - startHour) * 60;
  const timelineWidthPx = halfHourSlots.length * SLOT_WIDTH;

  // Build visible staff rows
  const visibleStaffRows = useMemo(() => {
    let list = [...staffList];
    if (isIsolatedStaffView && user?.id && list.length === 0) {
      list = [{
        id: user.id,
        name: user.name || 'My Schedule',
        designation: user.designation || user.department || 'Staff Practitioner',
      }];
    }
    if (selectedStaffId) {
      list = list.filter((st) => String(st.id) === String(selectedStaffId));
    }

    const knownIds = new Set(list.map((s) => String(s.id)));
    const hasUnassigned = filteredSessions.some((ses) => {
      const activeId = ses.executed_by_staff_id || ses.staff_id;
      return !activeId || (!selectedStaffId && !knownIds.has(String(activeId)));
    });
    if (hasUnassigned && !selectedStaffId) {
      list.push({ id: 'unassigned', name: 'Unassigned', designation: 'Pending Staff' });
    }
    return list;
  }, [staffList, selectedStaffId, filteredSessions, isIsolatedStaffView, user]);

  // Group day sessions & time blocks per staff row
  const rowDataMap = useMemo(() => {
    const map = {};
    visibleStaffRows.forEach((st) => {
      map[String(st.id)] = { sessions: [], blocks: [] };
    });

    filteredSessions
      .filter((ses) => String(ses.session_date || '').slice(0, 10) === currentDayStr)
      .forEach((ses) => {
        const activeId = String(ses.executed_by_staff_id || ses.staff_id || 'unassigned');
        if (map[activeId]) {
          map[activeId].sessions.push(ses);
        } else if (map.unassigned) {
          map.unassigned.sessions.push(ses);
        }
      });

    timeBlocks
      .filter((blk) => String(blk.block_date || '').slice(0, 10) === currentDayStr)
      .forEach((blk) => {
        const sid = String(blk.staff_id);
        if (map[sid]) map[sid].blocks.push(blk);
      });

    return map;
  }, [visibleStaffRows, filteredSessions, timeBlocks, currentDayStr]);

  // Day Footer Summary Stats
  const dayStats = useMemo(() => {
    const daySessions = filteredSessions.filter((s) => String(s.session_date || '').slice(0, 10) === currentDayStr);
    const uniqueGuests = new Set(daySessions.map((s) => s.master_appointment?.customer_id).filter(Boolean));
    const uniqueMasters = new Set(daySessions.map((s) => s.master_appointment_id).filter(Boolean));
    const openCount = daySessions.filter((s) => ['pending', 'in_progress'].includes(s.status)).length;
    const totalValue = daySessions.reduce(
      (sum, s) => sum + Number(s.consultation_fee ?? s.service?.price ?? s.payment_amount ?? 0),
      0
    );
    const totalBookedMins = daySessions.reduce((sum, s) => sum + Number(s.duration_minutes || 60), 0);
    const totalCapacityMins = Math.max(1, visibleStaffRows.length * gridTotalMins);
    const bookedPct = Math.min(100, (totalBookedMins / totalCapacityMins) * 100);
    return {
      totalGuests: uniqueGuests.size,
      totalAppointments: uniqueMasters.size || daySessions.length,
      openAppointments: openCount,
      servicesValue: totalValue,
      bookedPct,
    };
  }, [filteredSessions, currentDayStr, visibleStaffRows.length, gridTotalMins]);

  // Group sessions by date for Week/Month views
  const sessionsByDate = useMemo(() => {
    const map = {};
    filteredSessions.forEach((s) => {
      const d = s.session_date ? String(s.session_date).slice(0, 10) : '';
      if (!map[d]) map[d] = [];
      map[d].push(s);
    });
    return map;
  }, [filteredSessions]);

  // Generate Month Grid Days
  const monthGridDays = useMemo(() => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const firstDayIndex = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const days = [];
    const prevMonthDays = new Date(year, month, 0).getDate();
    for (let i = firstDayIndex - 1; i >= 0; i--) {
      const d = new Date(year, month - 1, prevMonthDays - i);
      days.push({ date: d, dateStr: formatLocalDate(d), isCurrentMonth: false });
    }
    for (let i = 1; i <= daysInMonth; i++) {
      const d = new Date(year, month, i);
      days.push({ date: d, dateStr: formatLocalDate(d), isCurrentMonth: true });
    }
    const remaining = 35 - days.length > 0 ? 35 - days.length : 42 - days.length;
    for (let i = 1; i <= remaining; i++) {
      const d = new Date(year, month + 1, i);
      days.push({ date: d, dateStr: formatLocalDate(d), isCurrentMonth: false });
    }
    return days;
  }, [currentDate]);

  // Empty 30-min Slot Click Handler (opens Image 3 floating popover)
  const handleEmptySlotClick = (e, staff, slot) => {
    if (!canCalendarBook) return;
    e.stopPropagation();
    const menuWidth = 236;
    const menuHeight = 195;
    const x = Math.min(window.innerWidth - menuWidth - 16, Math.max(12, e.clientX));
    const y = Math.min(window.innerHeight - menuHeight - 16, Math.max(12, e.clientY));
    setSlotMenu({
      staff,
      time24: slot.time24,
      timeLabel: slot.label,
      dateStr: currentDayStr,
      x,
      y,
      showBlockForm: false,
      blockDuration: 30,
      blockReason: 'Blocked Out',
    });
  };

  const handleCreateBlockSubmit = async () => {
    if (!slotMenu || !slotMenu.staff?.id || slotMenu.staff.id === 'unassigned') return;
    setSavingBlock(true);
    try {
      await adminMasterAppointmentService.createTimeBlock({
        staff_id: slotMenu.staff.id,
        block_date: slotMenu.dateStr,
        start_time: slotMenu.time24,
        duration_minutes: Number(slotMenu.blockDuration || 30),
        reason: slotMenu.blockReason || 'Blocked Out',
      });
      toast.success('Time slot blocked out.');
      setSlotMenu(null);
      await fetchCalendarSessions();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to block time slot.');
    } finally {
      setSavingBlock(false);
    }
  };

  const handleConfirmDeleteBlock = async () => {
    if (!blockToDelete) return;
    try {
      await adminMasterAppointmentService.deleteTimeBlock(blockToDelete.id);
      toast.success('Time block removed.');
      setBlockToDelete(null);
      await fetchCalendarSessions();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to remove time block.');
    }
  };

  // Current time indicator offset inside timeline
  const nowOffsetPx = useMemo(() => {
    if (!isViewingToday) return null;
    if (nowMinutes < gridStartMins || nowMinutes > endHour * 60) return null;
    return ((nowMinutes - gridStartMins) / 30) * SLOT_WIDTH;
  }, [isViewingToday, nowMinutes, gridStartMins, endHour, SLOT_WIDTH]);

  return (
    <div className="flex flex-col min-h-[calc(100vh-100px)] space-y-3.5 pb-2" onClick={() => slotMenu && setSlotMenu(null)}>
      {/* SINGLE CLEAN HEADER TOOLBAR */}
      <div className="bg-white rounded-2xl px-4 py-3 shadow-xs border border-slate-200/80 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        {/* Left Group: Back + Date Nav + Today + Search */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate(isStaff && !hasPermission('packages.directory.view') ? '/admin/my-appointments' : '/admin/appointments')}
            title={isStaff && !hasPermission('packages.directory.view') ? 'Back to My Appointments' : 'Back to Appointments Directory'}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl border border-slate-200 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Back</span>
          </button>

          <div className="flex items-center bg-slate-50 border border-slate-200 rounded-xl p-0.5">
            <button
              type="button"
              onClick={handlePrev}
              title="Previous"
              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <label className="relative inline-flex items-center gap-1.5 px-2.5 py-1 cursor-pointer hover:bg-white rounded-lg transition-colors">
              <CalendarIcon className="w-3.5 h-3.5 text-blue-600" />
              <span className="text-xs font-bold text-slate-900 whitespace-nowrap">
                {viewMode === 'day'
                  ? currentDate.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
                  : currentDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
              </span>
              <input
                type="date"
                value={currentDayStr}
                onChange={(e) => handleDatePickerChange(e.target.value)}
                className="sr-only"
              />
            </label>
            <button
              type="button"
              onClick={handleNext}
              title="Next"
              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleToday}
            className={`px-3 py-1.5 text-xs font-bold rounded-xl border transition-colors cursor-pointer ${
              isViewingToday
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
            }`}
          >
            Today
          </button>

          {/* Compact Search */}
          <div className="relative w-52 sm:w-60">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search patient, mobile, service..."
              className="w-full pl-8 pr-7 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Right Group: Filters + Book + View Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          {!isIsolatedStaffView && (
            <select
              value={selectedStaffId}
              onChange={(e) => setSelectedStaffId(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500"
            >
              <option value="">All Consultants</option>
              {staffList.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name}
                </option>
              ))}
            </select>
          )}

          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500"
          >
            <option value="">All Statuses</option>
            <option value="pending">Pending / New</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>

          {!isIsolatedStaffView && servicesTree.length > 0 && (
            <select
              value={selectedCategoryId}
              onChange={(e) => setSelectedCategoryId(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500"
            >
              <option value="">All Categories</option>
              {servicesTree.map((cat) => (
                <option key={cat.id} value={cat.id}>{cat.name}</option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={fetchCalendarSessions}
            title="Refresh Calendar"
            className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 border border-slate-200 rounded-xl transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <div className="flex items-center bg-slate-100 rounded-xl p-0.5 border border-slate-200/70">
            {[
              { id: 'day', label: 'Day' },
              { id: 'week', label: 'Week' },
              { id: 'month', label: 'Month' },
            ].map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setViewMode(mode.id)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  viewMode === mode.id ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          {canCalendarBook && (
            <button
              type="button"
              onClick={() => navigate(`/admin/package/create?date=${currentDayStr}`)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Book</span>
            </button>
          )}
        </div>
      </div>

      {/* MAIN CALENDAR CARD */}
      <div className="flex-1 flex flex-col bg-white rounded-2xl shadow-sm border border-slate-200/90 overflow-hidden">
        {/* LEGEND + SLOT WIDTH STRIP (Day View) */}
        {viewMode === 'day' && (
          <div className="px-4 py-2 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-3 text-slate-600 font-medium">
              <span className="font-bold text-slate-700 uppercase tracking-wider text-[10px]">Legend:</span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500" /> Pending / New
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-cyan-500" /> Counselling
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-purple-600" /> In Progress
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600" /> Completed / Paid
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" /> Cancelled
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-slate-400" /> Blocked
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Grid Width:</span>
              <div className="inline-flex bg-white border border-slate-200 rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => setSlotDensity('fit')}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                    slotDensity === 'fit' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Maximize2 className="w-3 h-3" /> Fit Day
                </button>
                <button
                  type="button"
                  onClick={() => setSlotDensity('wide')}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                    slotDensity === 'wide' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Columns3 className="w-3 h-3" /> Wide
                </button>
              </div>
            </div>
          </div>
        )}

        {loading && sessions.length === 0 ? (
          <div className="py-24 flex flex-col items-center justify-center text-slate-400 space-y-2">
            <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
            <p className="text-sm font-medium">Loading staff schedule timeline...</p>
          </div>
        ) : viewMode === 'day' ? (
          /* DAY STAFF-ROW × HALF-HOUR MATRIX VIEW */
          <div className="flex flex-col">
            <div
              ref={timelineScrollRef}
              className="overflow-x-auto overflow-y-auto relative bg-white"
              style={{ maxHeight: selectedSession ? '270px' : '620px', minHeight: '220px' }}
            >
              <div style={{ minWidth: `${208 + timelineWidthPx}px` }}>
                {/* 2-TIER STICKY TIME HEADER */}
                <div className="sticky top-0 z-30 flex bg-slate-50 border-b border-slate-200">
                  {/* Top-left Consultants label */}
                  <div className="sticky left-0 z-40 w-48 sm:w-52 shrink-0 bg-slate-100/90 border-r-2 border-slate-200 px-3.5 py-2 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">Consultants / Staff</span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white text-slate-600 border border-slate-200">
                      {visibleStaffRows.length}
                    </span>
                  </div>

                  {/* Hour + 30-min sub-columns */}
                  <div className="relative flex flex-col bg-slate-50" style={{ width: `${timelineWidthPx}px` }}>
                    {/* Current-time red pill badge */}
                    {nowOffsetPx !== null && (
                      <div
                        className="absolute bottom-0.5 z-30 -translate-x-1/2 px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold shadow-xs pointer-events-none"
                        style={{ left: `${nowOffsetPx}px` }}
                      >
                        {String(Math.floor(nowMinutes / 60) % 12 || 12).padStart(2, '0')}:{String(nowMinutes % 60).padStart(2, '0')}
                      </div>
                    )}

                    {/* Top Hour Tier */}
                    <div className="flex border-b border-slate-200">
                      {hoursArray.map((h) => (
                        <div
                          key={h}
                          style={{ width: `${SLOT_WIDTH * 2}px` }}
                          className="shrink-0 px-2 py-1.5 text-xs font-bold text-slate-800 border-r border-slate-300/80"
                        >
                          {formatHourHeader(h)}
                        </div>
                      ))}
                    </div>

                    {/* Half-Hour Sub-Tier */}
                    <div className="flex bg-white">
                      {halfHourSlots.map((sl) => (
                        <div
                          key={sl.totalMins}
                          style={{ width: `${SLOT_WIDTH}px` }}
                          className={`shrink-0 px-1.5 py-1 text-[10px] font-semibold ${
                            sl.minute === 30
                              ? 'text-slate-400 border-r border-slate-300/80'
                              : 'text-slate-600 border-r border-dashed border-slate-200'
                          }`}
                        >
                          {sl.shortLabel}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* STAFF ROWS */}
                {visibleStaffRows.length === 0 ? (
                  <div className="py-16 text-center text-slate-400 text-sm">
                    No active staff members found for this clinic.
                  </div>
                ) : (
                  visibleStaffRows.map((st, rowIdx) => {
                    const rowBucket = rowDataMap[String(st.id)] || { sessions: [], blocks: [] };
                    const { placed, laneCount } = layoutRowSessions(rowBucket.sessions);
                    const rowHeightPx = laneCount * BASE_LANE_HEIGHT + TOP_PADDING * 2;
                    const bookedMinutes = rowBucket.sessions.reduce(
                      (sum, s) => sum + Number(s.duration_minutes || 60),
                      0
                    );
                    const utilizationPct = ((bookedMinutes / Math.max(1, gridTotalMins)) * 100).toFixed(1);
                    const accentColors = ['border-l-indigo-500', 'border-l-teal-500', 'border-l-fuchsia-500', 'border-l-amber-500'];

                    return (
                      <div
                        key={st.id}
                        className="flex border-b border-slate-200 bg-white"
                      >
                        {/* Sticky Left Consultant Name Card */}
                        <div
                          style={{ minHeight: `${rowHeightPx}px` }}
                          className={`sticky left-0 z-20 w-48 sm:w-52 shrink-0 bg-white border-r-2 border-slate-200 border-l-[3px] ${
                            accentColors[rowIdx % accentColors.length]
                          } px-3 py-3 flex items-center gap-2.5`}
                        >
                          {st.image_url || st.profile_photo ? (
                            <img
                              src={getImageUrl(st.image_url || st.profile_photo)}
                              alt={st.name}
                              className="w-8 h-8 rounded-xl object-cover border border-slate-200 shrink-0"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                              }}
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center shrink-0 border border-slate-200">
                              {st.name ? st.name.charAt(0).toUpperCase() : 'S'}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold text-slate-900 truncate">{st.name}</span>
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  rowBucket.sessions.length > 0 ? 'bg-amber-500' : 'bg-emerald-500'
                                }`}
                                title={rowBucket.sessions.length > 0 ? `${rowBucket.sessions.length} session(s)` : 'Available'}
                              />
                            </div>
                            <div className="text-[11px] text-slate-500 truncate mt-0.5">
                              {st.designation || st.department || 'Staff'}
                            </div>
                            <div className="flex items-center gap-1.5 mt-1">
                              <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-slate-100 text-slate-600">
                                {rowBucket.sessions.length} booked • {utilizationPct}%
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Horizontal Half-Hour Slot Track */}
                        <div
                          className="relative flex bg-white"
                          style={{ width: `${timelineWidthPx}px`, minHeight: `${rowHeightPx}px` }}
                        >
                          {/* 30-Minute Clickable Grid Cells (Criss-cross grid lines always crisp & clear!) */}
                          {halfHourSlots.map((sl) => {
                            const isPastSlot = isViewingToday && sl.totalMins + 30 <= nowMinutes;
                            return (
                              <div
                                key={sl.totalMins}
                                onClick={(e) => handleEmptySlotClick(e, st, sl)}
                                style={{ width: `${SLOT_WIDTH}px` }}
                                title={canCalendarBook ? `${st.name} • ${sl.label} (Click to Book / Add Service / Block)` : sl.label}
                                className={`group/cell shrink-0 h-full relative z-[1] transition-colors flex items-center justify-center ${
                                  sl.minute === 30
                                    ? 'border-r border-slate-300/75'
                                    : 'border-r border-dashed border-slate-200'
                                } ${
                                  isPastSlot ? 'bg-slate-50/75' : 'bg-white'
                                } ${
                                  canCalendarBook ? 'hover:bg-blue-50/90 cursor-pointer' : ''
                                }`}
                              >
                                {canCalendarBook && (
                                  <span className="opacity-0 group-hover/cell:opacity-100 transition-opacity pointer-events-none px-1.5 py-0.5 rounded bg-blue-600 text-white text-[9px] font-bold shadow-xs whitespace-nowrap">
                                    + {sl.shortLabel}
                                  </span>
                                )}
                              </div>
                            );
                          })}

                          {/* Live Red Vertical Line (if Today) */}
                          {nowOffsetPx !== null && (
                            <div
                              className="absolute top-0 bottom-0 w-[2px] bg-rose-500 pointer-events-none z-10"
                              style={{ left: `${nowOffsetPx}px` }}
                            />
                          )}

                          {/* Blocked Out Time Blocks */}
                          {rowBucket.blocks.map((blk) => {
                            const startM = parseTimeToMinutes(blk.start_time);
                            const durM = Number(blk.duration_minutes || 30);
                            const leftPx = ((startM - gridStartMins) / 30) * SLOT_WIDTH;
                            const widthPx = Math.max(46, (durM / 30) * SLOT_WIDTH - 4);
                            return (
                              <div
                                key={`blk-${blk.id}`}
                                style={{
                                  left: `${leftPx + 2}px`,
                                  width: `${widthPx}px`,
                                  top: `${TOP_PADDING}px`,
                                  bottom: `${TOP_PADDING}px`,
                                  backgroundImage: 'repeating-linear-gradient(-45deg, #e2e8f0, #e2e8f0 6px, #f1f5f9 6px, #f1f5f9 12px)',
                                }}
                                className="absolute z-10 rounded-xl border border-slate-300 text-slate-700 p-2 flex flex-col justify-between text-[10px] shadow-2xs"
                                title={`Blocked: ${blk.reason || 'Blocked Out'} (${formatTime12h(blk.start_time)}, ${durM} mins)`}
                              >
                                <div className="flex items-center justify-between gap-1 font-bold">
                                  <span className="inline-flex items-center gap-1 truncate">
                                    <Ban className="w-3 h-3 text-slate-600 shrink-0" />
                                    <span className="truncate">{blk.reason || 'Blocked'}</span>
                                  </span>
                                  {canCalendarBook && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setBlockToDelete(blk);
                                      }}
                                      className="p-0.5 text-slate-500 hover:text-rose-600 rounded bg-white/80 cursor-pointer"
                                      title="Unblock slot"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                                <span className="text-[9px] font-semibold text-slate-600">{durM} mins</span>
                              </div>
                            );
                          })}

                          {/* Appointment Session Cards */}
                          {placed.map((ses) => {
                            const leftPx = Math.max(0, ((ses._startMins - gridStartMins) / 30) * SLOT_WIDTH);
                            const widthPx = Math.max(78, (ses._durMins / 30) * SLOT_WIDTH - 4);
                            const topPx = TOP_PADDING + ses._lane * BASE_LANE_HEIGHT;
                            const heightPx = BASE_LANE_HEIGHT - 6;
                            const isSelected = selectedSession && String(selectedSession.id) === String(ses.id);
                            const theme = getSessionCardTheme(ses);
                            const guestName = ses.master_appointment?.customer?.name || 'Guest';
                            const serviceLabel = ses.service?.name || ses.treatment_details || `Session #${ses.session_number}`;

                            return (
                              <div
                                key={ses.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSlotMenu(null);
                                  handleOpenSessionDetails(ses);
                                }}
                                style={{
                                  left: `${leftPx + 2}px`,
                                  width: `${widthPx}px`,
                                  top: `${topPx}px`,
                                  height: `${heightPx}px`,
                                }}
                                title={`${guestName} — ${serviceLabel} (${formatTime12h(ses.session_time)}, ${ses._durMins}m)`}
                                className={`absolute z-10 rounded-xl border border-l-4 px-2 py-1.5 flex flex-col justify-between cursor-pointer transition-all shadow-xs select-none overflow-hidden ${
                                  theme.card
                                } ${isSelected ? 'ring-2 ring-blue-600 shadow-md z-20' : ''}`}
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="text-[11px] font-bold truncate leading-tight">{guestName}</span>
                                    {ses.room && (
                                      <span className="text-[9px] font-semibold opacity-75 shrink-0">{ses.room}</span>
                                    )}
                                  </div>
                                  <div className="text-[10px] opacity-85 truncate leading-tight mt-0.5">
                                    {serviceLabel}
                                  </div>
                                </div>

                                <div className="flex items-center justify-between gap-1 mt-0.5">
                                  <span className={`text-[9px] font-bold uppercase px-1.5 py-0.2 rounded ${theme.pill}`}>
                                    {theme.pillText}
                                  </span>
                                  <ChevronDown className="w-3 h-3 opacity-60 shrink-0" />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* FOOTER STATS BAR */}
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
              <div className="flex flex-wrap items-center gap-4">
                <span>Total Guests: <strong className="text-slate-900">{dayStats.totalGuests}</strong></span>
                <span className="h-3 w-px bg-slate-300" />
                <span>Total Appointments: <strong className="text-slate-900">{dayStats.totalAppointments}</strong></span>
                <span className="h-3 w-px bg-slate-300" />
                <span>Open Appointments: <strong className="text-slate-900">{dayStats.openAppointments}</strong></span>
                <span className="h-3 w-px bg-slate-300" />
                <span>
                  Services Value:{' '}
                  <strong className="text-slate-900">
                    ₹{dayStats.servicesValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </strong>
                </span>
                <span className="h-3 w-px bg-slate-300" />
                <span>
                  Total Booked: <strong className="text-slate-900">{dayStats.bookedPct.toFixed(2)}%</strong>
                </span>
              </div>
              {canCalendarBook && (
                <span className="text-[11px] text-slate-500">
                  Click any empty half-hour slot to <strong>Book / Add Service / Block</strong>, or click an appointment block to manage details &amp; payments.
                </span>
              )}
            </div>
          </div>
        ) : viewMode === 'month' ? (
          /* MONTH VIEW */
          <div>
            <div className="grid grid-cols-7 border-b border-slate-200/80 bg-slate-50 text-center text-[11px] font-bold uppercase tracking-wider text-slate-500 py-2.5">
              <span>Sun</span>
              <span>Mon</span>
              <span>Tue</span>
              <span>Wed</span>
              <span>Thu</span>
              <span>Fri</span>
              <span>Sat</span>
            </div>

            <div className="grid grid-cols-7 auto-rows-fr divide-x divide-y divide-slate-100 border-b border-slate-100">
              {monthGridDays.map((dayObj, i) => {
                const daySessions = sessionsByDate[dayObj.dateStr] || [];
                const isToday = dayObj.dateStr === todayStr;
                return (
                  <div
                    key={i}
                    className={`min-h-[120px] p-2 flex flex-col transition-colors ${
                      dayObj.isCurrentMonth ? 'bg-white' : 'bg-slate-50/50 text-slate-400'
                    } ${isToday ? 'bg-blue-50/20' : ''}`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setCurrentDate(dayObj.date);
                          setViewMode('day');
                        }}
                        className={`text-xs font-bold w-6 h-6 flex items-center justify-center rounded-full cursor-pointer ${
                          isToday ? 'bg-blue-600 text-white' : 'text-slate-800 hover:bg-slate-100'
                        }`}
                      >
                        {dayObj.date.getDate()}
                      </button>
                      {daySessions.length > 0 && (
                        <span className="text-[10px] font-bold text-slate-400">{daySessions.length}</span>
                      )}
                    </div>
                    <div className="flex-1 space-y-1 overflow-y-auto max-h-[100px]">
                      {daySessions.map((ses) => {
                        const theme = getSessionCardTheme(ses);
                        return (
                          <div
                            key={ses.id}
                            onClick={() => handleOpenSessionDetails(ses)}
                            className={`p-1.5 rounded-lg border border-l-4 text-[11px] cursor-pointer ${theme.card}`}
                          >
                            <div className="font-bold truncate">{formatTime12h(ses.session_time)} • {ses.master_appointment?.customer?.name || 'Guest'}</div>
                            <div className="text-[10px] opacity-80 truncate">{ses.service?.name || ses.treatment_details}</div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* WEEK VIEW */
          <div className="p-5 space-y-4">
            {Object.keys(sessionsByDate).length === 0 ? (
              <div className="py-16 text-center text-slate-400">
                <CalendarIcon className="w-12 h-12 mx-auto mb-3 opacity-40" />
                <p className="font-semibold text-slate-700">No Sessions Found</p>
                <p className="text-xs text-slate-500 mt-1">There are no clinical sessions booked in this week.</p>
              </div>
            ) : (
              Object.keys(sessionsByDate).sort().map((dStr) => {
                const sList = sessionsByDate[dStr] || [];
                const [y, m, dayNum] = dStr.split('-').map(Number);
                const dateObj = new Date(y, m - 1, dayNum);
                return (
                  <div key={dStr} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
                    <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-slate-200">
                      <button
                        type="button"
                        onClick={() => {
                          setCurrentDate(dateObj);
                          setViewMode('day');
                        }}
                        className="text-sm font-bold text-slate-800 hover:text-blue-600 cursor-pointer"
                      >
                        {dateObj.toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                      </button>
                      <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800">
                        {sList.length} Sessions
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {sList.map((ses) => {
                        const theme = getSessionCardTheme(ses);
                        return (
                          <div
                            key={ses.id}
                            onClick={() => handleOpenSessionDetails(ses)}
                            className={`p-3 rounded-xl border border-l-4 cursor-pointer space-y-1.5 ${theme.card}`}
                          >
                            <div className="flex items-center justify-between text-xs font-bold">
                              <span>{ses.master_appointment?.customer?.name || 'Guest'}</span>
                              <span className={`text-[10px] px-2 py-0.5 rounded ${theme.pill}`}>{theme.pillText}</span>
                            </div>
                            <div className="text-xs font-semibold truncate">{ses.service?.name || ses.treatment_details}</div>
                            <div className="text-[11px] opacity-80 flex items-center justify-between">
                              <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" /> {formatTime12h(ses.session_time)}</span>
                              <span className="inline-flex items-center gap-1"><User className="w-3 h-3" /> {ses.executed_by?.name || ses.staff?.name || 'Unassigned'}</span>
                            </div>
                            {(canOpenMasterPackage || (canRescheduleSession && ses.status === 'pending')) && (
                              <div className="pt-1.5 flex items-center justify-between text-[11px] border-t border-black/5">
                                {canOpenMasterPackage && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      navigate(`/admin/appointments/${ses.master_appointment_id}`);
                                    }}
                                    className="text-blue-600 font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Eye className="w-3 h-3" /> Open Master
                                  </button>
                                )}
                                {canRescheduleSession && ses.status === 'pending' && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setRescheduleSession(ses);
                                    }}
                                    className="text-indigo-600 font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <RotateCw className="w-3 h-3" /> Reschedule
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* BOTTOM SPLIT DRAWER: GUEST | APPOINTMENT INFO (Image 1) */}
      {selectedSession && (
        <div ref={drawerContainerRef}>
          <CalendarAppointmentDrawer
            session={selectedSession}
            staffList={staffList}
            servicesTree={servicesTree}
            isStaff={!canCalendarBook}
            onClose={() => setSelectedSession(null)}
            onRefresh={fetchCalendarSessions}
            onSelectSession={(row) => setSelectedSession(row)}
          />
        </div>
      )}

      {/* EMPTY SLOT FLOATING CONTEXT MENU (Image 3) */}
      {slotMenu && canCalendarBook && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ left: `${slotMenu.x}px`, top: `${slotMenu.y}px` }}
          className="fixed z-50 w-60 bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden text-xs animate-in fade-in zoom-in-95 duration-100"
        >
          <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-[11px] font-semibold text-slate-600">
            <span className="truncate">{slotMenu.staff.name} • {slotMenu.timeLabel}</span>
            <button type="button" onClick={() => setSlotMenu(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {!slotMenu.showBlockForm ? (
            <div className="py-1">
              <button
                type="button"
                onClick={() => {
                  const params = new URLSearchParams({
                    date: slotMenu.dateStr,
                    time: slotMenu.time24,
                    ...(slotMenu.staff.id !== 'unassigned' ? { staff_id: String(slotMenu.staff.id) } : {}),
                  });
                  navigate(`/admin/package/create?${params.toString()}`);
                }}
                className="w-full text-left px-4 py-2.5 hover:bg-blue-50 text-slate-800 font-medium transition-colors cursor-pointer"
              >
                New Appointment
              </button>

              <button
                type="button"
                onClick={() => {
                  const params = new URLSearchParams({
                    date: slotMenu.dateStr,
                    time: slotMenu.time24,
                    from: 'calendar',
                    ...(slotMenu.staff.id !== 'unassigned' ? { staff_id: String(slotMenu.staff.id) } : {}),
                  });
                  navigate(`/admin/counselling/create?${params.toString()}`);
                }}
                className="w-full text-left px-4 py-2.5 hover:bg-cyan-50 text-slate-800 font-medium transition-colors cursor-pointer"
              >
                New Counselling
              </button>

              <button
                type="button"
                onClick={() => {
                  const params = new URLSearchParams({
                    date: slotMenu.dateStr,
                    time: slotMenu.time24,
                    ...(slotMenu.staff.id !== 'unassigned' ? { staff_id: String(slotMenu.staff.id) } : {}),
                    ...(selectedSession?.master_appointment_id ? { master_id: String(selectedSession.master_appointment_id) } : {}),
                  });
                  navigate(`/admin/appointments/calendar/add-service?${params.toString()}`);
                }}
                className="w-full text-left px-4 py-2.5 hover:bg-blue-50 text-slate-800 font-medium transition-colors cursor-pointer"
              >
                Add Service Session
              </button>

              {slotMenu.staff.id !== 'unassigned' && (
                <button
                  type="button"
                  onClick={() => setSlotMenu((prev) => ({ ...prev, showBlockForm: true }))}
                  className="w-full text-left px-4 py-2.5 hover:bg-slate-100 text-slate-800 font-medium flex items-center justify-between transition-colors cursor-pointer"
                >
                  <span>Block Out Time</span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                </button>
              )}
            </div>
          ) : (
            <div className="p-3 space-y-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Block Duration</label>
                <select
                  value={slotMenu.blockDuration}
                  onChange={(e) => setSlotMenu((p) => ({ ...p, blockDuration: Number(e.target.value) }))}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"
                >
                  <option value={30}>30 mins</option>
                  <option value={60}>1 hour</option>
                  <option value={90}>1.5 hours</option>
                  <option value={120}>2 hours</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Reason</label>
                <input
                  type="text"
                  value={slotMenu.blockReason}
                  onChange={(e) => setSlotMenu((p) => ({ ...p, blockReason: e.target.value }))}
                  placeholder="Break / Unavailable"
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"
                />
              </div>
              <div className="flex justify-end gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setSlotMenu((p) => ({ ...p, showBlockForm: false }))}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleCreateBlockSubmit}
                  disabled={savingBlock}
                  className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-semibold cursor-pointer disabled:opacity-60"
                >
                  {savingBlock ? 'Saving...' : 'Block'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* DELETE TIME BLOCK CONFIRMATION */}
      <ConfirmDialog
        isOpen={Boolean(blockToDelete)}
        onClose={() => setBlockToDelete(null)}
        onConfirm={handleConfirmDeleteBlock}
        title="Remove Time Block"
        message={`Unblock ${blockToDelete?.reason || 'this time slot'} starting at ${formatTime12h(blockToDelete?.start_time)}?`}
        confirmText="Unblock"
      />

      {/* RESCHEDULE MODAL (Used from Week View) */}
      {canRescheduleSession && (
        <SessionRescheduleModal
          isOpen={Boolean(rescheduleSession)}
          onClose={() => setRescheduleSession(null)}
          session={rescheduleSession}
          staffList={staffList}
          onSuccess={() => fetchCalendarSessions()}
        />
      )}
    </div>
  );
}
