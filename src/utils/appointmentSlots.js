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

export function getPackageServiceQuantity(pkgService) {
  if (!pkgService) return 1;
  if (pkgService.quantity !== undefined && pkgService.quantity !== null && Number(pkgService.quantity) > 0) {
    return Math.max(1, Number(pkgService.quantity));
  }
  const rawSlots = Math.max(1, Number(pkgService.slots || 1));
  const svcSlots = Number(pkgService?.service?.slots || 0);
  if (svcSlots > 1 && rawSlots >= svcSlots && rawSlots % svcSlots === 0) {
    return Math.max(1, rawSlots / svcSlots);
  }
  return rawSlots;
}

export function getServiceSlotsPerUnit(pkgService, session = null) {
  return Math.max(1, Number(pkgService?.service?.slots || session?.service?.slots || 1));
}

export function getPackageServiceSlotUsage(pkgService, sessions = []) {
  const totalQty = getPackageServiceQuantity(pkgService);
  const slotsPerUnit = getServiceSlotsPerUnit(pkgService);
  const totalSlotsPool = totalQty * slotsPerUnit;

  const completed = (Array.isArray(sessions) ? sessions : []).filter(
    (s) => Number(s.master_appointment_service_id) === Number(pkgService?.id) && s.status === 'completed'
  );

  let usedSlotsPool;
  let balanceSlotsPool;
  let usedQty;
  let remainingQty;

  if (slotsPerUnit > 1) {
    const sumSlots = completed.reduce(
      (sum, s) => sum + Math.max(1, Number(s.slots_used || 1)),
      0
    );
    usedSlotsPool = Math.min(totalSlotsPool, sumSlots);
    balanceSlotsPool = Math.max(0, totalSlotsPool - usedSlotsPool);
    usedQty = Math.min(totalQty, Math.floor(usedSlotsPool / slotsPerUnit));
    remainingQty = Math.max(0, totalQty - usedQty);
  } else {
    const sumQty = completed.reduce(
      (sum, s) => sum + Math.max(1, Number(s.quantity_used ?? 1)),
      0
    );
    usedQty = Math.min(totalQty, sumQty);
    remainingQty = Math.max(0, totalQty - usedQty);
    usedSlotsPool = usedQty;
    balanceSlotsPool = remainingQty;
  }

  return {
    totalSlots: totalQty,
    usedSlots: usedQty,
    remainingSlots: remainingQty,
    slotsPerUnit,
    totalSlotsPool,
    usedSlotsPool,
    balanceSlotsPool,
    canBookMore: slotsPerUnit > 1 ? balanceSlotsPool > 0 : remainingQty > 0,
  };
}

export function getSessionSlotContext(session, appointmentData = null) {
  const pkgServices = Array.isArray(appointmentData?.package_services) ? appointmentData.package_services : [];
  const pkgSvc =
    (session?.master_appointment_service_id
      ? pkgServices.find((p) => Number(p.id) === Number(session.master_appointment_service_id))
      : null) ||
    session?.package_service ||
    null;

  const totalQty = pkgSvc
    ? getPackageServiceQuantity(pkgSvc)
    : Math.max(1, Number(session?.slot_number || 1));
  const slotsPerUnit = getServiceSlotsPerUnit(pkgSvc, session);
  const totalSlotsPool = totalQty * slotsPerUnit;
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
  const completedFeeByOthers = completedOthers.reduce((sum, s) => sum + Number(s.consultation_fee || 0), 0);

  let usedSlotsPool;
  let balanceSlotsPool;
  let usedQty;
  let balanceQty;
  let bookedSlot;
  let currentConsumed;

  if (slotsPerUnit > 1) {
    const othersSlots = completedOthers.reduce(
      (sum, s) => sum + Math.max(1, Number(s.slots_used || 1)),
      0
    );
    const currentSlots = session?.status === 'completed'
      ? Math.max(1, Number(session?.slots_used || 1))
      : 0;
    currentConsumed = currentSlots;
    usedSlotsPool = Math.min(totalSlotsPool, othersSlots + currentSlots);
    balanceSlotsPool = Math.max(0, totalSlotsPool - usedSlotsPool);
    usedQty = Math.min(totalQty, Math.floor(usedSlotsPool / slotsPerUnit));
    balanceQty = Math.max(0, totalQty - usedQty);
    bookedSlot = session?.status === 'completed'
      ? usedSlotsPool
      : Math.min(totalSlotsPool, othersSlots + 1);
  } else {
    const othersQty = completedOthers.reduce(
      (sum, s) => sum + Math.max(1, Number(s.quantity_used ?? 1)),
      0
    );
    const currentQty = session?.status === 'completed'
      ? Math.max(1, Number(session?.quantity_used ?? 1))
      : 0;
    currentConsumed = currentQty;
    usedQty = Math.min(totalQty, othersQty + currentQty);
    balanceQty = Math.max(0, totalQty - usedQty);
    usedSlotsPool = usedQty;
    balanceSlotsPool = balanceQty;
    bookedSlot = session?.status === 'completed'
      ? usedQty
      : Math.min(totalQty, othersQty + 1);
  }

  return {
    pkgSvc,
    totalSlots: totalQty,
    usedSlots: usedQty,
    balanceSlots: balanceQty,
    slotsPerUnit,
    totalSlotsPool,
    usedSlotsPool,
    balanceSlotsPool,
    bookedSlot,
    perSlotFee,
    completedSlotsByOthers: usedSlotsPool,
    completedFeeByOthers,
    currentConsumed,
  };
}
