import React, { useMemo, useState } from 'react';
import {
  Camera,
  CreditCard,
  Sparkles,
  Smartphone,
  CheckCircle2,
  Coins,
  ReceiptText,
  ArrowUpRight,
  ShieldCheck,
  Trophy,
  Barcode,
  Calendar
} from 'lucide-react';
import { LINE_PAY_STATUS_LABELS, checkAllTransactionsLottery } from '../../shared/parsers/index.js';
import GmailOneClickSyncCard from './GmailOneClickSyncCard.jsx';

function formatTwd(n) {
  return `NT$${Math.round(Number(n) || 0).toLocaleString('zh-TW')}`;
}

function formatMonthLabel(ym) {
  const [y, m] = ym.split('-');
  if (!y || !m) return ym;
  return `${y}/${Number(m)}月`;
}

export default function OverviewTab({
  user,
  transactions,
  lotteryData,
  preference,
  onNavigate,
  onOpenLottery,
  onOpenCheckoutBarcode,
  onSaveTransaction,
  onSignIn
}) {
  const [selectedMonth, setSelectedMonth] = useState('all');

  const availableMonths = useMemo(() => {
    const set = new Set();
    for (const tx of transactions) {
      const ym = String(tx.transactionDate || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ym)) set.add(ym);
    }
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [transactions]);

  const effectiveMonth = selectedMonth !== 'all' && !availableMonths.includes(selectedMonth) ? 'all' : selectedMonth;

  const scopedTransactions = useMemo(() => {
    if (effectiveMonth === 'all') return transactions;
    return transactions.filter((t) => String(t.transactionDate || '').startsWith(effectiveMonth));
  }, [transactions, effectiveMonth]);

  const lotterySummary = useMemo(
    () => checkAllTransactionsLottery(transactions, lotteryData?.periods || []),
    [transactions, lotteryData]
  );

  const stats = useMemo(() => {
    const valid = scopedTransactions.filter((t) => t.paymentStatus !== 'declined');
    const expenses = valid.filter((t) => t.type !== 'refund');
    const refunds = valid.filter((t) => t.type === 'refund');

    const totalExpense = expenses.reduce((s, t) => s + Number(t.twdAmount || t.amount || 0), 0);
    const totalRefund = refunds.reduce((s, t) => s + Number(t.twdAmount || t.amount || 0), 0);
    const netSpend = Math.max(0, totalExpense - totalRefund);

    const linePayTxs = expenses.filter((t) => t.isLinePay);
    const linePaySpend = linePayTxs.reduce((s, t) => s + Number(t.twdAmount || t.amount || 0), 0);
    const linePointsSaved = linePayTxs.reduce((s, t) => s + Number(t.linePointsUsed || 0), 0);

    const invoiceCount = valid.filter((t) => Boolean(t.invoiceNumber)).length;
    const reconciledCount = valid.filter((t) => Boolean(t.reconciled)).length;

    const byCategory = new Map();
    const byBank = new Map();

    for (const tx of expenses) {
      const amt = Number(tx.twdAmount || tx.amount || 0);
      const cat = tx.category || '其他消費';
      byCategory.set(cat, (byCategory.get(cat) || 0) + amt);

      if (tx.bankName && tx.bankName !== '電子發票 QR' && tx.bankName !== '傳統紙本發票') {
        const key = `${tx.bankName}${tx.cardLast4 ? ` (${tx.cardLast4})` : ''}`;
        byBank.set(key, (byBank.get(key) || 0) + amt);
      }
    }

    const topCategories = [...byCategory.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    const topBanks = [...byBank.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    return {
      netSpend,
      totalExpense,
      totalRefund,
      linePaySpend,
      linePayCount: linePayTxs.length,
      linePointsSaved,
      invoiceCount,
      reconciledCount,
      topCategories,
      topBanks
    };
  }, [scopedTransactions]);

  return (
    <div className="space-y-4">
      {/* 月份快速切換列（有跨月或紀錄時顯示） */}
      {availableMonths.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          <button
            type="button"
            onClick={() => setSelectedMonth('all')}
            className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition ${
              effectiveMonth === 'all'
                ? 'bg-emerald-500 text-slate-950'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            全部期間
          </button>
          {availableMonths.map((ym) => (
            <button
              key={ym}
              type="button"
              onClick={() => setSelectedMonth(ym)}
              className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                effectiveMonth === ym
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {formatMonthLabel(ym)}
            </button>
          ))}
        </div>
      )}

      {/* 主資產與本月消費卡片 */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-600 via-teal-700 to-slate-900 p-5 shadow-xl shadow-emerald-950/40">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium tracking-wide text-emerald-100/80">
              {effectiveMonth === 'all' ? '累計淨消費支出' : `${formatMonthLabel(effectiveMonth)} 淨消費支出`}
            </p>
            <h2 className="mt-1 text-3xl font-bold tracking-tight text-white tabular-nums">
              {formatTwd(stats.netSpend)}
            </h2>
            <p className="mt-1 text-xs text-emerald-100/80">
              共 {scopedTransactions.length} 筆紀錄
              {stats.totalRefund > 0 ? ` · 含刷退 ${formatTwd(stats.totalRefund)}` : ''}
            </p>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-200" />
              38 家台灣銀行支援
            </span>
            {stats.reconciledCount > 0 && (
              <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-emerald-400/20 px-2.5 py-0.5 text-[11px] text-emerald-100">
                <CheckCircle2 className="h-3 w-3" />
                已自動去重配對 {stats.reconciledCount} 筆
              </span>
            )}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2.5">
          <div className="rounded-2xl bg-slate-950/35 p-3 backdrop-blur">
            <div className="flex items-center gap-1.5 text-[11px] text-emerald-200">
              <Coins className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">LINE Pay</span>
            </div>
            <div className="mt-1 text-sm font-semibold text-white tabular-nums">
              {formatTwd(stats.linePaySpend)}
            </div>
            <div className="text-[10px] text-emerald-200/80">
              折抵 {stats.linePointsSaved} 點
            </div>
          </div>
          <div className="rounded-2xl bg-slate-950/35 p-3 backdrop-blur">
            <div className="flex items-center gap-1.5 text-[11px] text-sky-200">
              <ReceiptText className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">掃描發票</span>
            </div>
            <div className="mt-1 text-sm font-semibold text-white tabular-nums">
              {stats.invoiceCount} 張
            </div>
            <div className="text-[10px] text-sky-200/80">
              QR + 傳統紙本
            </div>
          </div>
          <div className="rounded-2xl bg-slate-950/35 p-3 backdrop-blur">
            <div className="flex items-center gap-1.5 text-[11px] text-amber-200">
              <CreditCard className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">偵測銀行</span>
            </div>
            <div className="mt-1 text-sm font-semibold text-white tabular-nums">
              {stats.topBanks.length} 張卡
            </div>
            <div className="text-[10px] text-amber-200/80">
              免網銀密碼
            </div>
          </div>
        </div>
      </div>

      {/* 一鍵自動同步 Gmail 刷卡明細 */}
      {onSaveTransaction && (
        <GmailOneClickSyncCard onSaveTransaction={onSaveTransaction} />
      )}

      {/* 訪客提示條（未登入也可立即體驗所有掃描與解析功能，儲存時再登入） */}
      {!user && (
        <div className="glass-panel flex items-center justify-between gap-3 rounded-2xl p-4">
          <div className="text-xs leading-relaxed text-slate-300">
            <p className="font-semibold text-white">立即免登入體驗掃描與解析</p>
            <p className="mt-0.5 text-slate-400">
              登入 Google 帳號即可同步個人雲端帳本，並啟用 iPhone 捷徑背景自動記帳。
            </p>
          </div>
          <button
            type="button"
            onClick={onSignIn}
            className="shrink-0 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 active:scale-95"
          >
            Google 登入
          </button>
        </div>
      )}

      {/* 三大核心快捷入口 */}
      <div className="grid grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => onNavigate('scan')}
          className="glass-panel flex flex-col items-center justify-center gap-1.5 rounded-2xl px-2 py-3.5 text-center transition hover:border-emerald-500/40 active:scale-95"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <Camera className="h-5 w-5" />
          </span>
          <span className="whitespace-nowrap text-xs font-semibold text-white">相機掃發票</span>
          <span className="whitespace-nowrap text-[10px] text-slate-400">雙 QR ＋紙本</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('detect')}
          className="glass-panel flex flex-col items-center justify-center gap-1.5 rounded-2xl px-2 py-3.5 text-center transition hover:border-sky-500/40 active:scale-95"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
            <Sparkles className="h-5 w-5" />
          </span>
          <span className="whitespace-nowrap text-xs font-semibold text-white">銀行／LINE</span>
          <span className="whitespace-nowrap text-[10px] text-slate-400">簡訊／通知解析</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('shortcuts')}
          className="glass-panel flex flex-col items-center justify-center gap-1.5 rounded-2xl px-2 py-3.5 text-center transition hover:border-violet-500/40 active:scale-95"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400">
            <Smartphone className="h-5 w-5" />
          </span>
          <span className="whitespace-nowrap text-xs font-semibold text-white">iPhone 自動化</span>
          <span className="whitespace-nowrap text-[10px] text-slate-400">簡訊與刷卡捷徑</span>
        </button>
      </div>

      {/* 發票自動對獎 ＋ 結帳手機載具快捷雙卡 */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={onOpenLottery}
          className="glass-panel flex items-center gap-2.5 rounded-2xl p-3.5 text-left transition hover:border-amber-400/40 active:scale-95"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
            <Trophy className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white">發票自動對獎</p>
            <p className="truncate text-[10px] text-amber-300">
              {lotterySummary.winners.length > 0
                ? `中 ${lotterySummary.winners.length} 張 · NT$${lotterySummary.totalPrizeAmount.toLocaleString('zh-TW')}`
                : lotteryData?.periods?.[0]?.label
                  ? `最新 ${lotteryData.periods[0].label}`
                  : '對獎與末三碼速查'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenCheckoutBarcode}
          className="glass-panel flex items-center gap-2.5 rounded-2xl p-3.5 text-left transition hover:border-emerald-400/40 active:scale-95"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <Barcode className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white">結帳手機載具</p>
            <p className="truncate font-mono text-[10px] text-emerald-300">
              {preference?.carrierCode ? preference.carrierCode : '點此設定條碼'}
            </p>
          </div>
        </button>
      </div>

      {/* 銀行信用卡與 LINE Pay 消費分佈 */}
      <div className="glass-panel rounded-2xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">信用卡與付款工具統計</h3>
          <button
            type="button"
            onClick={() => onNavigate('records')}
            className="inline-flex items-center gap-0.5 text-xs text-emerald-400 hover:text-emerald-300"
          >
            全部明細 <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {stats.topBanks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700/70 p-4 text-center text-xs text-slate-400">
            尚無消費紀錄。試試點擊上方「相機掃發票」或「銀行／LINE Pay」測試一筆交易！
          </div>
        ) : (
          <div className="space-y-3">
            {stats.topBanks.map(([bankLabel, amt]) => {
              const pct = stats.totalExpense > 0 ? Math.min(100, Math.round((amt / stats.totalExpense) * 100)) : 0;
              return (
                <div key={bankLabel}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-200">{bankLabel}</span>
                    <span className="font-semibold text-white tabular-nums">
                      {formatTwd(amt)} <span className="font-normal text-slate-400">({pct}%)</span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400"
                      style={{ width: `${Math.max(6, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 消費分類統計 */}
      {stats.topCategories.length > 0 && (
        <div className="glass-panel rounded-2xl p-4">
          <h3 className="mb-3 text-sm font-semibold text-white">消費分類佔比</h3>
          <div className="space-y-2.5">
            {stats.topCategories.map(([cat, amt]) => {
              const pct = stats.totalExpense > 0 ? Math.min(100, Math.round((amt / stats.totalExpense) * 100)) : 0;
              return (
                <div key={cat} className="rounded-xl bg-slate-900/75 p-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-200">{cat}</span>
                    <span className="font-semibold text-white tabular-nums">
                      {formatTwd(amt)} <span className="font-normal text-slate-400">({pct}%)</span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400"
                      style={{ width: `${Math.max(5, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 最近 5 筆動態 */}
      {scopedTransactions.length > 0 && (
        <div className="glass-panel rounded-2xl p-4">
          <h3 className="mb-3 text-sm font-semibold text-white">最新偵測紀錄</h3>
          <div className="divide-y divide-slate-800/80">
            {scopedTransactions.slice(0, 5).map((tx) => (
              <div key={tx.id} className="flex items-center justify-between py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0 pr-3">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-sm font-medium text-white">{tx.merchant}</p>
                    {tx.isLinePay && (
                      <span className="shrink-0 rounded bg-[#06C755]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#06C755]">
                        LINE Pay
                      </span>
                    )}
                    {tx.reconciled && (
                      <span className="shrink-0 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">
                        已配對
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-slate-400">
                    {tx.bankName || tx.category}
                    {tx.cardLast4 ? ` · 末四碼 ${tx.cardLast4}` : ''}
                    {tx.invoiceNumber ? ` · ${tx.invoiceNumber}` : ''}
                    {tx.isLinePay && tx.linePayStatus && tx.linePayStatus !== 'none'
                      ? ` · ${LINE_PAY_STATUS_LABELS[tx.linePayStatus] || ''}`
                      : ''}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p
                    className={`text-sm font-semibold tabular-nums ${
                      tx.type === 'refund'
                        ? 'text-emerald-400'
                        : tx.paymentStatus === 'declined'
                          ? 'text-rose-400 line-through'
                          : 'text-white'
                    }`}
                  >
                    {tx.type === 'refund' ? '+' : '-'}
                    {formatTwd(tx.twdAmount || tx.amount)}
                  </p>
                  <p className="text-[10px] text-slate-500">{String(tx.transactionDate || '').slice(0, 10)}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
