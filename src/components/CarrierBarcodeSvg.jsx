import React, { useMemo, useState } from 'react';
import { X, Heart, Barcode, Sun } from 'lucide-react';
import { encodeCode39Bars, isValidTaiwanCarrierCode, isValidTaiwanDonateCode } from '../../shared/parsers/index.js';

export function CarrierBarcodeSvg({ code = '', height = 76, label = '' }) {
  const encoded = useMemo(() => encodeCode39Bars(code, 3, 12), [code]);

  if (!encoded.ok) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-6 text-center text-xs text-slate-500">
        尚未設定有效的載具條碼（格式如 /AB12+CD）
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-white px-4 py-4 text-center shadow-inner">
      {label && <p className="mb-2 text-xs font-semibold text-slate-600">{label}</p>}
      <svg
        viewBox={`0 0 ${encoded.totalUnits} ${height}`}
        className="mx-auto w-full max-w-[340px]"
        style={{ height: `${height}px` }}
        role="img"
        aria-label={`Code 39 條碼 ${encoded.encodedText}`}
        shapeRendering="crispEdges"
      >
        <rect x="0" y="0" width={encoded.totalUnits} height={height} fill="#FFFFFF" />
        {encoded.bars.map((bar, idx) => (
          <rect
            key={idx}
            x={bar.x}
            y="2"
            width={bar.width}
            height={height - 4}
            fill="#000000"
          />
        ))}
      </svg>
      <p className="mt-2 font-mono text-base font-bold tracking-[0.28em] text-slate-900">
        {encoded.encodedText}
      </p>
    </div>
  );
}

export function CarrierCheckoutModal({ open, onClose, preference, onGoSetup }) {
  const [mode, setMode] = useState('carrier'); // 'carrier' | 'donate'

  if (!open) return null;

  const hasCarrier = isValidTaiwanCarrierCode(preference?.carrierCode || '');
  const hasDonate = isValidTaiwanDonateCode(preference?.donateCode || '');
  const activeCode = mode === 'donate' && hasDonate ? preference.donateCode : preference?.carrierCode || '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/92 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="結帳用手機條碼載具"
    >
      <div className="w-full max-w-md rounded-3xl bg-white p-5 text-slate-900 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <Barcode className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {mode === 'donate' ? '愛心捐贈碼' : preference?.carrierAlias || '我的手機條碼載具'}
              </h3>
              <p className="flex items-center gap-1 text-[11px] text-slate-500">
                <Sun className="h-3 w-3 text-amber-500" /> 請將螢幕調亮給店員掃描
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-slate-100 p-2 text-slate-600 hover:bg-slate-200"
            aria-label="關閉條碼視窗"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {hasCarrier && hasDonate && (
          <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setMode('carrier')}
              className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                mode === 'carrier' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              手機載具
            </button>
            <button
              type="button"
              onClick={() => setMode('donate')}
              className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-semibold transition ${
                mode === 'donate' ? 'bg-white text-rose-600 shadow-sm' : 'text-slate-500'
              }`}
            >
              <Heart className="h-3.5 w-3.5" /> 愛心碼
            </button>
          </div>
        )}

        <div className="mt-5">
          {activeCode ? (
            <div className="rounded-2xl border border-slate-200 bg-white py-3">
              <CarrierBarcodeSvg code={activeCode} height={104} />
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
              <p className="text-sm font-semibold text-slate-700">尚未設定手機條碼載具</p>
              <p className="mt-1 text-xs text-slate-500">
                設定一次您的財政部手機條碼（如 /AB12+CD），結帳時即可一鍵亮出高對比條碼！
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoSetup?.();
                }}
                className="mt-4 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
              >
                立即前往設定載具
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-5 w-full rounded-2xl bg-slate-900 py-3 text-xs font-bold text-white"
        >
          完成關閉
        </button>
      </div>
    </div>
  );
}
