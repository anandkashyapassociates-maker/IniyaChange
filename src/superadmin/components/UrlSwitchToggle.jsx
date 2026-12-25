import React, { useState, useEffect } from 'react';
import {
  Globe,
  ShieldCheck,
  AlertTriangle,
  ArrowRight,
  Loader2,
  X,
  Lock,
  KeyRound,
  Server,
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
  const [activeApiUrl, setActiveApiUrl] = useState(initial.activeApiUrl || '');
  const [mainApiUrl, setMainApiUrl] = useState(initial.mainApiUrl || '');
  const [secondaryApiUrl, setSecondaryApiUrl] = useState(initial.secondaryApiUrl || '');

  const [isLoading, setIsLoading] = useState(!initial.initialized);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let isMounted = true;
    const fetchStatus = async () => {
      try {
        const res = await urlSwitchService.getStatus();
        if (isMounted && res?.success) {
          setIsLockedToMain(Boolean(res.is_locked_to_main));
          setActiveApiUrl(res.active_api_url || '');
          setMainApiUrl(res.main_api_url || '');
          setSecondaryApiUrl(res.secondary_api_url || '');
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

  // Read-only locked indicator once permanently switched to Server 1 (no reverse option)
  if (isLockedToMain) {
    const mainHostLabel = (() => {
      try {
        return new URL(mainApiUrl).hostname || 'theclinicdesks.com';
      } catch {
        return 'theclinicdesks.com';
      }
    })();

    return (
      <div
        className="mb-2.5 px-2.5 py-2 rounded-xl bg-emerald-950/60 border border-emerald-500/30 flex items-center gap-2 text-[10px] text-emerald-300 select-none"
        title={`Active on Main Server (${mainHostLabel}) — Locked`}
      >
        <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span className="font-semibold leading-tight">
          Active on Main Server ({mainHostLabel}) — Locked
        </span>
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

  const isCrossServer = (() => {
    try {
      if (!activeApiUrl || !mainApiUrl) return false;
      return new URL(activeApiUrl).origin !== new URL(mainApiUrl).origin;
    } catch {
      return activeApiUrl !== mainApiUrl;
    }
  })();

  const handleOpenModal = () => {
    setErrorMsg('');
    setPassword('');
    setShowConfirmModal(true);
  };

  const handleConfirmActivate = async (e) => {
    if (e) e.preventDefault();
    setErrorMsg('');

    if (isCrossServer && !password.trim()) {
      setErrorMsg('Main Server SuperAdmin password is required to verify cross-server switch.');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {};
      if (password.trim()) {
        payload.password = password.trim();
        if (storedSuperAdmin?.email) {
          payload.email = storedSuperAdmin.email;
        }
      }

      const res = await urlSwitchService.activate(payload);
      applyRuntimeApiBaseUrl(res.active_api_url || mainApiUrl);
      setIsLockedToMain(true);
      setShowConfirmModal(false);
      toast.success('Switched permanently to Main Server! Please sign in again.');

      clearAllAuthSessions();
      setTimeout(() => {
        window.location.replace('/superadmin/login');
      }, 450);
    } catch (err) {
      const msg = err?.data?.message || err?.message || 'Failed to switch to Main Server.';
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
          title="Permanently switch API & Database to Main Server (One-Way)"
          className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 hover:text-white text-[11px] font-semibold transition-all cursor-pointer group"
        >
          <span className="flex items-center gap-2 min-w-0">
            <Globe className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="truncate">Switch to Main Server (One-Way)</span>
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-amber-400 shrink-0 group-hover:translate-x-0.5 transition-transform" />
        </button>
      </div>

      {showConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-200">
          <form
            onSubmit={handleConfirmActivate}
            className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 shadow-2xl text-white relative"
          >
            <button
              type="button"
              onClick={() => !isSubmitting && setShowConfirmModal(false)}
              disabled={isSubmitting}
              className="absolute top-4 right-4 text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center">
                <Server className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white font-display">Switch to Main Server (One-Way)</h3>
                <p className="text-xs text-slate-400">Permanent failover from Server 2 to Server 1 (VPS)</p>
              </div>
            </div>

            <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-2.5 mb-4 text-xs font-mono">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400 font-sans">Current (Server 2):</span>
                <span className="text-amber-300 font-bold truncate max-w-[230px]" title={secondaryApiUrl}>
                  {secondaryApiUrl}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400 font-sans">Target (Main VPS):</span>
                <span className="text-emerald-400 font-bold truncate max-w-[230px]" title={mainApiUrl}>
                  {mainApiUrl}
                </span>
              </div>
            </div>

            <div className="bg-rose-950/40 border border-rose-500/30 rounded-xl p-3 mb-4 space-y-1 text-xs text-rose-200">
              <div className="flex items-center gap-2 font-bold text-rose-400">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Permanent One-Way Switch (No Reverse Button)</span>
              </div>
              <p className="text-[11px] leading-relaxed text-rose-200/90">
                Switch ON karne ke baad sabhi users aur API calls permanently Main Server (<code className="bg-rose-900/60 px-1 rounded">main_server.lock</code>) par shift ho jayenge. UI se wapas Server 2 par jaane ka option nahi rahega aur aapko dubara sign in karna hoga.
              </p>
            </div>

            <div className="mb-4">
              <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                <span>
                  Main Server SuperAdmin Password{' '}
                  {isCrossServer ? <span className="text-rose-400">*</span> : <span className="text-slate-500 font-normal">(Optional on same server)</span>}
                </span>
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="Enter Main Server SuperAdmin password"
                disabled={isSubmitting}
                className="w-full px-3.5 py-2.5 text-xs bg-slate-950 border border-slate-700 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
              />
              {errorMsg && (
                <p className="text-[11px] text-rose-400 mt-1.5">{errorMsg}</p>
              )}
            </div>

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
                    <span>Switching...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Confirm One-Way Switch</span>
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
