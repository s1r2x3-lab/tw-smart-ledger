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
  Mail,
  MessageSquare,
  Camera,
  Loader2,
  Trash2
} from 'lucide-react';
import { auth } from '../firebase.js';

export default function ShortcutsGuideTab({ user, keyStatus, onSignIn }) {
  const [freshToken, setFreshToken] = useState('');
  const [loadingKey, setLoadingKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [copiedField, setCopiedField] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const webhookUrl = `${window.location.origin}/api/ingest/shortcut`;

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

  async function handleLiveWebhookTest() {
    if (!freshToken) return;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/ingest/shortcut', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${freshToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          mode: 'auto',
          sender: '國泰世華',
          text: `國泰世華CUBE卡末四碼3309於${new Date().toISOString().slice(0, 10)}在LINEPAY*星巴克台北101消費新台幣${120 + Math.floor(Math.random() * 80)}元`
        })
      });
      const data = await res.json();
      setTestResult(data);
    } catch (err) {
      setTestResult({ ok: false, bannerTitle: '測試連線失敗', bannerBody: err?.message || '請稍後再試' });
    } finally {
      setTesting(false);
    }
  }

  const shortcutSteps = [
    {
      icon: CreditCard,
      color: 'text-emerald-400 bg-emerald-500/15',
      title: '1. Apple Pay 感應自動記帳（免開 App）',
      trigger: '捷徑 → 自動化 → 新增 →「交易」→ 選取卡片 → 勾選「立即執行」',
      body: '{"mode":"apple_pay","amount":"[交易金額]","merchant":"[商家]","cardName":"[卡片或票卡]"}'
    },
    {
      icon: MessageSquare,
      color: 'text-sky-400 bg-sky-500/15',
      title: '2. 全台灣 38 家銀行刷卡簡訊自動偵測',
      trigger: '捷徑 → 自動化 →「訊息」→ 訊息包含「刷卡」或「消費」（可多建一組「授權」）→ 立即執行',
      body: '{"mode":"bank_sms","sender":"[訊息寄件人]","text":"[捷徑輸入]"}'
    },
    {
      icon: Mail,
      color: 'text-amber-400 bg-amber-500/15',
      title: '3. 銀行與 LINE Pay 消費 Email 自動偵測',
      trigger: '捷徑 → 自動化 →「電子郵件」→ 主旨包含「消費通知」或「LINE Pay」→ 立即執行',
      body: '{"mode":"auto","sender":"[寄件人]","text":"[電子郵件內容]"}'
    },
    {
      icon: Camera,
      color: 'text-[#06C755] bg-[#06C755]/15',
      title: '4. LINE Pay 付款明細一鍵截圖辨識（點數／iPASS）',
      trigger: '捷徑 → 拍攝螢幕截圖 →「從影像擷取文字」→ 綁定 iPhone 動作按鈕或背面輕點兩下',
      body: '{"mode":"line_pay","text":"[擷取的文字]"}'
    }
  ];

  return (
    <div className="space-y-4">
      {/* 金鑰與 Webhook 端點設定卡片 */}
      <div className="glass-panel rounded-3xl p-4 space-y-3.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-white">
              <Smartphone className="h-4 w-4 text-emerald-400" />
              iPhone 捷徑自動執行連線設定
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-400">
              全程免提供網銀帳密，由 iPhone 原生「捷徑」在消費當下背景呼叫安全端點完成記帳。
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
            OTP 自動過濾
          </span>
        </div>

        {/* Webhook URL */}
        <div className="rounded-2xl bg-slate-950 p-3">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Webhook URL（方法請選 POST · JSON）</span>
            <button
              type="button"
              onClick={() => copyText(webhookUrl, 'url')}
              className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300"
            >
              {copiedField === 'url' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copiedField === 'url' ? '已複製' : '複製'}
            </button>
          </div>
          <p className="mt-1 break-all font-mono text-xs text-slate-200">{webhookUrl}</p>
        </div>

        {/* 個人捷徑金鑰 */}
        <div className="rounded-2xl bg-slate-950 p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200">
              <KeyRound className="h-3.5 w-3.5 text-amber-400" />
              專屬捷徑金鑰（Header：`x-shortcut-key`）
            </span>
            {keyStatus?.active && (
              <span className="text-[10px] text-emerald-400">
                已啟用 · 累計觸發 {keyStatus.webhookCount || 0} 次
              </span>
            )}
          </div>

          {freshToken ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5">
                <code className="break-all text-xs text-amber-200">{freshToken}</code>
                <button
                  type="button"
                  onClick={() => copyText(freshToken, 'token')}
                  className="shrink-0 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-slate-950"
                >
                  {copiedField === 'token' ? '已複製' : '複製金鑰'}
                </button>
              </div>
              <p className="text-[10px] text-amber-300/90">
                基於安全原則，明文金鑰僅顯示這一次（雲端僅存 SHA-256 雜湊）。請立即貼入 iPhone 捷徑。
              </p>
              <button
                type="button"
                disabled={testing}
                onClick={handleLiveWebhookTest}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-500 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400"
              >
                {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                模擬 iPhone 捷徑發送測試訊號
              </button>
            </div>
          ) : (
            <p className="text-[11px] text-slate-400">
              {keyStatus?.active
                ? `目前金鑰前綴：${keyStatus.keyPrefix}••••（如需查看新明文請點擊重新產生）`
                : '尚未產生 iPhone 捷徑金鑰。點擊下方按鈕立即建立專屬加密金鑰。'}
            </p>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              disabled={loadingKey}
              onClick={handleRotateKey}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
            >
              {loadingKey ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              {user ? (keyStatus?.active ? '輪替新金鑰' : '產生 iPhone 捷徑金鑰') : '登入並產生捷徑金鑰'}
            </button>
            {keyStatus?.active && (
              <button
                type="button"
                disabled={loadingKey}
                onClick={handleRevokeKey}
                className="inline-flex items-center justify-center rounded-xl bg-rose-500/15 px-3 text-rose-300 hover:bg-rose-500/25"
                title="停用金鑰"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>

          {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}
          {testResult && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
              <p className="font-bold text-emerald-300">iPhone 推播預覽：{testResult.bannerTitle}</p>
              <p className="mt-0.5 text-slate-200">{testResult.bannerBody}</p>
            </div>
          )}
        </div>
      </div>

      {/* 4 大 iPhone 自動化捷徑設定食譜 */}
      <div className="space-y-2.5">
        <h4 className="px-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
          iPhone「捷徑」App 4 大自動執行設定步驟
        </h4>
        {shortcutSteps.map((step) => {
          const Icon = step.icon;
          return (
            <div key={step.title} className="glass-panel rounded-2xl p-3.5 space-y-2">
              <div className="flex items-center gap-2.5">
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${step.color}`}>
                  <Icon className="h-4 w-4" />
                </span>
                <p className="text-xs font-semibold text-white">{step.title}</p>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-300">{step.trigger}</p>
              <div className="rounded-xl bg-slate-950 p-2.5">
                <div className="flex items-center justify-between text-[10px] text-slate-500">
                  <span>「取得 URL 內容」JSON 內文</span>
                  <button
                    type="button"
                    onClick={() => copyText(step.body, step.title)}
                    className="text-emerald-400"
                  >
                    {copiedField === step.title ? '已複製' : '複製 JSON'}
                  </button>
                </div>
                <code className="mt-1 block break-all text-[11px] text-emerald-300">{step.body}</code>
              </div>
            </div>
          );
        })}
      </div>

      {/* 加入 iPhone 主畫面提示 + 開源致謝 */}
      <div className="glass-panel rounded-2xl p-4 space-y-2 text-[11px] leading-relaxed text-slate-400">
        <p className="flex items-center gap-1.5 font-semibold text-slate-200">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          安裝到 iPhone 主畫面（PWA 全螢幕體驗）
        </p>
        <p>
          使用 iPhone Safari 開啟本網址 → 點擊底部「分享」按鈕 → 選擇「加入主畫面」，即可像原生 App 一般全螢幕使用相機掃發票與即時對帳。
        </p>
        <p className="border-t border-slate-800 pt-2 text-[10px] text-slate-500">
          開源演算法參考（MIT）：shiftline-tw/docrush（財政部電子發票雙 QR v1.9 規格）、scales-baby/private-apple-pay-shortcuts（OTP 安全攔截與 64-bit FNV-1a 防重複指紋）、TedLin1993/all-set-tw（台灣刷卡與發票配對去重概念）。
        </p>
      </div>
    </div>
  );
}
