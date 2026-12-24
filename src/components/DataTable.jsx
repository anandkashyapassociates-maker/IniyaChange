import React from 'react';
import TableLoader, { TableFetchOverlay } from './TableLoader';
import EmptyState from './EmptyState';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';

export default function DataTable({
  columns,
  data = [],
  isLoading = false,
  loading = false,
  loadingMessage = 'Fetching directory records...',
  emptyTitle = 'No records available',
  emptyDescription = 'There are no items to show.',
  emptyMessage,
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search records...',
  pagination,
  onPageChange,
  extraHeaderActions,
  containerClassName,
}) {
  const activeLoading = Boolean(isLoading || loading);
  const showInitialLoader = activeLoading && !data.length;
  const showRefetchOverlay = activeLoading && data.length > 0;
  const resolvedEmptyDescription = emptyMessage || emptyDescription;

  return (
    <div className={containerClassName || "bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden"}>
      {/* Header controls bar */}
      {(onSearchChange || extraHeaderActions) && (
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white">
          {onSearchChange && (
            <div className="relative max-w-md w-full">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchValue || ''}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full pl-10 pr-4 py-2 text-xs bg-slate-50/90 hover:bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all text-slate-800 placeholder:text-slate-400"
              />
            </div>
          )}
          {extraHeaderActions && (
            <div className="flex items-center gap-2 self-end sm:self-auto">
              {extraHeaderActions}
            </div>
          )}
        </div>
      )}

      {/* Table content */}
      <div className="relative overflow-x-auto">
        {showInitialLoader ? (
          <TableLoader message={loadingMessage} rows={5} showHeader />
        ) : !data.length ? (
          <div className="py-12">
            <EmptyState title={emptyTitle} description={resolvedEmptyDescription} />
          </div>
        ) : (
          <>
            <TableFetchOverlay isLoading={showRefetchOverlay} message={loadingMessage} />
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[10px] font-bold text-slate-500 uppercase tracking-widest micro-label">
                  {columns.map((col, idx) => (
                    <th key={idx} className={`py-4 px-4 sm:px-5 font-semibold whitespace-nowrap ${col.className || ''}`}>
                      {col.header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100/90 text-xs font-normal">
                {data.map((row, rowIndex) => (
                  <tr
                    key={row.id || rowIndex}
                    className="hover:bg-blue-50/30 transition-colors group"
                  >
                    {columns.map((col, colIndex) => (
                      <td
                        key={colIndex}
                        className={`py-4 px-4 sm:px-5 text-slate-700 align-middle ${col.className || ''}`}
                      >
                        {col.render ? col.render(row, rowIndex) : row[col.accessor]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>

      {/* Pagination controls */}
      {pagination && pagination.total > 0 && (() => {
        const currentPage = Number(pagination.current_page ?? pagination.page ?? 1);
        const lastPage = Number(pagination.last_page ?? pagination.totalPages ?? 1);
        const handlePageChange = onPageChange || pagination.onPageChange;

        return (
          <div className="p-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 bg-slate-50/40">
            <div>
              Showing <span className="font-semibold text-slate-800 font-mono tabular-numbers">{pagination.from || 1}</span> to{' '}
              <span className="font-semibold text-slate-800 font-mono tabular-numbers">{pagination.to || data.length}</span> of{' '}
              <span className="font-semibold text-slate-800 font-mono tabular-numbers">{pagination.total}</span> entries
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handlePageChange?.(currentPage - 1)}
                disabled={currentPage <= 1 || !handlePageChange}
                className="p-1.5 border border-slate-200 bg-white rounded-lg hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-2xs cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4 text-slate-600" />
              </button>
              <span className="px-3 py-1 font-medium text-slate-700 bg-white border border-slate-200 rounded-lg shadow-2xs font-mono text-xs tabular-numbers">
                Page {currentPage} of {lastPage}
              </span>
              <button
                type="button"
                onClick={() => handlePageChange?.(currentPage + 1)}
                disabled={currentPage >= lastPage || !handlePageChange}
                className="p-1.5 border border-slate-200 bg-white rounded-lg hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-2xs cursor-pointer"
              >
                <ChevronRight className="w-4 h-4 text-slate-600" />
              </button>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
