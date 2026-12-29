import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Smartphone,
  KeyRound,
  Copy,
  Check,
  Send,
  ShieldCheck,
  CreditCard,
  MessageSquare,
  Mail,
  Camera,
  Loader2,
  Trash2,
  ChevronDown,
  ChevronUp,
  Zap,
  ExternalLink,
  CheckCircle2,
  Info,
  Sparkles,
  Link2
} from 'lucide-react';
import { auth } from '../firebase.js';

const STORAGE_PREFIX = 'twl_shortcut_token_v1_';

function readCachedToken(uid) {
  if (!uid) return '';
  try {
    return window.localStorage.getItem(`${STORAGE_PREFIX}${uid}`) || '';
  } catch {
    return '';
  }
}

function writeCachedToken(uid, token) {
  if (!uid) return;
  try {
    if (token) {
      window.localStorage.setItem(`${STORAGE_PREFIX}${uid}`, token);
    } else {
      window.localStorage.removeItem(`${STORAGE_PREFIX}${uid}`);
    }
  } catch {
    // 忽略隱私瀏覽模式儲存限制
  }
}

async function copyTextReliable(value) {
  if (!value) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // iOS Safari 部分情境改走 textarea fallback
  }
  try {
    const el = document.createElement('textarea');
    el.value = value;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.top = '-9999px';
    el.style.left = '-9999px';
    document.body.appendChild(el);
    el.focus();
    el.select();
    el.setSelectionRange(0, value.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

function formatTriggerTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('zh-TW', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
}

const SCENARIOS = [
  {
    id: 'apple_pay',
    label: 'Apple Pay',
    badge: '最推薦',
    icon: CreditCard,
    accent: 'emerald',
    title: 'Apple Pay 感應自動記帳',
    subtitle: '免改 POST · 免標頭 · 免 JSON，嗶卡瞬間背景記帳',
    scheme: 'shortcuts://automations',
    buttonText: '一鍵複製網址並開啟 iPhone 自動化',
    urlLabel: 'Apple Pay 專用短網址',
    steps: [
      {
        title: '新增「交易」自動化',
        desc: '在剛打開的「自動化」分頁點右上「+」→ 選「交易」→ 勾選卡片 → 選「立即執行」。'
      },
      {
        title: '加入「取得 URL 內容」',
        desc: '點「新增空白自動化」→ 搜尋並加入 1 個動作「取得 URL 內容」。'
      },
      {
        title: '貼上網址並點選「金額」',
        desc: '網址欄直接貼上（已自動複製），游標停在 a= 後面點選鍵盤上方的「金額」即完成！'
      }
    ],
    proTip: '想連商家與卡片也一起記錄？可在「金額」後面接著輸入 &m= 選「商家」、&c= 選「卡片或票卡」。'
  },
  {
    id: 'sms',
    label: '銀行簡訊',
    badge: '最常用',
    icon: MessageSquare,
    accent: 'sky',
    title: '銀行刷卡簡訊自動記帳',
    subtitle: '收到銀行消費簡訊自動送進台帳通，支援全台灣 38 家銀行並自動攔截 OTP',
    scheme: 'shortcuts://automations',
    buttonText: '一鍵複製網址並開啟 iPhone 自動化',
    urlLabel: '銀行簡訊專用短網址',
    keywords: ['消費', '刷卡', '授權', '簽帳', '交易'],
    steps: [
      {
        title: '新增「訊息」自動化（可依銀行習慣建 1~2 組）',
        desc: '點右上「+」→ 選「訊息」→「訊息包含」填「消費」（若銀行寫「刷卡」或「簽帳」可多建一組）→ 勾選「立即執行」。'
      },
      {
        title: '加入「取得 URL 內容」並貼上網址',
        desc: '點「新增空白自動化」→ 加入「取得 URL 內容」→ 貼上剛自動複製的短網址 → 展開箭頭把「方法」改為 POST。'
      },
      {
        title: '要求內文選「檔案」→ 選「捷徑輸入」',
        desc: '將「要求內文」改為「檔案」→ 點欄位選「捷徑輸入」→ 點「完成」！之後每筆刷卡簡訊都會自動入帳。'
      }
    ],
    proTip: 'OTP 驗證碼、3D 安全碼與帳單提醒都會自動過濾略過；含「防詐騙」提醒警語的正常刷卡簡訊也不會被誤攔。'
  },
  {
    id: 'email',
    label: '網銀Email',
    badge: '網路銀行',
    icon: Mail,
    accent: 'indigo',
    title: '網路銀行 Email ／ LINE Pay 通知自動記帳',
    subtitle: '支援各銀行 HTML 刷卡即時通知信與 LINE Pay 交易通知信（需在 iPhone 內建「郵件」App 登入收信）',
    scheme: 'shortcuts://automations',
    buttonText: '一鍵複製網址並開啟 iPhone 自動化',
    urlLabel: '網銀 Email 專用短網址',
    keywords: ['消費通知', '刷卡', '授權', '交易通知', 'LINE Pay'],
    steps: [
      {
        title: '新增「電子郵件」自動化',
        desc: '點右上「+」→ 選「電子郵件」→「主旨包含」填「消費」（或「刷卡」、「交易通知」）→ 勾選「立即執行」。'
      },
      {
        title: '加入「取得 URL 內容」並改 POST',
        desc: '貼上剛自動複製的短網址 → 展開「方法」改為 POST（後端會自動清理銀行 HTML 排版）。'
      },
      {
        title: '要求內文選「檔案」→ 選「捷徑輸入」',
        desc: '「要求內文」改為「檔案」→ 選擇「捷徑輸入」→ 完成！（若同時收到簡訊與 Email 會自動去重合併）'
      }
    ],
    proTip: '若銀行只發「網路銀行 App 推播」沒寄 Email/簡訊，可直接截圖到「銀行/LINE」分頁點「讀截圖」或設「背面輕點」捷徑！'
  },
  {
    id: 'back_tap',
    label: '截圖記帳',
    badge: '網銀/LINE',
    icon: Camera,
    accent: 'green',
    title: '網銀 App 通知／LINE Pay 背面輕點截圖記帳',
    subtitle: '看到銀行推播或 LINE Pay 完成畫面敲兩下手機背面，自動辨識文字並入帳',
    scheme: 'shortcuts://create-shortcut',
    buttonText: '一鍵複製網址並建立 iPhone 捷徑',
    urlLabel: '截圖辨識專用短網址',
    steps: [
      {
        title: '加入截圖與辨識文字動作',
        desc: '在剛開啟的新捷徑編輯器依序加入：①「拍攝螢幕截圖」→ ②「從影像擷取文字」。'
      },
      {
        title: '加入「取得 URL 內容」',
        desc: '③ 加入「取得 URL 內容」→ 貼上網址 → 方法改 POST → 要求內文改「檔案」→ 選「來自影像的文字」。'
      },
      {
        title: '綁定 iPhone「背面輕點」',
        desc: '將捷徑命名為「台帳通截圖」→ 到 iPhone「設定 → 輔助使用 → 觸控 → 背面輕點」綁定此捷徑！'
      }
    ],
    proTip: '適用所有只有 App 推播的網路銀行（國泰 CUBE、玉山 Wallet、Richart、中信 Home Bank）與 LINE Pay！'
  }
];

export default function ShortcutsGuideTab({ user, keyStatus, onSignIn }) {
  const [cachedToken, setCachedToken] = useState('');
  const [activeScenarioId, setActiveScenarioId] = useState('sms');
  const [loadingKey, setLoadingKey] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [copiedField, setCopiedField] = useState('');
  const [launchNotice, setLaunchNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [showRestoreInput, setShowRestoreInput] = useState(false);
  const [manualKeyInput, setManualKeyInput] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [livePulseMsg, setLivePulseMsg] = useState('');

  const prevWebhookCountRef = useRef(null);

  // 載入本機已記住的金鑰，並與雲端 keyPrefix / active 狀態同步校驗
  useEffect(() => {
    if (!user?.uid) {
      setCachedToken('');
      return;
    }
    const stored = readCachedToken(user.uid);
    if (keyStatus && keyStatus.active === false) {
      if (stored) writeCachedToken(user.uid, '');
      setCachedToken('');
      return;
    }
    if (stored && keyStatus?.keyPrefix && !stored.startsWith(keyStatus.keyPrefix)) {
      // 雲端已輪替新金鑰，清除過期快取
      writeCachedToken(user.uid, '');
      setCachedToken('');
      return;
    }
    setCachedToken(stored);
  }, [user?.uid, keyStatus?.active, keyStatus?.keyPrefix]);

  // 即時偵測 iPhone 捷徑成功觸發
  useEffect(() => {
    const count = Number(keyStatus?.webhookCount || 0);
    if (prevWebhookCountRef.current !== null && count > prevWebhookCountRef.current) {
      setLivePulseMsg(`已收到 iPhone 捷徑即時同步！（累計第 ${count} 次觸發）`);
      const t = setTimeout(() => setLivePulseMsg(''), 6000);
      return () => clearTimeout(t);
    }
    prevWebhookCountRef.current = count;
  }, [keyStatus?.webhookCount]);

  const activeScenario = useMemo(
    () => SCENARIOS.find((s) => s.id === activeScenarioId) || SCENARIOS[0],
    [activeScenarioId]
  );

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://tw-smart-ledger.cloud.run';
  const hasRealToken = Boolean(cachedToken);
  const shortBaseUrl = hasRealToken ? `${origin}/s/${cachedToken}` : `${origin}/s/你的金鑰`;
  const scenarioUrl = activeScenario.id === 'apple_pay' ? `${shortBaseUrl}?a=` : shortBaseUrl;

  async function copyText(value, field) {
    await copyTextReliable(value);
    setCopiedField(field);
    setTimeout(() => setCopiedField(''), 1800);
  }

  async function rotateKeyAndSave() {
    setErrorMsg('');
    if (!auth.currentUser) {
      await onSignIn();
      if (!auth.currentUser) return '';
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
      const token = data.token || '';
      if (token && auth.currentUser?.uid) {
        writeCachedToken(auth.currentUser.uid, token);
        setCachedToken(token);
      }
      setTestResult(null);
      setShowRestoreInput(false);
      setManualKeyInput('');
      return token;
    } catch (err) {
      setErrorMsg(err?.message || '無法產生金鑰');
      return '';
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
      writeCachedToken(auth.currentUser.uid, '');
      setCachedToken('');
      setTestResult(null);
      setLaunchNotice('');
    } catch (err) {
      setErrorMsg(err?.message || '無法停用金鑰');
    } finally {
      setLoadingKey(false);
    }
  }

  function handleRestoreExistingKey(e) {
    e.preventDefault();
    setErrorMsg('');
    const raw = manualKeyInput.trim();
    const extracted = raw.match(/(twl_[A-Za-z0-9_-]{12,})/)?.[1] || raw;
    if (!extracted.startsWith('twl_')) {
      setErrorMsg('請貼上 twl_ 開頭的金鑰，或直接貼上整段舊短網址');
      return;
    }
    if (keyStatus?.keyPrefix && !extracted.startsWith(keyStatus.keyPrefix)) {
      setErrorMsg(`此金鑰與目前雲端啟用中的前綴（${keyStatus.keyPrefix}••••）不符`);
      return;
    }
    if (user?.uid) {
      writeCachedToken(user.uid, extracted);
      setCachedToken(extracted);
      setManualKeyInput('');
      setShowRestoreInput(false);
      setLaunchNotice('已將既有金鑰安全記住在本機 iPhone，原本設好的捷徑不受影響！');
    }
  }

  async function handleOneTapAutomation() {
    setErrorMsg('');
    setLaunchNotice('');

    // 1. 確保已登入
    if (!auth.currentUser) {
      await onSignIn();
      if (!auth.currentUser) return;
    }

    let tokenToUse = cachedToken;

    // 2. 若尚未有任何啟用金鑰，自動幫使用者一鍵產生並記住在本機
    if (!tokenToUse && !keyStatus?.active) {
      setLaunching(true);
      tokenToUse = await rotateKeyAndSave();
      setLaunching(false);
      if (!tokenToUse) return;
    }

    // 3. 若雲端已有舊金鑰但本機還沒記住，為避免誤覆蓋舊捷徑，先引導一鍵重新產生或貼上舊金鑰
    if (!tokenToUse && keyStatus?.active) {
      setErrorMsg(
        '此 iPhone 尚未保存先前產生的金鑰明文。請先點上方「重新產生並記住在本機」（或展開貼上舊金鑰），再按一次即可直接帶入真實網址並開啟捷徑！'
      );
      return;
    }

    // 4. 複製真實專屬短網址到剪貼簿，並立即喚醒 iPhone 捷徑 App
    const finalUrl =
      activeScenario.id === 'apple_pay'
        ? `${origin}/s/${tokenToUse}?a=`
        : `${origin}/s/${tokenToUse}`;

    setLaunching(true);
    const copied = await copyTextReliable(finalUrl);
    setCopiedField('hero');
    setTimeout(() => setCopiedField(''), 2500);

    setLaunchNotice(
      copied
        ? '已自動複製你的專屬短網址！正在跳轉開啟 iPhone「捷徑」App，若彈出確認請點「打開」。'
        : '正在開啟 iPhone「捷徑」App（若剪貼簿未寫入，可點下方「複製網址」再貼上）。'
    );

    // 延遲 120ms 確保 iOS Safari 完成剪貼簿寫入後再切換到捷徑 App
    setTimeout(() => {
      setLaunching(false);
      try {
        window.location.href = activeScenario.scheme;
      } catch {
        // 桌機瀏覽器無 shortcuts:// 協定時靜默略過
      }
    }, 120);
  }

  async function handleQuickTest() {
    if (!cachedToken) return;
    setTesting(true);
    setTestResult(null);
    setErrorMsg('');
    try {
      const amt = 110 + Math.floor(Math.random() * 90);
      const url = `/s/${encodeURIComponent(cachedToken)}?a=${amt}&m=${encodeURIComponent('星巴克測試門市')}&c=${encodeURIComponent('玉山銀行 8821')}`;
      const res = await fetch(url);
      const data = await res.json();
      setTestResult(data);
    } catch (err) {
      setTestResult({ ok: false, bannerTitle: '測試連線失敗', bannerBody: err?.message || '請稍後再試' });
    } finally {
      setTesting(false);
    }
  }

  const ScenarioIcon = activeScenario.icon;

  return (
    <div className="space-y-4">
      {/* 即時觸發慶祝橫幅 */}
      {livePulseMsg && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-400/50 bg-emerald-500/20 px-3.5 py-2.5 text-xs font-semibold text-emerald-200">
          <Sparkles className="h-4 w-4 shrink-0 text-emerald-300" />
          <span>{livePulseMsg}</span>
        </div>
      )}

      {/* 主面板：一鍵啟動 iPhone 捷徑自動化 */}
      <div className="glass-panel rounded-3xl p-4 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-white">
              <Zap className="h-4 w-4 text-emerald-400" />
              iPhone 一鍵捷徑自動化
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-400">
              選好場景按一顆按鈕：自動複製專屬短網址 ＋ 直接喚醒 iPhone 捷徑自動化。
            </p>
          </div>
          {keyStatus?.active && (
            <div className="shrink-0 text-right">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                <CheckCircle2 className="h-3 w-3" />
                已觸發 {keyStatus.webhookCount || 0} 次
              </span>
              {keyStatus.lastTriggeredAt && (
                <p className="mt-0.5 text-[9px] text-slate-500">
                  最近 {formatTriggerTime(keyStatus.lastTriggeredAt)}
                </p>
              )}
            </div>
          )}
        </div>

        {/* 金鑰狀態列（本機記住金鑰，不再跳回「你的金鑰」） */}
        {hasRealToken ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-200">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                本機已記住專屬金鑰（{cachedToken.slice(0, 12)}••••）
              </p>
              <p className="text-[10px] text-emerald-100/70">
                可直接按下方一鍵啟動，免重新產生、不影響既有捷徑
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={testing}
                onClick={handleQuickTest}
                className="inline-flex items-center gap-1 rounded-xl bg-sky-500 px-2.5 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-60"
              >
                {testing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                模擬記帳
              </button>
              <button
                type="button"
                disabled={loadingKey}
                onClick={rotateKeyAndSave}
                className="rounded-xl border border-slate-700 bg-slate-900/80 px-2.5 py-1.5 text-[10px] font-medium text-slate-300 hover:bg-slate-800"
                title="更換新金鑰（舊金鑰會失效）"
              >
                更換
              </button>
              <button
                type="button"
                disabled={loadingKey}
                onClick={handleRevokeKey}
                className="inline-flex items-center justify-center rounded-xl bg-rose-500/15 p-1.5 text-rose-300 hover:bg-rose-500/25"
                title="停用金鑰"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : keyStatus?.active ? (
          <div className="space-y-2.5 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="text-[11px] text-amber-100">
                <p className="font-semibold">
                  雲端金鑰已啟用（<span className="font-mono">{keyStatus.keyPrefix}••••</span>）
                </p>
                <p className="mt-0.5 text-[10px] text-amber-200/80">
                  這支手機尚未儲存明文金鑰。點下方重新產生一次，以後本機都會自動記住！
                </p>
              </div>
              <button
                type="button"
                disabled={loadingKey}
                onClick={handleRevokeKey}
                className="shrink-0 rounded-xl bg-rose-500/15 p-2 text-rose-300 hover:bg-rose-500/25"
                title="停用金鑰"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={loadingKey}
                onClick={rotateKeyAndSave}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-[11px] font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
              >
                {loadingKey ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
                重新產生並記住在本機
              </button>
              <button
                type="button"
                onClick={() => setShowRestoreInput((v) => !v)}
                className="rounded-xl border border-amber-400/40 bg-slate-950/60 px-2.5 py-2 text-[10px] font-medium text-amber-200 hover:bg-slate-900"
              >
                貼上舊金鑰
              </button>
            </div>
            {showRestoreInput && (
              <form onSubmit={handleRestoreExistingKey} className="flex gap-1.5 pt-1">
                <input
                  type="text"
                  value={manualKeyInput}
                  onChange={(e) => setManualKeyInput(e.target.value)}
                  placeholder="貼上 twl_... 或完整舊短網址"
                  className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-[11px] text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="shrink-0 rounded-xl bg-amber-400 px-3 py-1.5 text-[11px] font-bold text-slate-950"
                >
                  儲存
                </button>
              </form>
            )}
          </div>
        ) : (
          <button
            type="button"
            disabled={loadingKey}
            onClick={rotateKeyAndSave}
            className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 py-2.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-60"
          >
            {loadingKey ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
            {user ? '先一鍵產生我的專屬金鑰（自動記住在本機）' : '登入 Google 並啟用一鍵自動記帳'}
          </button>
        )}

        {/* 4 大自動化場景快速切換 */}
        <div className="grid grid-cols-4 gap-1.5">
          {SCENARIOS.map((item) => {
            const Icon = item.icon;
            const selected = item.id === activeScenario.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveScenarioId(item.id);
                  setLaunchNotice('');
                }}
                className={`flex flex-col items-center gap-1 rounded-2xl border px-1.5 py-2.5 text-center transition ${
                  selected
                    ? 'border-emerald-400/70 bg-emerald-500/15 text-emerald-200 shadow-sm shadow-emerald-500/20'
                    : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                <Icon className={`h-4 w-4 ${selected ? 'text-emerald-400' : 'text-slate-400'}`} />
                <span className="text-[11px] font-bold leading-tight">{item.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[9px] ${
                    selected ? 'bg-emerald-400/20 text-emerald-200' : 'bg-slate-800 text-slate-500'
                  }`}
                >
                  {item.badge}
                </span>
              </button>
            );
          })}
        </div>

        {/* 選中場景的一鍵啟動區 */}
        <div className="rounded-2xl border border-slate-800 bg-slate-950/80 p-3.5 space-y-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <ScenarioIcon className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white">{activeScenario.title}</p>
              <p className="text-[10px] text-slate-400">{activeScenario.subtitle}</p>
            </div>
          </div>

          {/* 超大一鍵按鈕：自動複製真實短網址 ＋ 直接打開 iPhone 捷徑自動化 */}
          <button
            type="button"
            disabled={launching || loadingKey}
            onClick={handleOneTapAutomation}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-xs font-extrabold text-slate-950 shadow-lg shadow-emerald-500/20 transition active:scale-[0.98] hover:from-emerald-400 hover:to-teal-300 disabled:opacity-60"
          >
            {launching || loadingKey ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Zap className="h-4 w-4" />
            )}
            <span>{activeScenario.buttonText}</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </button>

          {/* 專屬短網址預覽與單獨複製 */}
          <div className="rounded-xl border border-slate-800/90 bg-slate-900/90 p-2.5">
            <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
              <span className="flex items-center gap-1">
                <Link2 className="h-3 w-3 text-emerald-400" />
                {activeScenario.urlLabel}
              </span>
              <button
                type="button"
                onClick={() => copyText(scenarioUrl, 'url')}
                className="inline-flex items-center gap-1 font-semibold text-emerald-400 hover:text-emerald-300"
              >
                {copiedField === 'url' || copiedField === 'hero' ? (
                  <Check className="h-3 w-3" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                {copiedField === 'url' || copiedField === 'hero' ? '已複製' : '複製網址'}
              </button>
            </div>
            <code
              className={`mt-1 block break-all text-[11px] ${
                hasRealToken ? 'text-emerald-300' : 'text-amber-300/80'
              }`}
            >
              {scenarioUrl}
            </code>
          </div>

          {/* 關鍵字快速複製晶片（簡訊 / Email） */}
          {activeScenario.keywords && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] text-slate-400">常用觸發關鍵字（點一下複製）：</span>
              {activeScenario.keywords.map((kw) => (
                <button
                  key={kw}
                  type="button"
                  onClick={() => copyText(kw, `kw_${kw}`)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-sky-300 hover:border-sky-500/60"
                >
                  {copiedField === `kw_${kw}` ? <Check className="h-2.5 w-2.5" /> : <Copy className="h-2.5 w-2.5" />}
                  {kw}
                </button>
              ))}
            </div>
          )}

          {/* 跳轉後 3 步驟精簡指引 */}
          <div className="space-y-2 pt-1">
            {activeScenario.steps.map((step, idx) => (
              <div key={step.title} className="flex items-start gap-2.5 rounded-xl bg-slate-900/70 p-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-[10px] font-bold text-emerald-300">
                  {idx + 1}
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-slate-100">{step.title}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">{step.desc}</p>
                </div>
              </div>
            ))}
          </div>

          <p className="text-[10px] leading-relaxed text-slate-400">
            💡 {activeScenario.proTip}
          </p>

          {/* 備援手動開啟捷徑 App 連結 */}
          <div className="flex items-center justify-between border-t border-slate-800/80 pt-2 text-[10px] text-slate-500">
            <span>跳轉後沒自動切換？</span>
            <a
              href="shortcuts://"
              className="inline-flex items-center gap-1 font-semibold text-emerald-400 hover:underline"
            >
              直接開啟捷徑 App
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        {/* 狀態與測試結果回饋 */}
        {launchNotice && (
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-2.5 text-[11px] text-emerald-200">
            {launchNotice}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-2.5 text-[11px] text-rose-300">
            {errorMsg}
          </div>
        )}
        {testResult && (
          <div
            className={`rounded-xl border p-3 text-xs ${
              testResult.ok
                ? 'border-emerald-500/30 bg-emerald-500/10'
                : 'border-rose-500/30 bg-rose-500/10'
            }`}
          >
            <p className={`font-bold ${testResult.ok ? 'text-emerald-300' : 'text-rose-300'}`}>
              {testResult.ok ? '測試成功：' : '測試失敗：'}
              {testResult.bannerTitle}
            </p>
            <p className="mt-0.5 text-slate-200">{testResult.bannerBody}</p>
          </div>
        )}
      </div>

      {/* 即時接收診斷紀錄（協助確認簡訊／Email／Apple Pay 捷徑是否真的有打進來） */}
      {keyStatus?.active && (
        <div className="glass-panel rounded-2xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
              自動化接收診斷紀錄（最近 5 筆）
            </p>
            <span className="text-[10px] text-slate-500">即時同步</span>
          </div>
          {Array.isArray(keyStatus.recentEvents) && keyStatus.recentEvents.length > 0 ? (
            <div className="space-y-1.5">
              {keyStatus.recentEvents.map((ev, idx) => {
                const badgeMap = {
                  created: { label: '已記帳', cls: 'bg-emerald-500/20 text-emerald-300' },
                  reconciled: { label: '已配對', cls: 'bg-sky-500/20 text-sky-300' },
                  duplicate: { label: '重複略過', cls: 'bg-slate-700 text-slate-300' },
                  skipped: { label: '已過濾', cls: 'bg-amber-500/20 text-amber-300' }
                };
                const badge = badgeMap[ev.status] || { label: ev.status || '事件', cls: 'bg-slate-800 text-slate-300' };
                return (
                  <div
                    key={`${ev.at}-${idx}`}
                    className="flex items-start justify-between gap-2 rounded-xl bg-slate-900/80 px-2.5 py-2 text-[11px]"
                  >
                    <div className="min-w-0">
                      <span className={`mr-1.5 inline-block rounded px-1.5 py-0.5 text-[9px] font-semibold ${badge.cls}`}>
                        {badge.label}
                      </span>
                      <span className="text-slate-200">{ev.summary}</span>
                    </div>
                    <span className="shrink-0 text-[10px] text-slate-500 tabular-nums">
                      {formatTriggerTime(ev.at)}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-slate-800 p-3 text-[11px] leading-relaxed text-slate-400">
              尚未收到任何新的捷徑回報。設好「訊息」或「電子郵件」自動化後，只要下次收到銀行通知，這裡會立刻顯示成功入帳或過濾原因！
            </p>
          )}
        </div>
      )}

      {/* 關於 iOS 系統安全限制的誠實說明 */}
      <div className="glass-panel rounded-2xl p-3.5 space-y-1.5 text-[11px] text-slate-400">
        <p className="flex items-center gap-1.5 font-semibold text-slate-200">
          <Info className="h-3.5 w-3.5 text-sky-400" />
          為什麼打開捷徑後還需要貼上一次？
        </p>
        <p className="leading-relaxed">
          蘋果 iOS 安全規範禁止任何網頁或第三方 App 自動替你建立「個人自動化觸發條件」（如 Apple Pay 交易、簡訊、Email）。因此台帳通已把流程壓縮到極限：按一下就幫你複製專屬網址並直達捷徑自動化，只需設定一次就永久背景自動記帳！
        </p>
      </div>

      {/* 進階開發者規格與主畫面提示 */}
      <div className="glass-panel rounded-2xl p-3.5 space-y-2 text-[11px] text-slate-400">
        <p className="flex items-center gap-1.5 font-semibold text-slate-200">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          加入 iPhone 主畫面
        </p>
        <p>
          用 Safari 開啟本頁 → 底部「分享」→「加入主畫面」，結帳時一鍵亮出手機條碼載具與掃描發票。
        </p>

        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="flex w-full items-center justify-between border-t border-slate-800 pt-2 text-[10px] text-slate-500 hover:text-slate-300"
        >
          <span>檢視進階開發者 JSON Webhook 與純文字通知參數</span>
          {showAdvanced ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
        {showAdvanced && (
          <div className="rounded-xl bg-slate-950 p-2.5 font-mono text-[10px] text-slate-400 space-y-1">
            <p>GET {origin}/s/{cachedToken || 'twl_...'}?a=155&amp;m=星巴克&amp;c=玉山銀行&amp;fmt=text</p>
            <p>POST {origin}/api/ingest/shortcut</p>
            <p>Header: x-shortcut-key: {cachedToken || 'twl_...'}</p>
            <p>Body: {'{"mode":"auto","text":"..."}'}</p>
          </div>
        )}
      </div>
    </div>
  );
}
