import React, { useMemo, useState } from 'react';
import {
  Search,
  Trash2,
  Download,
  Plus,
  CheckCircle2,
  ReceiptText,
  CreditCard,
  Coins,
  Pencil,
  Check,
  Sparkles,
  X
} from 'lucide-react';
import { LINE_PAY_STATUS_LABELS, TAIWAN_BANKS } from '../../shared/parsers/index.js';

const CHANNEL_LABELS = {
  apple_pay: 'Apple Pay',
  bank_sms: '銀行簡訊',
  bank_email: '銀行 Email',
  line_pay: 'LINE Pay',
  qr_invoice: 'QR 發票',
  traditional_invoice: '傳統發票',
  manual: '手動記帳'
};

const CATEGORIES = [
  '餐飲美食',
  '超商量販',
  '交通出行',
  '網購電商',
  '娛樂訂閱',
  '生活繳費',
  '醫療保健',
  '旅遊住宿',
  '其他消費'
];

export default function TransactionsTab({
  transactions,
  onDeleteTransaction,
  onUpdateTransaction,
  onSaveTransaction
}) {
  const [filter, setFilter] = useState('all'); // all | card | linepay | invoice | reconciled
  const [query, setQuery] = useState('');
  const [showManual, setShowManual] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [clearingTests, setClearingTests] = useState(false);
  const [manualForm, setManualForm] = useState({
    merchant: '',
    amount: '',
    category: '餐飲美食',
    bankName: '玉山銀行',
    cardLast4: '',
    isLinePay: false,
    linePointsUsed: 0,
    transactionDate: new Date().toISOString().slice(0, 10),
    note: ''
  });

  const testRecords = useMemo(
    () => transactions.filter((t) => String(t.merchant || '').includes('測試門市')),
    [transactions]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (filter === 'card' && !['apple_pay', 'bank_sms', 'bank_email'].includes(tx.sourceChannel)) return false;
      if (filter === 'linepay' && !tx.isLinePay) return false;
      if (filter === 'invoice' && !tx.invoiceNumber) return false;
      if (filter === 'reconciled' && !tx.reconciled) return false;
      if (!q) return true;
      return (
        String(tx.merchant || '').toLowerCase().includes(q) ||
        String(tx.bankName || '').toLowerCase().includes(q) ||
        String(tx.invoiceNumber || '').toLowerCase().includes(q) ||
        String(tx.category || '').toLowerCase().includes(q) ||
        String(tx.cardLast4 || '').includes(q) ||
        String(tx.note || '').toLowerCase().includes(q)
      );
    });
  }, [transactions, filter, query]);

  function startEdit(tx) {
    setEditingId(tx.id);
    setEditForm({
      merchant: tx.merchant || '',
      amount: String(tx.twdAmount || tx.amount || ''),
      category: tx.category || '其他消費',
      bankName: tx.bankName || '現金',
      cardLast4: tx.cardLast4 || '',
      isLinePay: Boolean(tx.isLinePay),
      linePointsUsed: Number(tx.linePointsUsed || 0),
      transactionDate: String(tx.transactionDate || new Date().toISOString()).slice(0, 10),
      note: tx.note || ''
    });
  }

  async function handleEditSubmit(e) {
    e.preventDefault();
    if (!editingId || !editForm || !onUpdateTransaction) return;
    const amt = Number(editForm.amount);
    if (!editForm.merchant.trim() || !Number.isFinite(amt) || amt < 0) return;

    setSavingEdit(true);
    try {
      const bankObj = TAIWAN_BANKS.find((b) => b.name === editForm.bankName);
      await onUpdateTransaction(editingId, {
        merchant: editForm.merchant.trim(),
        amount: amt,
        twdAmount: amt,
        category: editForm.category,
        bankCode: bankObj?.code || '',
        bankName: editForm.bankName,
        cardLast4: editForm.cardLast4.replace(/\D/g, '').slice(0, 4),
        isLinePay: editForm.isLinePay,
        linePointsUsed: editForm.isLinePay ? Math.max(0, Number(editForm.linePointsUsed) || 0) : 0,
        transactionDate: `${editForm.transactionDate}T12:00:00+08:00`,
        note: editForm.note.trim()
      });
      setEditingId(null);
      setEditForm(null);
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleClearTestRecords() {
    if (testRecords.length === 0) return;
    setClearingTests(true);
    try {
      for (const tx of testRecords) {
        await onDeleteTransaction(tx.id);
      }
    } finally {
      setClearingTests(false);
    }
  }

  function exportCsv() {
    const headers = ['日期', '商家', '分類', '金額(TWD)', '原幣金額', '幣別', '銀行/工具', '末四碼', 'LINE Pay狀態', '點數折抵', '發票號碼', '賣方統編', '來源', '已配對', '備註'];
    const rows = filtered.map((t) => [
      String(t.transactionDate || '').slice(0, 16),
      t.merchant || '',
      t.category || '',
      t.twdAmount || t.amount || 0,
      t.amount || 0,
      t.currency || 'TWD',
      t.bankName || '',
      t.cardLast4 || '',
      LINE_PAY_STATUS_LABELS[t.linePayStatus] || '',
      t.linePointsUsed || 0,
      t.invoiceNumber || '',
      t.sellerTaxId || '',
      CHANNEL_LABELS[t.sourceChannel] || t.sourceChannel || '',
      t.reconciled ? '是' : '否',
      t.note || ''
    ]);
    const csv =
      '\uFEFF' +
      [headers, ...rows]
        .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tw-smart-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleManualSubmit(e) {
    e.preventDefault();
    const amt = Number(manualForm.amount);
    if (!manualForm.merchant.trim() || !Number.isFinite(amt) || amt <= 0) return;
    const pts = manualForm.isLinePay ? Math.max(0, Number(manualForm.linePointsUsed) || 0) : 0;
    const bankObj = TAIWAN_BANKS.find((b) => b.name === manualForm.bankName);
    const lpStatus = !manualForm.isLinePay
      ? 'none'
      : pts >= amt
        ? 'paid_points_only'
        : pts > 0
          ? 'paid_mixed_points'
          : 'paid_credit_card';

    await onSaveTransaction({
      amount: amt,
      currency: 'TWD',
      twdAmount: amt,
      type: 'expense',
      merchant: manualForm.merchant.trim(),
      category: manualForm.category,
      transactionDate: `${manualForm.transactionDate}T12:00:00+08:00`,
      sourceChannel: 'manual',
      paymentStatus: lpStatus === 'paid_points_only' ? 'points_only' : 'approved',
      bankCode: bankObj?.code || '',
      bankName: manualForm.bankName,
      cardLast4: manualForm.cardLast4.trim().slice(0, 4),
      isLinePay: manualForm.isLinePay,
      linePayStatus: lpStatus,
      linePointsUsed: pts,
      cardPaidAmount: Math.max(0, amt - pts),
      invoiceNumber: '',
      invoiceType: 'none',
      sellerTaxId: '',
      invoiceItems: [],
      reconciled: false,
      note: manualForm.note.trim()
    });
    setShowManual(false);
    setManualForm({ ...manualForm, merchant: '', amount: '', note: '', linePointsUsed: 0 });
  }

  return (
    <div className="space-y-3.5">
      {/* 搜尋與動作列 */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜尋商店、銀行、末四碼、分類、備註..."
            className="w-full rounded-2xl border border-slate-800 bg-slate-900 py-2.5 pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => setShowManual((v) => !v)}
          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-2xl bg-emerald-500 px-3 py-2.5 text-xs font-bold text-slate-950"
        >
          <Plus className="h-4 w-4" /> 新增
        </button>
        <button
          type="button"
          onClick={exportCsv}
          title="匯出 CSV"
          className="inline-flex shrink-0 items-center justify-center rounded-2xl bg-slate-800 p-2.5 text-slate-200 hover:bg-slate-700"
        >
          <Download className="h-4 w-4" />
        </button>
      </div>

      {/* 快速篩選膠囊 */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {[
          ['all', '全部'],
          ['card', '銀行信用卡'],
          ['linepay', 'LINE Pay'],
          ['invoice', '含發票'],
          ['reconciled', '已配對去重']
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition ${
              filter === id
                ? 'bg-emerald-500 text-slate-950 font-semibold'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 測試資料快速清除提示 */}
      {testRecords.length > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-[11px] text-amber-200">
          <span className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            偵測到 {testRecords.length} 筆「模擬測試」紀錄
          </span>
          <button
            type="button"
            disabled={clearingTests}
            onClick={handleClearTestRecords}
            className="shrink-0 rounded-xl bg-amber-400/20 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-400/30 disabled:opacity-50"
          >
            {clearingTests ? '清除中…' : '一鍵清除'}
          </button>
        </div>
      )}

      {/* 手動補記表單 */}
      {showManual && (
        <form onSubmit={handleManualSubmit} className="glass-panel rounded-3xl border border-emerald-500/30 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-white">手動新增記帳</h4>
            <button type="button" onClick={() => setShowManual(false)} className="text-slate-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              required
              placeholder="商店名稱（如：星巴克）"
              value={manualForm.merchant}
              onChange={(e) => setManualForm({ ...manualForm, merchant: e.target.value })}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <input
              type="number"
              required
              min="1"
              placeholder="消費金額 (TWD)"
              value={manualForm.amount}
              onChange={(e) => setManualForm({ ...manualForm, amount: e.target.value })}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <select
              value={manualForm.category}
              onChange={(e) => setManualForm({ ...manualForm, category: e.target.value })}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <input
              type="date"
              value={manualForm.transactionDate}
              onChange={(e) => setManualForm({ ...manualForm, transactionDate: e.target.value })}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <select
              value={manualForm.bankName}
              onChange={(e) => setManualForm({ ...manualForm, bankName: e.target.value })}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            >
              <option value="現金">現金</option>
              {TAIWAN_BANKS.map((b) => (
                <option key={b.code} value={b.name}>{b.name}</option>
              ))}
            </select>
            <input
              type="text"
              maxLength={4}
              placeholder="卡號末四碼（選填）"
              value={manualForm.cardLast4}
              onChange={(e) => setManualForm({ ...manualForm, cardLast4: e.target.value.replace(/\D/g, '') })}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
          </div>
          <input
            type="text"
            placeholder="備註（選填）"
            value={manualForm.note}
            onChange={(e) => setManualForm({ ...manualForm, note: e.target.value })}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          />
          <div className="flex items-center justify-between gap-2 text-xs">
            <label className="inline-flex items-center gap-2 text-slate-200">
              <input
                type="checkbox"
                checked={manualForm.isLinePay}
                onChange={(e) => setManualForm({ ...manualForm, isLinePay: e.target.checked })}
                className="accent-emerald-500"
              />
              透過 LINE Pay 付款
            </label>
            {manualForm.isLinePay && (
              <input
                type="number"
                min="0"
                placeholder="折抵點數"
                value={manualForm.linePointsUsed}
                onChange={(e) => setManualForm({ ...manualForm, linePointsUsed: e.target.value })}
                className="w-28 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              />
            )}
          </div>
          <button
            type="submit"
            className="w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950"
          >
            確認儲存
          </button>
        </form>
      )}

      {/* 明細卡片列表 */}
      {filtered.length === 0 ? (
        <div className="glass-panel rounded-3xl p-8 text-center text-xs text-slate-400">
          目前沒有符合條件的帳目紀錄。
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((tx) => (
            <div key={tx.id} className="glass-panel rounded-2xl p-3.5">
              {editingId === tx.id && editForm ? (
                <form onSubmit={handleEditSubmit} className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-emerald-300">編輯帳目明細</span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        setEditForm(null);
                      }}
                      className="text-slate-400 hover:text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={editForm.merchant}
                      onChange={(e) => setEditForm({ ...editForm, merchant: e.target.value })}
                      placeholder="商店名稱"
                      className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                    />
                    <input
                      type="number"
                      required
                      min="0"
                      value={editForm.amount}
                      onChange={(e) => setEditForm({ ...editForm, amount: e.target.value })}
                      placeholder="金額 (TWD)"
                      className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                    />
                    <select
                      value={editForm.category}
                      onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
                      className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    <input
                      type="date"
                      value={editForm.transactionDate}
                      onChange={(e) => setEditForm({ ...editForm, transactionDate: e.target.value })}
                      className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                    />
                    <select
                      value={editForm.bankName}
                      onChange={(e) => setEditForm({ ...editForm, bankName: e.target.value })}
                      className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="現金">現金</option>
                      {!TAIWAN_BANKS.some((b) => b.name === editForm.bankName) && editForm.bankName !== '現金' && (
                        <option value={editForm.bankName}>{editForm.bankName}</option>
                      )}
                      {TAIWAN_BANKS.map((b) => (
                        <option key={b.code} value={b.name}>{b.name}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      maxLength={4}
                      value={editForm.cardLast4}
                      onChange={(e) => setEditForm({ ...editForm, cardLast4: e.target.value.replace(/\D/g, '') })}
                      placeholder="末四碼"
                      className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                  <input
                    type="text"
                    value={editForm.note}
                    onChange={(e) => setEditForm({ ...editForm, note: e.target.value })}
                    placeholder="備註"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                  />
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <label className="inline-flex items-center gap-2 text-slate-200">
                      <input
                        type="checkbox"
                        checked={editForm.isLinePay}
                        onChange={(e) => setEditForm({ ...editForm, isLinePay: e.target.checked })}
                        className="accent-emerald-500"
                      />
                      LINE Pay
                    </label>
                    {editForm.isLinePay && (
                      <input
                        type="number"
                        min="0"
                        value={editForm.linePointsUsed}
                        onChange={(e) => setEditForm({ ...editForm, linePointsUsed: e.target.value })}
                        placeholder="折抵點數"
                        className="w-24 rounded-xl border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
                      />
                    )}
                    <button
                      type="submit"
                      disabled={savingEdit}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 disabled:opacity-60"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {savingEdit ? '儲存中…' : '儲存變更'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-semibold text-white">{tx.merchant}</span>
                      {tx.category && (
                        <span className="rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] text-slate-300">
                          {tx.category}
                        </span>
                      )}
                      {tx.isLinePay && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-[#06C755]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#06C755]">
                          <Coins className="h-2.5 w-2.5" /> LINE Pay
                        </span>
                      )}
                      {tx.reconciled && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">
                          <CheckCircle2 className="h-2.5 w-2.5" /> 已配對
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
                        {CHANNEL_LABELS[tx.sourceChannel] || tx.sourceChannel}
                      </span>
                      {tx.bankName && (
                        <span className="inline-flex items-center gap-1">
                          <CreditCard className="h-3 w-3 text-sky-400" />
                          {tx.bankName}{tx.cardLast4 ? ` (${tx.cardLast4})` : ''}
                        </span>
                      )}
                      {tx.invoiceNumber && (
                        <span className="inline-flex items-center gap-1 font-mono text-emerald-300">
                          <ReceiptText className="h-3 w-3" /> {tx.invoiceNumber}
                        </span>
                      )}
                    </div>

                    {tx.isLinePay && tx.linePayStatus && tx.linePayStatus !== 'none' && (
                      <p className="text-[11px] text-[#06C755]">
                        {LINE_PAY_STATUS_LABELS[tx.linePayStatus]}
                        {tx.linePointsUsed > 0 ? ` · 點數折抵 ${tx.linePointsUsed} 點` : ''}
                        {tx.cardPaidAmount > 0 ? ` · 實付 NT$${tx.cardPaidAmount}` : ''}
                      </p>
                    )}

                    {Array.isArray(tx.invoiceItems) && tx.invoiceItems.length > 0 && (
                      <p className="text-[11px] text-slate-400">
                        品項：{tx.invoiceItems.map((i) => `${i.name}×${i.quantity}`).join('、')}
                      </p>
                    )}

                    {tx.note && (
                      <p className="text-[11px] text-slate-500">備註：{tx.note}</p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span
                      className={`text-sm font-bold tabular-nums ${
                        tx.type === 'refund'
                          ? 'text-emerald-400'
                          : tx.paymentStatus === 'declined'
                            ? 'text-rose-400 line-through'
                            : 'text-white'
                      }`}
                    >
                      {tx.type === 'refund' ? '+' : '-'}NT${Math.round(tx.twdAmount || tx.amount || 0).toLocaleString('zh-TW')}
                    </span>
                    <span className="text-[10px] text-slate-500">{String(tx.transactionDate || '').slice(0, 10)}</span>
                    <div className="mt-1 flex items-center gap-1">
                      {onUpdateTransaction && (
                        <button
                          type="button"
                          onClick={() => startEdit(tx)}
                          className="rounded-lg p-1 text-slate-400 hover:bg-sky-500/15 hover:text-sky-300"
                          aria-label="編輯紀錄"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteTransaction(tx.id)}
                        className="rounded-lg p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
                        aria-label="刪除紀錄"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
