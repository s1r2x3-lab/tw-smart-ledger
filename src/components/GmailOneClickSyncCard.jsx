import React, { useState } from 'react';
import {
  Mail,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  ExternalLink,
  RefreshCw
} from 'lucide-react';
import {
  hasValidAccessToken,
  isGoogleClientIdConfigured,
  clearAccessToken
} from '../services/googleAuth.js';
import { scanGmailBankNotifications } from '../services/gmailScanner.js';

const PROJECT_ID = 'peerless-monitor-s4flp';
const CLIENTS_CONSOLE_URL = `https://console.cloud.google.com/auth/clients?project=${PROJECT_ID}&utm_source=antigravity`;
const AUDIENCE_CONSOLE_URL = `https://console.cloud.google.com/auth/audience?project=${PROJECT_ID}&utm_source=antigravity`;

function GoogleGIcon() {
  return (
    <svg
      version="1.1"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      className="h-4 w-4 shrink-0"
      aria-hidden="true"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

export default function GmailOneClickSyncCard({ onSaveTransaction }) {
  const [days, setDays] = useState(30);
  const [syncing, setSyncing] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [summary, setSummary] = useState(null);
  const [errorState, setErrorState] = useState(null);

  const clientConfigured = isGoogleClientIdConfigured();
  const alreadyAuthorized = hasValidAccessToken();

  async function handleOneClickSync() {
    setErrorState(null);
    setSummary(null);

    if (!clientConfigured) {
      setErrorState({
        kind: 'missing_client_id',
        message:
          '尚未填入 Google OAuth Client ID（VITE_GOOGLE_CLIENT_ID）。請到 Google Cloud Console 複製 Web Client ID 並更新設定後重新建置即可一鍵同步。'
      });
      return;
    }

    setSyncing(true);
    setProgressText('等待 Google 唯讀授權…');
    try {
      const scanRes = await scanGmailBankNotifications({
        days,
        maxMessages: 40,
        onProgress: (p) => {
          if (p?.message) setProgressText(p.message);
        }
      });

      let created = 0;
      let reconciled = 0;
      let skipped = 0;

      if (scanRes.transactions.length > 0) {
        setProgressText(`正在寫入 ${scanRes.transactions.length} 筆刷卡明細到雲端帳本…`);
        for (const tx of scanRes.transactions) {
          const saved = await onSaveTransaction(tx);
          if (!saved?.ok) break;
          if (saved.reconciled) reconciled += 1;
          else if (saved.skipped) skipped += 1;
          else created += 1;
        }
      }

      setSummary({
        scannedCount: scanRes.scannedCount,
        foundCount: scanRes.transactions.length,
        created,
        reconciled,
        skipped,
        filteredCount: scanRes.filteredCount
      });
    } catch (err) {
      const rawMsg = err?.message || String(err);
      if (rawMsg.includes('401')) {
        clearAccessToken();
        setErrorState({
          kind: 'auth_expired',
          message: 'Gmail 授權已過期，請重新點擊「一鍵同步 Gmail 刷卡明細」完成授權。'
        });
      } else if (rawMsg.includes('access_denied')) {
        setErrorState({
          kind: 'access_denied',
          message:
            'Google 拒絕授權（Error 403: access_denied）。若 OAuth 同意畫面仍在測試模式，請先到 Audience 將自己的 Gmail 加入測試使用者。'
        });
      } else if (rawMsg.includes('popup_closed') || rawMsg.includes('popup_blocked')) {
        setErrorState({
          kind: 'popup',
          message: 'Google 授權視窗被瀏覽器阻擋或已關閉。請允許彈出式視窗後再點一次。'
        });
      } else if (rawMsg.includes('CLIENT_ID_NOT_CONFIGURED')) {
        setErrorState({
          kind: 'missing_client_id',
          message: '尚未設定 OAuth Web Client ID，請先完成設定。'
        });
      } else {
        setErrorState({
          kind: 'generic',
          message: `同步失敗：${rawMsg}`
        });
      }
    } finally {
      setSyncing(false);
      setProgressText('');
    }
  }

  return (
    <div className="glass-panel rounded-3xl border border-emerald-500/30 p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Mail className="h-4 w-4 shrink-0 text-emerald-400" />
            <h3 className="text-sm font-bold text-white">一鍵自動同步 Gmail 刷卡明細</h3>
          </div>
          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
            免設 iPhone 捷徑、免網銀密碼！點一下自動抓信箱裡全台灣銀行刷卡與 LINE Pay 通知信。
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1 rounded-xl bg-slate-900 p-0.5 text-[10px]">
          {[30, 90].map((d) => (
            <button
              key={d}
              type="button"
              disabled={syncing}
              onClick={() => setDays(d)}
              className={`rounded-lg px-2 py-1 font-semibold transition ${
                days === d ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              近{d}天
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        disabled={syncing}
        onClick={handleOneClickSync}
        className="gsi-material-button flex w-full items-center justify-center gap-2.5 rounded-2xl border border-emerald-400/50 bg-slate-900 px-4 py-3 text-xs font-bold text-white shadow-md shadow-emerald-950/40 transition hover:bg-slate-800 active:scale-[0.98] disabled:opacity-65"
      >
        {syncing ? (
          <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
        ) : alreadyAuthorized ? (
          <RefreshCw className="h-4 w-4 text-emerald-400" />
        ) : (
          <GoogleGIcon />
        )}
        <span>
          {syncing
            ? '正在掃描並寫入刷卡明細…'
            : alreadyAuthorized
              ? `立即重新同步近 ${days} 天 Gmail 刷卡通知`
              : `一鍵授權並同步近 ${days} 天 Gmail 刷卡明細`}
        </span>
      </button>

      <div className="flex items-center gap-1.5 text-[10px] text-slate-500">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-500/80" />
        <span>僅申請 Gmail 唯讀權限（gmail.readonly），不修改、不刪除、不寄信，並自動過濾 OTP 驗證碼。</span>
      </div>

      {progressText && (
        <div className="flex items-center gap-2 rounded-xl bg-sky-500/15 px-3 py-2 text-[11px] text-sky-200">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
          <span>{progressText}</span>
        </div>
      )}

      {summary && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <div className="space-y-0.5">
            <p className="font-semibold text-emerald-100">
              {summary.scannedCount === 0
                ? `近 ${days} 天 Gmail 未找到符合的銀行刷卡通知信`
                : `已掃描 ${summary.scannedCount} 封信 → 找到 ${summary.foundCount} 筆刷卡明細`}
            </p>
            {summary.scannedCount > 0 && (
              <p className="text-[11px] text-emerald-200/85">
                新增 {summary.created} 筆 · 自動配對 {summary.reconciled} 筆 · 略過重複 {summary.skipped} 筆（已過濾非消費／OTP {summary.filteredCount} 封）
              </p>
            )}
          </div>
        </div>
      )}

      {errorState && (
        <div
          role="alert"
          className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <p className="leading-relaxed">{errorState.message}</p>
          </div>
          {(errorState.kind === 'missing_client_id' || errorState.kind === 'access_denied') && (
            <div className="flex flex-wrap gap-2 pl-6">
              <a
                href={CLIENTS_CONSOLE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-amber-400/20 px-2.5 py-1 text-[11px] font-semibold text-amber-100 hover:bg-amber-400/30"
              >
                開啟 OAuth Clients <ExternalLink className="h-3 w-3" />
              </a>
              <a
                href={AUDIENCE_CONSOLE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-400/15"
              >
                開啟 Audience 測試名單 <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
