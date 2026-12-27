import React, { useMemo, useState } from 'react';
import {
  CreditCard,
  ShieldAlert,
  CheckCircle2,
  Coins,
  Search,
  Save,
  Loader2,
  Sparkles,
  Building2
} from 'lucide-react';
import {
  TAIWAN_BANKS,
  LINE_PAY_STATUS_LABELS,
  parseAnyInput
} from '../../shared/parsers/index.js';

const TAIWAN_TEST_SAMPLES = [
  {
    label: '玉山銀行刷卡',
    tag: '信用卡',
    sender: '玉山銀行',
    text: '【玉山銀行】您卡號末四碼8821於12/26 12:35在星巴克信義門市消費新台幣155元，交易已核准。'
  },
  {
    label: '國泰 CUBE + LINE Pay',
    tag: 'LINE Pay 綁卡',
    sender: '國泰世華',
    text: '國泰世華CUBE卡末四碼3309於2026/12/26 19:10於LINEPAY*壽司郎台北館前店刷卡NT$640元。'
  },
  {
    label: 'LINE Pay 點數混合',
    tag: '點數＋信用卡',
    sender: 'LINE Pay',
    text: 'LINE Pay 付款完成通知\n商店名稱：全聯福利中心\n付款總金額：NT$520\n使用 LINE POINTS 折抵：70 點\n信用卡實付：NT$450（中國信託 末四碼 7712）\n交易時間：2026/12/26 20:15'
  },
  {
    label: 'LINE POINTS 全折抵',
    tag: '0元實付',
    sender: 'LINE Pay',
    text: 'LINE Pay 付款成功！商店：7-ELEVEN，付款總金額 NT$89，LINE POINTS 折抵 89 點，信用卡實付 NT$0。'
  },
  {
    label: 'iPASS MONEY 餘額',
    tag: '電支餘額',
    sender: 'LINE Pay',
    text: 'LINE Pay 通知：您於 50嵐忠孝店 完成付款，交易金額 NT$65，付款方式：iPASS MONEY 帳戶餘額扣款 65 元。'
  },
  {
    label: '台新外幣刷卡',
    tag: '日幣外幣',
    sender: '台新銀行',
    text: '台新銀行通知：貴戶卡號末四碼5501於2026/12/26於DONKI SHIBUYA消費JPY 8,500元，授權成功。'
  },
  {
    label: '富邦刷退取消',
    tag: '退款沖正',
    sender: '台北富邦',
    text: '台北富邦銀行：卡號後四碼1042於momo購物網取消交易刷退新台幣1,290元。'
  },
  {
    label: 'OTP 驗證碼攔截',
    tag: '安全過濾',
    sender: '永豐銀行',
    text: '永豐銀行3D安全驗證碼：849201，有效時間5分鐘，切勿告知他人以防詐騙（消費金額NT$3,200）。'
  }
];

