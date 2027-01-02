import React, { useState, useRef, useEffect } from 'react';
import { Download, FileSpreadsheet, FileText, ChevronDown, Loader2 } from 'lucide-react';
import { exportReport } from '../utils/reportExport';
import { useToast } from '../context/ToastContext';

/**
 * Reusable Export Report dropdown button offering Excel (.xlsx), PDF (.pdf), and CSV (.csv).
 */
export default function ReportExportMenu({
  getExportPayload,
  disabled = false,
  label = 'Export',
  className = '',
  align = 'right',
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [exportingFormat, setExportingFormat] = useState(null);
  const containerRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleExport = async (format) => {
    if (exportingFormat || disabled) return;
    setOpen(false);
    setExportingFormat(format);
    try {
      const payload = typeof getExportPayload === 'function'
        ? await getExportPayload(format)
        : getExportPayload;

      if (!payload || !Array.isArray(payload.rows) || payload.rows.length === 0) {
        toast.warning('No report rows available to export.');
        return;
      }

      exportReport({
        format,
        ...payload,
      });

      const extLabel = format === 'excel' ? 'Excel (.xlsx)' : format === 'pdf' ? 'PDF (.pdf)' : 'CSV (.csv)';
      toast.success(`${extLabel} report downloaded.`);
    } catch (err) {
      console.error('Report export failed:', err);
      toast.error(err?.response?.data?.message || 'Failed to export report.');
    } finally {
      setExportingFormat(null);
    }
  };

  const busy = Boolean(exportingFormat);

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        disabled={disabled || busy}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-xs transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {busy ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <Download className="w-3.5 h-3.5" />
        )}
        <span>{busy ? 'Exporting...' : label}</span>
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          className={`absolute top-full mt-1.5 w-48 bg-white rounded-2xl border border-slate-200 shadow-xl py-1.5 z-50 ${
            align === 'left' ? 'left-0' : 'right-0'
          }`}
        >
          <button
            type="button"
            onClick={() => handleExport('excel')}
            className="w-full px-3.5 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 flex items-center gap-2.5 transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
            <div>
              <div className="font-bold">Excel (.xlsx)</div>
              <div className="text-[10px] text-slate-400 font-normal">Formatted spreadsheet</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleExport('pdf')}
            className="w-full px-3.5 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-rose-50 hover:text-rose-700 flex items-center gap-2.5 transition-colors cursor-pointer"
          >
            <FileText className="w-4 h-4 text-rose-600 shrink-0" />
            <div>
              <div className="font-bold">PDF (.pdf)</div>
              <div className="text-[10px] text-slate-400 font-normal">Printable A4 document</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="w-full px-3.5 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2.5 transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 text-blue-600 shrink-0" />
            <div>
              <div className="font-bold">CSV (.csv)</div>
              <div className="text-[10px] text-slate-400 font-normal">Raw comma-separated</div>
            </div>
          </button>
        </div>
      )}
    </div>
  );
}
