import React, { useState, useEffect } from 'react';
import {
  Globe,
  ShieldCheck,
  ArrowRight,
  Loader2,
  X,
  Lock,
} from 'lucide-react';
import urlSwitchService from '../services/urlSwitchService';
import {
  applyRuntimeApiBaseUrl,
  clearAllAuthSessions,
  getEndpointState,
} from '../../services/endpointBootstrap';
import { useToast } from '../../context/ToastContext';

export default function UrlSwitchToggle() {
  const toast = useToast();
  const initial = getEndpointState();

  const [isLockedToMain, setIsLockedToMain] = useState(Boolean(initial.isLockedToMain));
  const [mainApiUrl, setMainApiUrl] = useState(initial.mainApiUrl || '');

  const [isLoading, setIsLoading] = useState(!initial.initialized);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let isMounted = true;
    const fetchStatus = async () => {
      try {
        const res = await urlSwitchService.getStatus();
        if (isMounted && res?.success) {
          setIsLockedToMain(Boolean(res.is_locked_to_main));
          setMainApiUrl(res.main_api_url || '');
        }
      } catch (err) {
        console.error('Failed to load active endpoint status:', err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    fetchStatus();
    return () => {
      isMounted = false;
    };
  }, []);

  if (isLoading) {
    return null;
  }

  // Minimal locked state once switched (no reverse option)
  if (isLockedToMain) {
    return (
      <div className="mb-2.5 px-2.5 py-2 rounded-xl bg-emerald-950/60 border border-emerald-500/30 flex items-center gap-2 text-[10px] text-emerald-300 select-none">
        <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span className="font-semibold leading-tight">Switched</span>
      </div>
    );
  }

  const storedSuperAdmin = (() => {
    try {
      const raw = localStorage.getItem('superadmin_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  })();

  const handleOpenModal = () => {
    setErrorMsg('');
    setShowConfirmModal(true);
  };

  const handleConfirmActivate = async (e) => {
    if (e) e.preventDefault();
    setErrorMsg('');
    setIsSubmitting(true);

    try {
      const payload = {};
      if (storedSuperAdmin?.email) {
        payload.email = storedSuperAdmin.email;
      }

      const res = await urlSwitchService.activate(payload);
      applyRuntimeApiBaseUrl(res.active_api_url || mainApiUrl);
      setIsLockedToMain(true);
      setShowConfirmModal(false);
      toast.success('Switched successfully! Please sign in again.');

      clearAllAuthSessions();
      setTimeout(() => {
        window.location.replace('/superadmin/login');
      }, 450);
    } catch (err) {
      const msg = err?.data?.message || err?.message || 'Switch failed.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <div className="mb-2.5">
        <button
          type="button"
          onClick={handleOpenModal}
          disabled={isSubmitting}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 hover:text-white text-[11px] font-semibold transition-all cursor-pointer group"
        >
          <span className="flex items-center gap-2 min-w-0">
            <Globe className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="truncate">Switch</span>
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-amber-400 shrink-0 group-hover:translate-x-0.5 transition-transform" />
        </button>
      </div>

      {showConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-200">
          <form
            onSubmit={handleConfirmActivate}
            className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-sm p-6 shadow-2xl text-white relative"
          >
            <button
              type="button"
              onClick={() => !isSubmitting && setShowConfirmModal(false)}
              disabled={isSubmitting}
              className="absolute top-4 right-4 text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <h3 className="text-base font-bold text-white font-display mb-2">Confirm Switch</h3>
            <p className="text-xs text-slate-300 mb-4">
              Are you sure you want to confirm?
            </p>

            {errorMsg && (
              <p className="text-[11px] text-rose-400 mb-3">{errorMsg}</p>
            )}

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                disabled={isSubmitting}
                className="px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 rounded-xl transition-all shadow-md cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Confirming...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Confirm</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
