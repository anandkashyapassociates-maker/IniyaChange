import { adminApi } from './apiClient';

export const adminMasterAppointmentService = {
  // Master Appointments
  getMasterAppointments(params = {}) {
    return adminApi.get('/admin/master-appointments', { params }).then(r => r.data);
  },

  getStats(params = {}) {
    return adminApi.get('/admin/master-appointments/stats', { params }).then(r => r.data);
  },

  getOptions() {
    return adminApi.get('/admin/master-appointments/options').then(r => r.data);
  },

  create(data) {
    return adminApi.post('/admin/master-appointments', data).then(r => r.data);
  },

  get(id) {
    return adminApi.get(`/admin/master-appointments/${id}`).then(r => r.data);
  },

  update(id, data) {
    return adminApi.put(`/admin/master-appointments/${id}`, data).then(r => r.data);
  },

  delete(id) {
    return adminApi.delete(`/admin/master-appointments/${id}`).then(r => r.data);
  },

  // Sessions under Master Appointment
  addSession(masterId, data) {
    return adminApi.post(`/admin/master-appointments/${masterId}/sessions`, data).then(r => r.data);
  },

  addPackageService(masterId, data) {
    return adminApi.post(`/admin/master-appointments/${masterId}/package-services`, data).then(r => r.data);
  },

  addPackageAppointments(masterId, data) {
    return adminApi.post(`/admin/master-appointments/${masterId}/package-appointments`, data).then(r => r.data);
  },

  updateSession(sessionId, data) {
    return adminApi.put(`/admin/sessions/${sessionId}`, data).then(r => r.data);
  },

  updateSessionStatus(sessionId, status) {
    return adminApi.patch(`/admin/sessions/${sessionId}/status`, { status }).then(r => r.data);
  },

  deleteSession(sessionId) {
    return adminApi.delete(`/admin/sessions/${sessionId}`).then(r => r.data);
  },

  // Session Reschedule (Strict Pending Rule + DB Row Locked)
  rescheduleSession(sessionId, data) {
    return adminApi.post(`/admin/sessions/${sessionId}/reschedule`, data).then(r => r.data);
  },

  repeatSession(sessionId, data) {
    return adminApi.post(`/admin/sessions/${sessionId}/repeat`, data).then(r => r.data);
  },

  reassignStaff(sessionId, data) {
    return adminApi.post(`/admin/sessions/${sessionId}/reassign-staff`, data).then(r => r.data);
  },

  getRescheduleHistory(sessionId) {
    return adminApi.get(`/admin/sessions/${sessionId}/reschedule-history`).then(r => r.data);
  },

  // Calendar View & Time Blocks
  getCalendarSessions(params = {}) {
    return adminApi.get('/admin/calendar/sessions', { params }).then(r => r.data);
  },

  createTimeBlock(data) {
    return adminApi.post('/admin/calendar/time-blocks', data).then(r => r.data);
  },

  deleteTimeBlock(blockId) {
    return adminApi.delete(`/admin/calendar/time-blocks/${blockId}`).then(r => r.data);
  },

  // Retail Products under Master Appointment
  getRetailProducts(params = {}) {
    return adminApi.get('/admin/master-appointments/retail-products', { params }).then(r => r.data);
  },

  addProduct(masterId, data) {
    return adminApi.post(`/admin/master-appointments/${masterId}/products`, data).then(r => r.data);
  },

  deleteProduct(productRowId) {
    return adminApi.delete(`/admin/appointment-products/${productRowId}`).then(r => r.data);
  },

  // Payment Collection & Receipts
  collectPayment(masterId, data) {
    return adminApi.post(`/admin/master-appointments/${masterId}/payments`, data).then(r => r.data);
  },

  addSalesPartner(masterId, data) {
    return adminApi.post(`/admin/master-appointments/${masterId}/sales-partners`, data).then(r => r.data);
  },

  setNoCommission(masterId, data) {
    return adminApi.post(`/admin/master-appointments/${masterId}/no-commission`, data).then(r => r.data);
  },

  removeSalesPartner(masterId, index) {
    return adminApi.delete(`/admin/master-appointments/${masterId}/sales-partners/${index}`).then(r => r.data);
  },

  getPayments(masterId) {
    return adminApi.get(`/admin/master-appointments/${masterId}/payments`).then(r => r.data);
  },

  getPaymentReceipt(masterId, paymentId) {
    return adminApi.get(`/admin/master-appointments/${masterId}/payments/${paymentId}/receipt`).then(r => r.data);
  },

  // Payment Receipts (Master Appointment, Payment-Wise & Session-Wise)
  getMasterReceipt(id, paymentId = null) {
    return adminApi
      .get(`/admin/master-appointments/${id}/receipt`, {
        params: paymentId ? { payment_id: paymentId } : undefined,
      })
      .then(r => r.data);
  },

  getReceipt(id, paymentId = null) {
    return this.getMasterReceipt(id, paymentId);
  },

  getSessionReceipt(sessionId) {
    return adminApi.get(`/admin/sessions/${sessionId}/receipt`).then(r => r.data);
  },
};

export default adminMasterAppointmentService;

