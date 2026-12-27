import React, { useMemo, useState, useEffect } from 'react';
import {
  Trophy,
  Barcode,
  Maximize2,
  RefreshCw,
  CheckCircle2,
  Clock,
  Save,
  Loader2,
  Sparkles,
  Heart,
  ExternalLink
} from 'lucide-react';
import {
  isValidTaiwanCarrierCode,
  isValidTaiwanDonateCode,
  checkAllTransactionsLottery,
  quickCheckLast3Digits
} from '../../shared/parsers/index.js';
import { CarrierBarcodeSvg } from './CarrierBarcodeSvg.jsx';

const POPULAR_DONATE_CODES = [
  { code: '919', name: '創世基金會' },
  { code: '25885', name: '伊甸基金會' },
  { code: '885', name: '兒童福利聯盟' },
  { code: '2020', name: '導盲犬協會' }
];

function HighlightLast3({ number = '', accent = 'text-emerald-300' }) {
  const s = String(number || '');
  if (s.length < 3) return <span className="font-mono">{s}</span>;
  return (
    <span className="font-mono tracking-wider">
      <span className="text-slate-300">{s.slice(0, -3)}</span>
      <span className={`font-extrabold ${accent}`}>{s.slice(-3)}</span>
    </span>
  );
}

export default function InvoiceLotteryTab({
  transactions,
  lotteryData,
  onRefreshLottery,
  refreshingLottery,
  preference,
  onSavePreference,
  onOpenCheckoutBarcode
}) {
  const periods = lotteryData?.periods || [];
  const [selectedPeriodKey, setSelectedPeriodKey] = useState(periods[0]?.periodKey || '');
  const [quickDigits, setQuickDigits] = useState('');

  // 載具設定表單
  const [carrierCode, setCarrierCode] = useState(preference?.carrierCode || '');
  const [carrierAlias, setCarrierAlias] = useState(preference?.carrierAlias || '我的手機條碼');
  const [donateCode, setDonateCode] = useState(preference?.donateCode || '');
  const [editingCarrier, setEditingCarrier] = useState(!preference?.carrierCode);
  const [savingPref, setSavingPref] = useState(false);
  const [prefFeedback, setPrefFeedback] = useState(null);

  useEffect(() => {
    if (preference?.carrierCode) {
      setCarrierCode(preference.carrierCode);
      setCarrierAlias(preference.carrierAlias || '我的手機條碼');
      setDonateCode(preference.donateCode || '');
      setEditingCarrier(false);
    }
  }, [preference]);

  useEffect(() => {
    if (periods.length > 0 && !periods.some((p) => p.periodKey === selectedPeriodKey)) {
      setSelectedPeriodKey(periods[0].periodKey);
    }
  }, [periods, selectedPeriodKey]);

  const activePeriod = useMemo(
    () => periods.find((p) => p.periodKey === selectedPeriodKey) || periods[0] || null,
    [periods, selectedPeriodKey]
  );

  const autoCheck = useMemo(
    () => checkAllTransactionsLottery(transactions, periods),
    [transactions, periods]
  );

  const quickResult = useMemo(
    () => (quickDigits.length === 3 && activePeriod ? quickCheckLast3Digits(quickDigits, activePeriod) : null),
    [quickDigits, activePeriod]
  );

  function normalizeCarrierInput(val) {
    let up = String(val || '').toUpperCase().replace(/[^0-9A-Z.+\-/]/g, '');
    if (up && !up.startsWith('/')) up = `/${up}`;
    return up.slice(0, 8);
  }

  async function handleSaveCarrier(e) {
    e.preventDefault();
    setPrefFeedback(null);
    const cleanCarrier = normalizeCarrierInput(carrierCode);
    const cleanDonate = String(donateCode || '').replace(/\D/g, '').slice(0, 7);

    if (cleanCarrier && !isValidTaiwanCarrierCode(cleanCarrier)) {
      setPrefFeedback({ type: 'error', text: '手機條碼格式錯誤：需為「/」開頭加上 7 碼大寫英數或 + - .' });
      return;
    }
    if (cleanDonate && !isValidTaiwanDonateCode(cleanDonate)) {
      setPrefFeedback({ type: 'error', text: '愛心碼需為 3～7 碼純數字' });
      return;
    }

    setSavingPref(true);
    try {
      const ok = await onSavePreference({
        carrierCode: cleanCarrier,
        carrierAlias: carrierAlias.trim().slice(0, 40) || '我的手機條碼',
        donateCode: cleanDonate
      });
      if (ok) {
        setCarrierCode(cleanCarrier);
        setDonateCode(cleanDonate);
        setEditingCarrier(false);
        setPrefFeedback({ type: 'success', text: '已儲存至雲端！結帳時點擊右上角條碼圖示即可秒亮出。' });
      }
    } finally {
      setSavingPref(false);
    }
  }

  const hasValidCarrier = isValidTaiwanCarrierCode(preference?.carrierCode || carrierCode);

  return (
    <div className="space-y-4">
      {/* 一、結帳用手機條碼載具卡片 */}
      <div className="glass-panel rounded-3xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Barcode className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-white">結帳手機條碼載具（Code 39）</h3>
              <p className="text-[11px] text-slate-400">超商、餐廳、量販結帳一鍵全螢幕亮出掃描</p>
            </div>
          </div>
          {hasValidCarrier && !editingCarrier && (
            <button
              type="button"
              onClick={() => setEditingCarrier(true)}
              className="rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-700"
            >
              編輯
            </button>
          )}
        </div>

        {hasValidCarrier && !editingCarrier ? (
          <div className="space-y-2.5">
            <CarrierBarcodeSvg
              code={preference?.carrierCode || carrierCode}
              height={74}
              label={preference?.carrierAlias || carrierAlias}
            />
            <button
              type="button"
              onClick={onOpenCheckoutBarcode}
              className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 active:scale-95"
            >
              <Maximize2 className="h-4 w-4" /> 全螢幕高亮顯示給店員掃描
            </button>
          </div>
        ) : (
          <form onSubmit={handleSaveCarrier} className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-slate-400">財政部手機條碼（8 碼）</label>
                <input
                  type="text"
                  value={carrierCode}
                  onChange={(e) => setCarrierCode(normalizeCarrierInput(e.target.value))}
                  placeholder="/AB12+CD"
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs uppercase text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-400">載具暱稱（選填）</label>
                <input
                  type="text"
                  maxLength={40}
                  value={carrierAlias}
                  onChange={(e) => setCarrierAlias(e.target.value)}
                  placeholder="我的手機條碼"
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="flex items-center gap-1 text-[11px] text-slate-400">
                <Heart className="h-3 w-3 text-rose-400" /> 愛心捐贈碼（選填，3～7 碼數字）
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={7}
                value={donateCode}
                onChange={(e) => setDonateCode(e.target.value.replace(/\D/g, '').slice(0, 7))}
                placeholder="例如：919（創世基金會）"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
              />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {POPULAR_DONATE_CODES.map((d) => (
                  <button
                    key={d.code}
                    type="button"
                    onClick={() => setDonateCode(d.code)}
                    className="rounded-lg bg-slate-900 px-2 py-1 text-[10px] text-slate-300 hover:bg-slate-800"
                  >
                    {d.name} ({d.code})
                  </button>
                ))}
              </div>
            </div>

            {isValidTaiwanCarrierCode(carrierCode) && (
              <CarrierBarcodeSvg code={carrierCode} height={60} label="即時條碼預覽" />
            )}

            <button
              type="submit"
              disabled={savingPref}
              className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
            >
              {savingPref ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              儲存載具至雲端帳號
            </button>
          </form>
        )}

        {prefFeedback && (
          <p className={`text-xs ${prefFeedback.type === 'error' ? 'text-rose-400' : 'text-emerald-300'}`}>
            {prefFeedback.text}
          </p>
        )}
      </div>

      {/* 二、帳本已掃描發票自動對獎結果 */}
      <div className="glass-panel rounded-3xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <Trophy className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-white">帳本發票全自動對獎</h3>
              <p className="text-[11px] text-slate-400">
                已掃描 {autoCheck.totalInvoices} 張發票 · {lotteryData?.source === 'mof_live' ? '財政部即時獎號' : '內建最新財政部獎號'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={refreshingLottery}
            onClick={onRefreshLottery}
            className="inline-flex items-center gap-1 rounded-xl bg-slate-800 px-2.5 py-1.5 text-[11px] text-emerald-300 hover:bg-slate-700"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshingLottery ? 'animate-spin' : ''}`} /> 更新獎號
          </button>
        </div>

        {/* 中獎摘要卡片 */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-amber-500/10 border border-amber-500/25 p-2.5">
            <p className="text-[10px] text-amber-200/80">中獎張數</p>
            <p className="mt-0.5 text-base font-bold text-amber-300 tabular-nums">{autoCheck.winners.length} 張</p>
            <p className="text-[10px] text-amber-200 tabular-nums">
              NT${autoCheck.totalPrizeAmount.toLocaleString('zh-TW')}
            </p>
          </div>
          <div className="rounded-2xl bg-sky-500/10 border border-sky-500/20 p-2.5">
            <p className="text-[10px] text-sky-200/80">待開獎</p>
            <p className="mt-0.5 text-base font-bold text-sky-300 tabular-nums">{autoCheck.notDrawnYet.length} 張</p>
            <p className="text-[10px] text-slate-400">單月 25 日開獎</p>
          </div>
          <div className="rounded-2xl bg-slate-900 p-2.5">
            <p className="text-[10px] text-slate-400">已對未中</p>
            <p className="mt-0.5 text-base font-bold text-slate-200 tabular-nums">{autoCheck.checkedNoWin.length} 張</p>
            <p className="text-[10px] text-slate-500">再接再厲</p>
          </div>
        </div>

        {/* 中獎清單 */}
        {autoCheck.winners.length > 0 && (
          <div className="space-y-2">
            {autoCheck.winners.map((w) => (
              <div
                key={w.tx.id}
                className="flex items-center justify-between rounded-2xl border border-amber-400/50 bg-gradient-to-r from-amber-500/20 to-emerald-500/15 p-3"
              >
                <div>
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-amber-300" />
                    <span className="font-mono text-sm font-bold text-white">{w.tx.invoiceNumber}</span>
                    <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-slate-950">
                      {w.prizeName}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-amber-100/90">
                    {w.periodLabel} · {w.tx.merchant}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-extrabold text-amber-300 tabular-nums">
                    +NT${w.prizeAmount.toLocaleString('zh-TW')}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 待開獎發票清單 */}
        {autoCheck.notDrawnYet.length > 0 && (
          <div className="rounded-2xl bg-slate-950/70 p-3 space-y-1.5">
            <p className="flex items-center gap-1 text-[11px] font-semibold text-sky-300">
              <Clock className="h-3.5 w-3.5" /> 等待開獎中的發票（最近 5 張）
            </p>
            {autoCheck.notDrawnYet.slice(0, 5).map((item) => (
              <div key={item.tx.id} className="flex items-center justify-between text-xs">
                <span className="font-mono text-slate-200">{item.tx.invoiceNumber}</span>
                <span className="text-[11px] text-slate-400">
                  {item.periodLabel} · 預計 {item.expectedDrawDate} 開獎
                </span>
              </div>
            ))}
          </div>
        )}

        {autoCheck.totalInvoices === 0 && (
          <p className="rounded-xl border border-dashed border-slate-800 p-3 text-center text-xs text-slate-400">
            帳本中尚無發票號碼。使用「電子發票雙 QR」或「傳統紙本發票 OCR」掃描後就會自動對獎！
          </p>
        )}
      </div>

      {/* 三、財政部各期開獎號碼與末三碼極速對獎機 */}
      {activePeriod && (
        <div className="glass-panel rounded-3xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">財政部統一發票獎號表</h3>
            {activePeriod.link && (
              <a
                href={activePeriod.link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-emerald-400 hover:text-emerald-300"
              >
                官方公告 <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>

          {/* 期別切換膠囊 */}
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {periods.slice(0, 6).map((p) => (
              <button
                key={p.periodKey}
                type="button"
                onClick={() => {
                  setSelectedPeriodKey(p.periodKey);
                  setQuickDigits('');
                }}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${
                  activePeriod.periodKey === p.periodKey
                    ? 'bg-emerald-500 text-slate-950 font-bold'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* 獎號明細 */}
          <div className="divide-y divide-slate-800/80 rounded-2xl bg-slate-950/90 px-3.5 py-2 text-xs">
            <div className="flex items-center justify-between py-2.5">
              <div>
                <p className="font-semibold text-amber-300">特別獎</p>
                <p className="text-[10px] text-slate-500">1,000 萬元</p>
              </div>
              <div className="text-base">
                <HighlightLast3 number={activePeriod.special} accent="text-amber-300" />
              </div>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <div>
                <p className="font-semibold text-sky-300">特獎</p>
                <p className="text-[10px] text-slate-500">200 萬元</p>
              </div>
              <div className="text-base">
                <HighlightLast3 number={activePeriod.grand} accent="text-sky-300" />
              </div>
            </div>
            <div className="flex items-start justify-between py-2.5">
              <div>
                <p className="font-semibold text-emerald-300">頭獎～六獎</p>
                <p className="text-[10px] text-slate-500">20 萬～200 元</p>
              </div>
              <div className="space-y-1 text-right text-base">
                {(activePeriod.first || []).map((num) => (
                  <div key={num}>
                    <HighlightLast3 number={num} accent="text-emerald-400" />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 紙本發票末三碼極速對獎機 */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">紙本發票末 3 碼極速對獎</span>
              {quickDigits && (
                <button
                  type="button"
                  onClick={() => setQuickDigits('')}
                  className="text-[11px] text-slate-400 hover:text-white"
                >
                  清除
                </button>
              )}
            </div>
            <input
              type="text"
              inputMode="numeric"
              maxLength={3}
              value={quickDigits}
              onChange={(e) => setQuickDigits(e.target.value.replace(/\D/g, '').slice(0, 3))}
              placeholder={`輸入 ${activePeriod.label} 發票末 3 碼（例如：${activePeriod.first?.[0]?.slice(-3) || '005'}）`}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-center font-mono text-lg font-bold tracking-[0.4em] text-white placeholder:text-xs placeholder:tracking-normal placeholder:font-normal placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
            {quickResult && (
              <div
                className={`flex items-start gap-2 rounded-xl p-3 text-xs ${
                  quickResult.status === 'won'
                    ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                    : quickResult.status === 'check_full'
                      ? 'bg-sky-500/20 text-sky-200 border border-sky-400/40'
                      : 'bg-slate-950 text-slate-400'
                }`}
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{quickResult.message}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
