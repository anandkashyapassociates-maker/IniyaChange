import React from 'react';
import { Loader2 } from 'lucide-react';

const ACCENT_MAP = {
  blue: {
    ringOuter: 'border-blue-500/20 border-t-blue-600',
    ringInner: 'text-blue-600',
    badge: 'bg-blue-50/90 border-blue-200/80 text-blue-700',
    dot: 'bg-blue-600',
    bar: 'from-blue-500 via-indigo-500 to-cyan-500',
    skeletonTint: 'bg-blue-100/60',
  },
  indigo: {
    ringOuter: 'border-indigo-500/20 border-t-indigo-600',
    ringInner: 'text-indigo-600',
    badge: 'bg-indigo-50/90 border-indigo-200/80 text-indigo-700',
    dot: 'bg-indigo-600',
    bar: 'from-indigo-500 via-blue-500 to-purple-500',
    skeletonTint: 'bg-indigo-100/60',
  },
  purple: {
    ringOuter: 'border-purple-500/20 border-t-purple-600',
    ringInner: 'text-purple-600',
    badge: 'bg-purple-50/90 border-purple-200/80 text-purple-700',
    dot: 'bg-purple-600',
    bar: 'from-purple-500 via-indigo-500 to-fuchsia-500',
    skeletonTint: 'bg-purple-100/60',
  },
  emerald: {
    ringOuter: 'border-emerald-500/20 border-t-emerald-600',
    ringInner: 'text-emerald-600',
    badge: 'bg-emerald-50/90 border-emerald-200/80 text-emerald-700',
    dot: 'bg-emerald-600',
    bar: 'from-emerald-500 via-teal-500 to-cyan-500',
    skeletonTint: 'bg-emerald-100/60',
  },
  amber: {
    ringOuter: 'border-amber-500/20 border-t-amber-600',
    ringInner: 'text-amber-600',
    badge: 'bg-amber-50/90 border-amber-200/80 text-amber-700',
    dot: 'bg-amber-600',
    bar: 'from-amber-500 via-orange-500 to-yellow-500',
    skeletonTint: 'bg-amber-100/60',
  },
  slate: {
    ringOuter: 'border-slate-500/20 border-t-slate-700',
    ringInner: 'text-slate-700',
    badge: 'bg-slate-100 border-slate-200 text-slate-700',
    dot: 'bg-slate-700',
    bar: 'from-slate-600 via-blue-500 to-slate-600',
    skeletonTint: 'bg-slate-200/70',
  },
};

function getAccent(accent) {
  return ACCENT_MAP[accent] || ACCENT_MAP.blue;
}

/**
 * Dual-ring clinical spinner badge shown inside loaders and overlays.
 */
export function TableSpinnerPill({
  message = 'Fetching records...',
  accent = 'blue',
  compact = false,
}) {
  const styles = getAccent(accent);

  return (
    <div
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-3 rounded-2xl border shadow-sm backdrop-blur-sm ${styles.badge} ${
        compact ? 'px-3.5 py-1.5' : 'px-4 py-2.5'
      }`}
    >
      <div className={`relative flex items-center justify-center shrink-0 ${compact ? 'w-5 h-5' : 'w-6 h-6'}`}>
        <span
          className={`absolute inset-0 rounded-full border-2 animate-spin ${styles.ringOuter}`}
        />
        <Loader2 className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} animate-spin ${styles.ringInner}`} />
      </div>
      <div className="flex items-center gap-2 text-left">
        <span className={`${compact ? 'text-[11px]' : 'text-xs'} font-bold tracking-wide`}>
          {message}
        </span>
        <span className="flex items-center gap-0.5" aria-hidden="true">
          <span className={`w-1 h-1 rounded-full animate-bounce ${styles.dot}`} style={{ animationDelay: '0ms' }} />
          <span className={`w-1 h-1 rounded-full animate-bounce ${styles.dot}`} style={{ animationDelay: '150ms' }} />
          <span className={`w-1 h-1 rounded-full animate-bounce ${styles.dot}`} style={{ animationDelay: '300ms' }} />
        </span>
      </div>
    </div>
  );
}

/**
 * Skeleton table rows block used inside both TableLoader and TableLoadingRows.
 */
