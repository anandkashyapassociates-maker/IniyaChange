import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Slice a list of rows for client-side pagination with clamped page bounds.
 */
export function paginateRows(items = [], page = 1, perPage = 10) {
  const list = Array.isArray(items) ? items : [];
  const size = Math.max(1, Number(perPage) || 10);
  const totalItems = list.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / size));
  const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const startIndex = (safePage - 1) * size;
  return {
    rows: list.slice(startIndex, startIndex + size),
    safePage,
    totalPages,
    totalItems,
    startIndex,
  };
}

/**
 * Consistent pagination footer bar for client-side paginated tables across portals.
 */
export default function TablePagination({
  totalItems = 0,
  page = 1,
  perPage = 10,
  onPageChange,
  onPerPageChange,
  perPageOptions = [10, 20, 50, 100],
  itemLabel = 'entries',
  className = '',
}) {
  if (!totalItems || totalItems <= 0) return null;

  const size = Math.max(1, Number(perPage) || 10);
  const totalPages = Math.max(1, Math.ceil(totalItems / size));
  const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const from = (safePage - 1) * size + 1;
  const to = Math.min(safePage * size, totalItems);

  return (
    <div
      className={`px-4 sm:px-5 py-3.5 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${className}`}
    >
      <div className="flex flex-wrap items-center gap-3 text-slate-500">
        <span>
          Showing <strong className="text-slate-800 font-mono tabular-numbers">{from}</strong> to{' '}
          <strong className="text-slate-800 font-mono tabular-numbers">{to}</strong> of{' '}
          <strong className="text-slate-800 font-mono tabular-numbers">{totalItems}</strong> {itemLabel}
        </span>

        {onPerPageChange && (
          <label className="inline-flex items-center gap-1.5 text-[11px]">
            <span>Rows per page:</span>
            <select
              value={size}
              onChange={(e) => {
                const next = Number(e.target.value) || 10;
                onPerPageChange(next);
                onPageChange?.(1);
              }}
              className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-slate-800 font-semibold focus:outline-none cursor-pointer"
            >
              {perPageOptions.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange?.(Math.max(1, safePage - 1))}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors shadow-2xs"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          <span>Prev</span>
        </button>
        <span className="px-3 py-1 font-mono font-bold text-slate-700 bg-white border border-slate-200 rounded-lg text-[11px] tabular-numbers shadow-2xs">
          Page {safePage} of {totalPages}
        </span>
        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange?.(Math.min(totalPages, safePage + 1))}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors shadow-2xs"
        >
          <span>Next</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
