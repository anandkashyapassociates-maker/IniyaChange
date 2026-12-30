import React, { useRef, useEffect, useState, useCallback } from 'react';
import { Eraser, PenTool, CheckCircle2 } from 'lucide-react';

export default function SignaturePad({ value, onChange, disabled = false }) {
  const canvasRef = useRef(null);
  const isDrawingRef = useRef(false);
  const hasStrokeRef = useRef(Boolean(value));
  const [hasStroke, setHasStroke] = useState(Boolean(value));

  const setupCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(280, Math.floor(rect.width || 440));
    const height = 148;

    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#0f172a';
    }
  }, []);

  useEffect(() => {
    setupCanvas();
    window.addEventListener('resize', setupCanvas);
    return () => window.removeEventListener('resize', setupCanvas);
  }, [setupCanvas]);

  const getPoint = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e) => {
    if (disabled) return;
    setupCanvas();
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture?.(e.pointerId);
    const ctx = canvas.getContext('2d');
    const pt = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    isDrawingRef.current = true;
    hasStrokeRef.current = true;
    if (!hasStroke) setHasStroke(true);
  };

  const handlePointerMove = (e) => {
    if (!isDrawingRef.current || disabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const finishStroke = (e) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const canvas = canvasRef.current;
    if (e?.pointerId !== undefined) {
      canvas?.releasePointerCapture?.(e.pointerId);
    }
    if (canvas && hasStrokeRef.current) {
      onChange?.(canvas.toDataURL('image/png'));
    }
  };

  const handleClear = () => {
    if (disabled) return;
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }
    hasStrokeRef.current = false;
    setHasStroke(false);
    onChange?.('');
  };

  return (
    <div className="h-full flex flex-col justify-between p-4 rounded-2xl bg-gradient-to-br from-slate-50 via-white to-indigo-50/40 border border-slate-200/90 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-200 flex items-center justify-center shrink-0">
            <PenTool className="w-3.5 h-3.5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <span>Authorized Digital Signature</span>
              <span className="text-rose-500">*</span>
            </div>
            <p className="text-[10px] text-slate-500">Sign below using mouse, trackpad, or touch</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {hasStroke && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <CheckCircle2 className="w-3 h-3" />
              Signed
            </span>
          )}
          <button
            type="button"
            onClick={handleClear}
            disabled={disabled || !hasStroke}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold text-slate-600 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 bg-white shadow-2xs disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
          >
            <Eraser className="w-3 h-3" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      <div className="relative rounded-xl border border-slate-200/90 bg-white shadow-inner overflow-hidden">
        {!hasStroke && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-slate-300 select-none">
            <PenTool className="w-5 h-5 mb-1 text-slate-300/80" />
            <span className="text-xs font-semibold text-slate-400">Draw your signature here</span>
          </div>
        )}
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          onPointerLeave={finishStroke}
          className="w-full h-[148px] block touch-none cursor-crosshair"
        />
        <div className="pointer-events-none absolute bottom-3 left-5 right-5 flex items-end gap-2">
          <span className="text-[11px] font-serif italic font-bold text-slate-300 leading-none select-none">
            ✕
          </span>
          <div className="flex-1 border-b border-dashed border-slate-300/90" />
        </div>
      </div>
    </div>
  );
}