function SkeletonRowsBlock({ rows = 5, accent = 'blue', compact = false }) {
  const styles = getAccent(accent);
  const count = Math.max(2, Math.min(8, Number(rows) || 5));

  return (
    <div className="divide-y divide-slate-100/90">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className={`grid grid-cols-12 items-center gap-3 px-4 sm:px-5 ${
            compact ? 'py-2.5' : 'py-3.5'
          } animate-pulse`}
          style={{ animationDelay: `${idx * 80}ms` }}
        >
          <div className="col-span-1 flex justify-center">
            <div className="h-6 w-6 rounded-lg bg-slate-100" />
          </div>
          <div className="col-span-4 flex items-center gap-3">
            <div className={`w-8 h-8 rounded-xl shrink-0 ${styles.skeletonTint}`} />
            <div className="space-y-1.5 flex-1 min-w-0">
              <div className="h-3 w-3/4 rounded-md bg-slate-200/80" />
              <div className="h-2.5 w-1/2 rounded-md bg-slate-100" />
            </div>
          </div>
          <div className="col-span-3 space-y-1.5 hidden sm:block">
            <div className="h-3 w-2/3 rounded-md bg-slate-200/70" />
            <div className="h-2.5 w-1/2 rounded-md bg-slate-100" />
          </div>
          <div className="col-span-2 hidden md:flex justify-center">
            <div className="h-5 w-16 rounded-full bg-slate-100" />
          </div>
          <div className="col-span-2 flex justify-end gap-1.5">
            <div className="h-7 w-16 rounded-lg bg-slate-100" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Full block TableLoader for DataTable or div-wrapped table areas when empty & loading.
 */
export default function TableLoader({
  message = 'Fetching records...',
  rows = 5,
  accent = 'blue',
  compact = false,
  showHeader = true,
  className = '',
}) {
  const styles = getAccent(accent);

  return (
    <div className={`relative w-full overflow-hidden bg-white ${className}`}>
      {/* Sliding indeterminate top progress bar */}
      <div className="w-full h-1 bg-slate-100 overflow-hidden relative">
        <div
          className={`h-full w-2/5 rounded-full bg-gradient-to-r ${styles.bar} animate-table-progress`}
        />
      </div>

      {/* Shimmer table header strip */}
      {showHeader && (
        <div className="grid grid-cols-12 items-center gap-3 px-4 sm:px-5 py-3 bg-slate-50/90 border-b border-slate-200/80">
          <div className="col-span-1 flex justify-center">
            <div className="h-2.5 w-5 rounded bg-slate-200/80" />
          </div>
          <div className="col-span-4">
            <div className="h-2.5 w-24 rounded bg-slate-200/80" />
          </div>
          <div className="col-span-3 hidden sm:block">
            <div className="h-2.5 w-20 rounded bg-slate-200/80" />
          </div>
          <div className="col-span-2 hidden md:flex justify-center">
            <div className="h-2.5 w-14 rounded bg-slate-200/80" />
          </div>
          <div className="col-span-2 flex justify-end">
            <div className="h-2.5 w-14 rounded bg-slate-200/80" />
          </div>
        </div>
      )}

      {/* Status pill banner */}
      <div
        className={`flex items-center justify-center border-b border-slate-100 bg-slate-50/40 ${
          compact ? 'py-3' : 'py-4'
        }`}
      >
        <TableSpinnerPill message={message} accent={accent} compact={compact} />
      </div>

      {/* Skeleton rows */}
      <SkeletonRowsBlock rows={rows} accent={accent} compact={compact} />
    </div>
  );
}

/**
 * Drop-in <tbody> loading rows preserving the real <thead> headers cleanly.
 */
export function TableLoadingRows({
  colSpan = 8,
  message = 'Fetching records...',
  rows = 5,
  accent = 'blue',
  compact = false,
}) {
  const styles = getAccent(accent);

  return (
    <>
      <tr>
        <td colSpan={colSpan} className="p-0 border-b border-slate-100">
          <div className="w-full h-1 bg-slate-100 overflow-hidden relative">
            <div
              className={`h-full w-2/5 rounded-full bg-gradient-to-r ${styles.bar} animate-table-progress`}
            />
          </div>
          <div
            className={`flex items-center justify-center bg-slate-50/50 border-b border-slate-100 ${
              compact ? 'py-3' : 'py-4'
            }`}
          >
            <TableSpinnerPill message={message} accent={accent} compact={compact} />
          </div>
          <SkeletonRowsBlock rows={rows} accent={accent} compact={compact} />
        </td>
      </tr>
    </>
  );
}

/**
 * Translucent fetch overlay placed inside a `relative` table wrapper while refreshing/paginating/filtering
 * already-loaded table rows so the user clearly sees data is being fetched without losing scroll context.
 */
export function TableFetchOverlay({
  isLoading = false,
  message = 'Updating records...',
  accent = 'blue',
  compact = false,
}) {
  if (!isLoading) return null;
  const styles = getAccent(accent);

  return (
    <div
      className="absolute inset-0 z-20 flex flex-col justify-between bg-white/65 backdrop-blur-[1.5px] transition-opacity pointer-events-auto"
      aria-busy="true"
    >
      <div className="w-full h-1 bg-slate-100/80 overflow-hidden relative shrink-0">
        <div
          className={`h-full w-2/5 rounded-full bg-gradient-to-r ${styles.bar} animate-table-progress`}
        />
      </div>
      <div className="flex-1 flex items-center justify-center p-4">
        <div className="shadow-lg rounded-2xl">
          <TableSpinnerPill message={message} accent={accent} compact={compact} />
        </div>
      </div>
    </div>
  );
}