export default function SmartDetectTab({ onSaveTransaction }) {
  const [rawText, setRawText] = useState(TAIWAN_TEST_SAMPLES[2].text);
  const [sender, setSender] = useState(TAIWAN_TEST_SAMPLES[2].sender);
  const [bankQuery, setBankQuery] = useState('');
  const [showBanks, setShowBanks] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState(null);

  const parsed = useMemo(() => {
    if (!rawText.trim()) return null;
    return parseAnyInput({ text: rawText, sender, mode: 'auto' });
  }, [rawText, sender]);

  const filteredBanks = useMemo(() => {
    const q = bankQuery.trim().toLowerCase();
    if (!q) return TAIWAN_BANKS;
    return TAIWAN_BANKS.filter(
      (b) =>
        b.code.toLowerCase().includes(q) ||
        b.name.toLowerCase().includes(q) ||
        b.aliases.some((a) => a.toLowerCase().includes(q))
    );
  }, [bankQuery]);

  async function handleSaveParsed() {
    if (!parsed?.ok || !parsed.transaction) return;
    setSaving(true);
    setSaveFeedback(null);
    try {
      const res = await onSaveTransaction(parsed.transaction);
      if (res?.ok) {
        setSaveFeedback({
          type: 'success',
          text: res.reconciled
            ? `已自動配對合併！${res.message || ''}`
            : res.skipped
              ? `已略過重複紀錄：${res.message || ''}`
              : `已成功寫入雲端帳本：${parsed.transaction.bankName} · ${parsed.transaction.merchant}`
        });
      }
    } finally {
      setSaving(false);
    }
  }

  const tx = parsed?.ok ? parsed.transaction : null;

  return (
    <div className="space-y-4">
      {/* 智慧文字解析輸入區 */}
      <div className="glass-panel rounded-3xl p-4 space-y-3">
        <div>
          <h3 className="text-sm font-semibold text-white">全台灣銀行信用卡 ＋ LINE Pay 智慧偵測</h3>
          <p className="mt-0.5 text-[11px] text-slate-400">
            貼上銀行刷卡簡訊、Email 或 LINE Pay 通知內容立即測試，或點擊下方台灣實測範例。
          </p>
        </div>

        {/* 8 組台灣實測範例 */}
        <div className="flex flex-wrap gap-1.5">
          {TAIWAN_TEST_SAMPLES.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => {
                setSender(s.sender);
                setRawText(s.text);
                setSaveFeedback(null);
              }}
              className="rounded-xl border border-slate-700/80 bg-slate-900/90 px-2.5 py-1.5 text-[11px] text-slate-200 transition hover:border-emerald-500/50 hover:text-emerald-300"
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="space-y-2">
          <input
            type="text"
            value={sender}
            onChange={(e) => setSender(e.target.value)}
            placeholder="寄件者／銀行名稱（選填，例如：玉山銀行、LINE Pay）"
            className="w-full rounded-xl border border-slate-700/80 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
          <textarea
            rows={4}
            value={rawText}
            onChange={(e) => {
              setRawText(e.target.value);
              setSaveFeedback(null);
            }}
            placeholder="貼上銀行刷卡簡訊、Email 通知，或 LINE Pay 付款明細文字..."
            className="w-full rounded-xl border border-slate-700/80 bg-slate-950 p-3 text-xs leading-relaxed text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>
      </div>

      {/* 即時解析結果預覽 */}
      {parsed && !parsed.ok && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-200">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
          <div>
            <p className="font-semibold text-amber-100">已安全攔截／略過此訊息</p>
            <p className="mt-1 leading-relaxed text-amber-200/90">{parsed.reason}</p>
          </div>
        </div>
      )}

      {tx && (
        <div className="glass-panel rounded-3xl border border-emerald-500/30 p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-lg bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold text-sky-300">
                  <CreditCard className="h-3 w-3" />
                  {tx.bankCode ? `[${tx.bankCode}] ` : ''}{tx.bankName}
                  {tx.cardLast4 ? ` · ${tx.cardLast4}` : ''}
                </span>
                {tx.isLinePay && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-[#06C755]/20 px-2 py-0.5 text-[11px] font-semibold text-[#06C755]">
                    <Coins className="h-3 w-3" />
                    {LINE_PAY_STATUS_LABELS[tx.linePayStatus] || 'LINE Pay'}
                  </span>
                )}
                <span
                  className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                    tx.paymentStatus === 'declined'
                      ? 'bg-rose-500/20 text-rose-300'
                      : tx.type === 'refund'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {tx.paymentStatus === 'declined' ? '刷卡失敗' : tx.type === 'refund' ? '刷退／退款' : tx.category}
                </span>
              </div>
              <h4 className="mt-2 text-base font-bold text-white">{tx.merchant}</h4>
            </div>
            <div className="text-right">
              <p className="text-lg font-bold text-white tabular-nums">
                {tx.currency} {tx.amount.toLocaleString('zh-TW')}
              </p>
              {tx.currency !== 'TWD' && (
                <p className="text-[11px] text-slate-400 tabular-nums">約 NT${tx.twdAmount.toLocaleString('zh-TW')}</p>
              )}
            </div>
          </div>

          {/* LINE Pay 付款拆解面板 */}
          {tx.isLinePay && (
            <div className="grid grid-cols-3 gap-2 rounded-2xl bg-[#06C755]/10 border border-[#06C755]/25 p-3 text-center">
              <div>
                <p className="text-[10px] text-slate-400">訂單總額</p>
                <p className="mt-0.5 text-xs font-bold text-white tabular-nums">NT${tx.amount}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-400">LINE POINTS 折抵</p>
                <p className="mt-0.5 text-xs font-bold text-[#06C755] tabular-nums">-{tx.linePointsUsed} 點</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-400">卡片／帳戶實付</p>
                <p className="mt-0.5 text-xs font-bold text-white tabular-nums">
                  NT${tx.linePayStatus === 'paid_ipass_money' ? Math.max(0, tx.amount - tx.linePointsUsed) : tx.cardPaidAmount}
                </p>
              </div>
            </div>
          )}

          {tx.note && <p className="text-xs text-slate-400">{tx.note}</p>}

          <button
            type="button"
            disabled={saving}
            onClick={handleSaveParsed}
            className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 py-3 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            寫入雲端帳本（自動防重複與配對）
          </button>

          {saveFeedback && (
            <div className="flex items-center gap-2 rounded-xl bg-emerald-500/15 p-3 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{saveFeedback.text}</span>
            </div>
          )}
        </div>
      )}

      {/* 台灣 38 家銀行與發卡機構完整目錄 */}
      <div className="glass-panel rounded-3xl p-4">
        <button
          type="button"
          onClick={() => setShowBanks((v) => !v)}
          className="flex w-full items-center justify-between text-left"
        >
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-emerald-400" />
            <span className="text-sm font-semibold text-white">
              已內建支援台灣全部 {TAIWAN_BANKS.length} 家銀行與發卡機構
            </span>
          </div>
          <span className="text-xs text-emerald-400">{showBanks ? '收合' : '展開搜尋'}</span>
        </button>

        {showBanks && (
          <div className="mt-3 space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
              <input
                type="text"
                value={bankQuery}
                onChange={(e) => setBankQuery(e.target.value)}
                placeholder="搜尋銀行名稱、代碼（如 808、013、CUBE、中信）"
                className="w-full rounded-xl border border-slate-700/80 bg-slate-950 py-2 pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
              {filteredBanks.map((b) => (
                <div
                  key={b.code}
                  className="flex items-center gap-2 rounded-xl bg-slate-900/80 px-2.5 py-2 text-xs"
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: b.color }}
                  />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-200">{b.name}</p>
                    <p className="text-[10px] text-slate-500 font-mono">代碼 {b.code}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
