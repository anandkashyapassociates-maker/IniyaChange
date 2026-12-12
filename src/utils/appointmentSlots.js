/**
 * Shared utilities for package service slot counting and fee calculation.
 */

export function getPerSlotFee(session, pkgService = null) {
  const pkg = pkgService || session?.package_service || null;
  if (pkg) {
    if (pkg.per_slot_fee !== undefined && pkg.per_slot_fee !== null && Number(pkg.per_slot_fee) > 0) {
      return Number(pkg.per_slot_fee);
    }
    if (Number(pkg.service_fee || 0) > 0) {
      return Number(pkg.service_fee) / Math.max(1, Number(pkg.slots || 1));
    }
  }

  const svc = session?.service || null;
  if (svc) {
    if (svc.per_slot_price !== undefined && svc.per_slot_price !== null && Number(svc.per_slot_price) > 0) {
      return Number(svc.per_slot_price);
    }
    if (Number(svc.price || 0) > 0) {
      return Number(svc.price) / Math.max(1, Number(svc.slots || 1));
    }
  }

  return Number(session?.consultation_fee ?? 0);
}

export function getSessionSlotsConsumed(session, pkgService = null) {
  if (!session || session.status === 'cancelled') return 0;
  if (session.status !== 'completed') return 1;

  const perSlot = getPerSlotFee(session, pkgService);
  const fee = Number(session.consultation_fee ?? 0);
  if (perSlot > 0 && fee > perSlot) {
    return Math.max(1, Math.round(fee / perSlot));
  }

  return 1;
}

export function getPackageServiceSlotUsage(pkgService, sessions = []) {
  const totalSlots = Math.max(1, Number(pkgService?.slots || 1));
  const active = (Array.isArray(sessions) ? sessions : []).filter(
    (s) => Number(s.master_appointment_service_id) === Number(pkgService?.id) && s.status !== 'cancelled'
  );
  const consumedSum = active.reduce((sum, s) => sum + getSessionSlotsConsumed(s, pkgService), 0);
  const maxSlotNum = active.reduce((max, s) => Math.max(max, Number(s.slot_number || 0)), 0);
  const usedSlots = Math.min(totalSlots, Math.max(consumedSum, maxSlotNum));

  return {
    totalSlots,
    usedSlots,
    remainingSlots: Math.max(0, totalSlots - usedSlots),
  };
}

export function getSessionSlotContext(session, appointmentData = null) {
  const pkgServices = Array.isArray(appointmentData?.package_services) ? appointmentData.package_services : [];
  const pkgSvc =
    session?.package_service ||
    (session?.master_appointment_service_id
      ? pkgServices.find((p) => Number(p.id) === Number(session.master_appointment_service_id))
      : null) ||
    null;

  const totalSlots = Math.max(1, Number(pkgSvc?.slots || session?.service?.slots || session?.slot_number || 1));
  const perSlotFee = getPerSlotFee(session, pkgSvc);

  const allSessions = Array.isArray(appointmentData?.sessions) ? appointmentData.sessions : [];
  const siblings = session?.master_appointment_service_id
    ? allSessions.filter(
        (s) =>
          Number(s.master_appointment_service_id) === Number(session.master_appointment_service_id) &&
          s.status !== 'cancelled'
      )
    : [session].filter(Boolean);

  const completedOthers = siblings.filter(
    (s) => Number(s.id) !== Number(session?.id) && s.status === 'completed'
  );
  const completedSumOthers = completedOthers.reduce((sum, s) => sum + getSessionSlotsConsumed(s, pkgSvc), 0);
  const completedMaxOthers = completedOthers.reduce((max, s) => Math.max(max, Number(s.slot_number || 0)), 0);
  const completedSlotsByOthers = Math.max(completedSumOthers, completedMaxOthers);
  const completedFeeByOthers = completedOthers.reduce((sum, s) => sum + Number(s.consultation_fee || 0), 0);

  const currentConsumed = session?.status === 'completed' ? getSessionSlotsConsumed(session, pkgSvc) : 0;
  const usedSlots = Math.min(totalSlots, completedSlotsByOthers + currentConsumed);
  const balanceSlots = Math.max(0, totalSlots - usedSlots);

  let bookedSlot;
  if (session?.status === 'completed') {
    const endSlot = Math.max(1, Number(session?.slot_number || 1));
    bookedSlot = currentConsumed > 1 ? Math.max(1, endSlot - currentConsumed + 1) : endSlot;
  } else {
    bookedSlot = Math.min(totalSlots, Math.max(1, Number(session?.slot_number || 1), completedSlotsByOthers + 1));
  }

  return {
    pkgSvc,
    totalSlots,
    usedSlots,
    balanceSlots,
    bookedSlot,
    perSlotFee,
    completedSlotsByOthers,
    completedFeeByOthers,
    currentConsumed,
  };
}
