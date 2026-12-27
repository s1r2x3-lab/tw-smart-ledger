import React, { useState } from 'react';
import {
  Smartphone,
  KeyRound,
  Copy,
  Check,
  RefreshCw,
  Send,
  ShieldCheck,
  CreditCard,
  MessageSquare,
  Camera,
  Loader2,
  Trash2,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { auth } from '../firebase.js';

export default function ShortcutsGuideTab({ user, keyStatus, onSignIn }) {
  const [freshToken, setFreshToken] = useState('');
  const [loadingKey, setLoadingKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [copiedField, setCopiedField] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const origin = window.location.origin;
  const shortBaseUrl = freshToken ? `${origin}/s/${freshToken}` : `${origin}/s/你的金鑰`;
  const applePaySimpleUrl = `${shortBaseUrl}?a=`;

  function copyText(value, field) {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedField(field);
    setTimeout(() => setCopiedField(''), 1800);
  }

  async function handleRotateKey() {
    setErrorMsg('');
    if (!auth.currentUser) {
      await onSignIn();
      if (!auth.currentUser) return;
    }
    setLoadingKey(true);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const res = await fetch('/api/shortcut-key/rotate', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json'
        }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '產生金鑰失敗');
      setFreshToken(data.token);
      setTestResult(null);
    } catch (err) {
      setErrorMsg(err?.message || '無法產生金鑰');
    } finally {
      setLoadingKey(false);
    }
  }

  async function handleRevokeKey() {
    if (!auth.currentUser) return;
    setLoadingKey(true);
    setErrorMsg('');
    try {
      const idToken = await auth.currentUser.getIdToken();
      const res = await fetch('/api/shortcut-key', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${idToken}` }
      });
      if (!res.ok) throw new Error('停用金鑰失敗');
      setFreshToken('');
      setTestResult(null);
    } catch (err) {
      setErrorMsg(err?.message || '無法停用金鑰');
    } finally {
      setLoadingKey(false);
    }
  }

  async function handleQuickTest() {
    if (!freshToken) return;
    setTesting(true);
    setTestResult(null);
    try {
      const amt = 110 + Math.floor(Math.random() * 90);
      const url = `/s/${encodeURIComponent(freshToken)}?a=${amt}&m=${encodeURIComponent('星巴克測試門市')}&c=${encodeURIComponent('玉山銀行 8821')}`;
      const res = await fetch(url);
      const data = await res.json();
      setTestResult(data);
    } catch (err) {
      setTestResult({ ok: false, bannerTitle: '測試連線失敗', bannerBody: err?.message || '請稍後再試' });
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* 步驟一：產生專屬超短網址 */}
      <div className="glass-panel rounded-3xl p-4 space-y-3.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-white">
              <Smartphone className="h-4 w-4 text-emerald-400" />
              iPhone 極簡自動記帳（免標頭、免 JSON）
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-400">
              只要產生專屬短網址並貼進 iPhone「捷徑」，免填網銀帳密、自動攔截 OTP。
            </p>
          </div>
          {keyStatus?.active && (
            <span className="shrink-0 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
              已觸發 {keyStatus.webhookCount || 0} 次
            </span>
          )}
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            disabled={loadingKey}
            onClick={handleRotateKey}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 py-3 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
          >
            {loadingKey ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
            {user ? (keyStatus?.active ? '重新產生專屬短網址' : '一鍵產生我的專屬短網址') : '登入並產生專屬短網址'}
          </button>
          {keyStatus?.active && (
            <button
              type="button"
              disabled={loadingKey}
              onClick={handleRevokeKey}
              className="inline-flex items-center justify-center rounded-2xl bg-rose-500/15 px-3.5 text-rose-300 hover:bg-rose-500/25"
              title="停用金鑰"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>

        {!freshToken && keyStatus?.active && (
          <p className="text-[11px] text-slate-400">
            目前金鑰前綴：<span className="font-mono text-slate-200">{keyStatus.keyPrefix}••••</span>（為保安全明文僅顯示一次，如需複製請點上方重新產生）
          </p>
        )}

        {freshToken && (
          <div className="space-y-2.5 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-emerald-200">專屬短網址已就緒（點下方直接複製）</span>
              <button
                type="button"
                disabled={testing}
                onClick={handleQuickTest}
                className="inline-flex items-center gap-1 rounded-lg bg-sky-500 px-2.5 py-1 text-[11px] font-bold text-slate-950"
              >
                {testing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                一鍵測試
              </button>
            </div>
            <p className="text-[10px] text-emerald-100/80">
              明文網址僅顯示這一次（雲端僅存純後端加密雜湊），請立即複製貼到 iPhone 捷徑。
            </p>
          </div>
        )}

        {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}
        {testResult && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
            <p className="font-bold text-emerald-300">測試成功：{testResult.bannerTitle}</p>
            <p className="mt-0.5 text-slate-200">{testResult.bannerBody}</p>
          </div>
        )}
      </div>

      {/* 極簡卡片 1：Apple Pay 感應（零進階設定） */}
      <div className="glass-panel rounded-3xl p-4 space-y-2.5">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <CreditCard className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-bold text-white">① Apple Pay 自動記帳（最簡單，免開進階選項）</p>
            <p className="text-[10px] text-emerald-300">免改 POST · 免標頭 · 免 JSON</p>
          </div>
        </div>

        <ol className="list-decimal space-y-1 pl-4 text-[11px] leading-relaxed text-slate-300">
          <li>打開 iPhone「捷徑」→ 底部「自動化」→「+」→「交易」→ 勾「立即執行」。</li>
          <li>只加 1 個動作「取得 URL 內容」→ 貼上下方網址，在 <code className="text-emerald-300">a=</code> 後面點選「金額」即完成！</li>
        </ol>

        <div className="rounded-2xl bg-slate-950 p-3">
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span>Apple Pay 專用短網址（可選加 &amp;m=商家&amp;c=卡片）</span>
            <button
              type="button"
              onClick={() => copyText(applePaySimpleUrl, 'ap')}
              className="inline-flex items-center gap-1 font-semibold text-emerald-400"
            >
              {copiedField === 'ap' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copiedField === 'ap' ? '已複製' : '複製網址'}
            </button>
          </div>
          <code className="mt-1 block break-all text-[11px] text-emerald-300">{applePaySimpleUrl}</code>
        </div>
      </div>

      {/* 極簡卡片 2：銀行簡訊 / Email / LINE Pay 截圖 */}
      <div className="glass-panel rounded-3xl p-4 space-y-2.5">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
            <MessageSquare className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-bold text-white">② 銀行簡訊／Email／LINE Pay 截圖（免標頭、免 JSON）</p>
            <p className="text-[10px] text-sky-300">整段文字直接送出，自動辨識 38 家銀行與 LINE Pay</p>
          </div>
        </div>

        <ol className="list-decimal space-y-1 pl-4 text-[11px] leading-relaxed text-slate-300">
          <li>觸發條件選「訊息」（含「刷卡」或「消費」）、「電子郵件」（含「LINE Pay」），或截圖＋「從影像擷取文字」。</li>
          <li>加 1 個動作「取得 URL 內容」→ 貼上下方網址 → 方法改 <b>POST</b> → 要求內文改 <b>檔案</b> → 選「捷徑輸入」或「來自影像的文字」即完成！</li>
        </ol>

        <div className="rounded-2xl bg-slate-950 p-3">
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span>簡訊／Email／LINE Pay 專用短網址</span>
            <button
              type="button"
              onClick={() => copyText(shortBaseUrl, 'txt')}
              className="inline-flex items-center gap-1 font-semibold text-sky-400"
            >
              {copiedField === 'txt' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copiedField === 'txt' ? '已複製' : '複製網址'}
            </button>
          </div>
          <code className="mt-1 block break-all text-[11px] text-sky-300">{shortBaseUrl}</code>
        </div>
      </div>

      {/* 背面輕點小提示 + 進階摺疊 */}
      <div className="glass-panel rounded-2xl p-3.5 space-y-2 text-[11px] text-slate-400">
        <p className="flex items-center gap-1.5 font-semibold text-slate-200">
          <Camera className="h-3.5 w-3.5 text-[#06C755]" />
          LINE Pay 背面點兩下捷徑
        </p>
        <p>
          建立捷徑：「拍攝螢幕截圖」→「從影像擷取文字」→「取得 URL 內容（POST 上方網址、檔案選取文字）」，再到 iPhone「設定 → 輔助使用 → 觸控 → 背面輕點」綁定即可。
        </p>
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="flex w-full items-center justify-between border-t border-slate-800 pt-2 text-[10px] text-slate-500 hover:text-slate-300"
        >
          <span>檢視進階開發者 JSON Webhook 規格</span>
          {showAdvanced ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
        {showAdvanced && (
          <div className="rounded-xl bg-slate-950 p-2.5 font-mono text-[10px] text-slate-400 space-y-1">
            <p>POST {origin}/api/ingest/shortcut</p>
            <p>Header: x-shortcut-key: {freshToken || 'twl_...'}</p>
            <p>Body: {'{"mode":"auto","text":"..."}'}</p>
          </div>
        )}
      </div>

      <div className="glass-panel rounded-2xl p-3.5 text-[11px] text-slate-400">
        <p className="flex items-center gap-1.5 font-semibold text-slate-200">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          加入 iPhone 主畫面
        </p>
        <p className="mt-1">
          用 Safari 開啟本頁 → 分享 →「加入主畫面」，即可全螢幕掃描發票與亮出載具條碼。
        </p>
      </div>
    </div>
  );
}
