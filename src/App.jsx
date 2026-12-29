import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where
} from 'firebase/firestore';
import {
  LayoutDashboard,
  Camera,
  Sparkles,
  ListOrdered,
  Smartphone,
  LogIn,
  LogOut,
  ExternalLink,
  Barcode,
  Loader2,
  X
} from 'lucide-react';
import {
  auth,
  db,
  OperationType,
  handleFirestoreError,
  signInWithGoogle,
  signOutUser,
  getStandaloneSignInUrl,
  isEmbeddedIframe,
  isIosStandalonePwa,
  isInAppWebView
} from './firebase.js';
import {
  computeReplayKey,
  evaluateDeduplication,
  FALLBACK_MOF_PERIODS
} from '../shared/parsers/index.js';
import OverviewTab from './components/OverviewTab.jsx';
import InvoiceScannerTab from './components/InvoiceScannerTab.jsx';
import SmartDetectTab from './components/SmartDetectTab.jsx';
import TransactionsTab from './components/TransactionsTab.jsx';
import ShortcutsGuideTab from './components/ShortcutsGuideTab.jsx';
import { CarrierCheckoutModal } from './components/CarrierBarcodeSvg.jsx';
import { clearAccessToken } from './services/googleAuth.js';

const TABS = [
  { id: 'overview', label: '總覽', icon: LayoutDashboard },
  { id: 'scan', label: '掃發票', icon: Camera },
  { id: 'detect', label: '銀行/LINE', icon: Sparkles },
  { id: 'records', label: '明細', icon: ListOrdered },
  { id: 'shortcuts', label: 'iPhone捷徑', icon: Smartphone }
];

export default function App() {
  const [activeTab, setActiveTab] = useState('overview');
  const [scanSubMode, setScanSubMode] = useState('qr');
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authFallbackUrl, setAuthFallbackUrl] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [showForcePopupBtn, setShowForcePopupBtn] = useState(false);
  const [transactions, setTransactions] = useState([]);
  const [keyStatus, setKeyStatus] = useState(null);
  const [preference, setPreference] = useState(null);
  const [carrierModalOpen, setCarrierModalOpen] = useState(false);
  const [lotteryData, setLotteryData] = useState({
    source: 'fallback',
    updatedAt: null,
    periods: FALLBACK_MOF_PERIODS
  });
  const [refreshingLottery, setRefreshingLottery] = useState(false);

  const fetchLotteryNumbers = useCallback(async (forceRefresh = false) => {
    setRefreshingLottery(true);
    try {
      const resp = await fetch(`/api/invoice-lottery/latest${forceRefresh ? '?refresh=1' : ''}`);
      if (resp.ok) {
        const data = await resp.json();
        if (Array.isArray(data.periods) && data.periods.length > 0) {
          setLotteryData({
            source: data.source || 'mof_live',
            updatedAt: data.updatedAt || null,
            periods: data.periods
          });
        }
      }
    } catch {
      // 保留內建最新期別，不影響使用
    } finally {
      setRefreshingLottery(false);
    }
  }, []);

  useEffect(() => {
    fetchLotteryNumbers(false);
  }, [fetchLotteryNumbers]);

  useEffect(() => {
    let unsubTx = null;
    let unsubKey = null;
    let unsubPref = null;

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      unsubTx?.();
      unsubKey?.();
      unsubPref?.();
      unsubTx = null;
      unsubKey = null;
      unsubPref = null;

      setUser(currentUser);
      setAuthReady(true);
      if (currentUser) {
        setSigningIn(false);
        setAuthNotice('');
        setAuthFallbackUrl('');
        setShowForcePopupBtn(false);
      }

      if (!currentUser) {
        clearAccessToken();
        setTransactions([]);
        setKeyStatus(null);
        setPreference(null);
        return;
      }

      const txQuery = query(
        collection(db, 'transactions'),
        where('ownerId', '==', currentUser.uid)
      );
      unsubTx = onSnapshot(
        txQuery,
        (snap) => {
          const rows = snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .sort((a, b) => String(b.transactionDate || '').localeCompare(String(a.transactionDate || '')));
          setTransactions(rows);
        },
        (err) => {
          setAuthNotice(`讀取雲端帳本時發生錯誤：${err?.message || '請重新整理頁面'}`);
          handleFirestoreError(err, OperationType.LIST, 'transactions');
        }
      );

      unsubKey = onSnapshot(
        doc(db, 'automationKeys', currentUser.uid),
        (snap) => {
          setKeyStatus(snap.exists() ? snap.data() : null);
        },
        (err) => handleFirestoreError(err, OperationType.GET, `automationKeys/${currentUser.uid}`)
      );

      unsubPref = onSnapshot(
        doc(db, 'userPreferences', currentUser.uid),
        (snap) => {
          setPreference(snap.exists() ? snap.data() : null);
        },
        (err) => handleFirestoreError(err, OperationType.GET, `userPreferences/${currentUser.uid}`)
      );
    });

    return () => {
      unsubAuth();
      unsubTx?.();
      unsubKey?.();
      unsubPref?.();
    };
  }, []);

  async function ensureSignedIn(forceArg = false) {
    const forcePopup = forceArg === true;
    if (auth.currentUser) return auth.currentUser;
    if (signingIn && !forcePopup) return null;

    // 偵測 iOS 主畫面全螢幕 PWA 或 LINE/FB 內建瀏覽器，避免直接開啟彈窗造成死當白畫面
    if (!forcePopup && (isIosStandalonePwa() || isInAppWebView())) {
      setAuthFallbackUrl(getStandaloneSignInUrl());
      setShowForcePopupBtn(true);
      setAuthNotice(
        isInAppWebView()
          ? '偵測到您正使用 App 內建瀏覽器（如 LINE／FB），Google 安全政策會阻擋登入視窗。請點擊下方按鈕改用 Safari 開啟登入。'
          : '偵測到您從 iPhone 主畫面全螢幕開啟。iOS 系統會切斷主畫面 WebApp 的 Google 登入彈窗導致卡住，建議先點下方按鈕用 Safari 瀏覽器開啟並完成登入！'
      );
      return null;
    }

    setSigningIn(true);
    setAuthNotice('');
    setShowForcePopupBtn(false);

    // 12 秒卡住保護：若 Safari 封鎖或彈窗失去回應，自動解鎖畫面並顯示恢復按鈕
    const hangTimer = setTimeout(() => {
      if (!auth.currentUser) {
        setSigningIn(false);
        setAuthFallbackUrl(getStandaloneSignInUrl());
        setAuthNotice(
          'Google 登入視窗回應較慢或被瀏覽器阻擋。請檢查 iPhone「設定 → Safari → 關閉阻擋彈出式視窗」，或點擊下方按鈕於 Safari 新視窗開啟登入。'
        );
      }
    }, 12000);

    try {
      const signedIn = await signInWithGoogle();
      clearTimeout(hangTimer);
      setSigningIn(false);
      setAuthFallbackUrl('');
      setAuthNotice('');
      return signedIn;
    } catch (err) {
      clearTimeout(hangTimer);
      setSigningIn(false);
      const code = err?.code || '';
      if (
        isEmbeddedIframe() ||
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/unauthorized-domain'
      ) {
        setAuthFallbackUrl(getStandaloneSignInUrl());
        setAuthNotice(
          code === 'auth/popup-blocked'
            ? '瀏覽器阻擋了 Google 登入視窗，請允許彈出式視窗，或點擊下方按鈕在瀏覽器中開啟登入。'
            : '登入視窗已關閉或被目前環境限制，請點擊下方按鈕於 Safari 瀏覽器開啟並登入。'
        );
      } else {
        setAuthNotice(`登入未完成：${err?.message || '請再試一次'}`);
      }
      return null;
    }
  }

  async function handleSavePreference({ carrierCode = '', carrierAlias = '', donateCode = '' }) {
    const activeUser = await ensureSignedIn();
    if (!activeUser) return false;

    const now = new Date().toISOString();
    const payload = {
      ownerId: activeUser.uid,
      carrierCode: String(carrierCode || '').toUpperCase().slice(0, 8),
      carrierAlias: String(carrierAlias || '我的手機條碼').slice(0, 40),
      donateCode: String(donateCode || '').slice(0, 8),
      updatedAt: now
    };
    try {
      await setDoc(doc(db, 'userPreferences', activeUser.uid), payload);
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `userPreferences/${activeUser.uid}`);
    }
  }

  async function handleSaveTransaction(txInput) {
    const activeUser = await ensureSignedIn();
    if (!activeUser) return { ok: false };

    const now = new Date().toISOString();
    const prepared = {
      ownerId: activeUser.uid,
      amount: Number(txInput.amount || 0),
      currency: String(txInput.currency || 'TWD').toUpperCase().slice(0, 3),
      twdAmount: Number(txInput.twdAmount ?? txInput.amount ?? 0),
      type: txInput.type || 'expense',
      merchant: String(txInput.merchant || '未命名消費').slice(0, 120),
      category: String(txInput.category || '其他消費').slice(0, 32),
      transactionDate: String(txInput.transactionDate || now).slice(0, 40),
      sourceChannel: String(txInput.sourceChannel || 'manual').slice(0, 32),
      paymentStatus: String(txInput.paymentStatus || 'approved').slice(0, 32),
      bankCode: String(txInput.bankCode || '').slice(0, 12),
      bankName: String(txInput.bankName || '').slice(0, 48),
      cardLast4: /^[0-9]{4}$/.test(String(txInput.cardLast4 || '')) ? String(txInput.cardLast4) : '',
      isLinePay: Boolean(txInput.isLinePay),
      linePayStatus: String(txInput.linePayStatus || 'none').slice(0, 32),
      linePointsUsed: Number(txInput.linePointsUsed || 0),
      cardPaidAmount: Number(txInput.cardPaidAmount || 0),
      invoiceNumber: String(txInput.invoiceNumber || '').slice(0, 20),
      invoiceType: String(txInput.invoiceType || 'none').slice(0, 24),
      sellerTaxId: /^[0-9]{8}$/.test(String(txInput.sellerTaxId || '')) ? String(txInput.sellerTaxId) : '',
      invoiceItems: Array.isArray(txInput.invoiceItems)
        ? txInput.invoiceItems.slice(0, 10).map((it) => ({
            name: String(it?.name || '品項').slice(0, 60),
            quantity: Math.min(100000, Math.max(0, Number(it?.quantity) || 0)),
            unitPrice: Math.min(100000000, Math.max(0, Number(it?.unitPrice) || 0))
          }))
        : [],
      reconciled: Boolean(txInput.reconciled),
      replayKey:
        txInput.replayKey ||
        computeReplayKey({
          sourceChannel: txInput.sourceChannel || 'manual',
          amount: Number(txInput.amount || 0),
          currency: txInput.currency || 'TWD',
          merchant: txInput.merchant || '',
          bankCode: txInput.bankCode || '',
          invoiceNumber: txInput.invoiceNumber || '',
          dateBucket: String(txInput.transactionDate || now).slice(0, 16)
        }),
      note: String(txInput.note || '').slice(0, 500),
      createdAt: now,
      updatedAt: now
    };

    const dedup = evaluateDeduplication(prepared, transactions);
    if (dedup.action === 'exact_duplicate') {
      return { ok: true, skipped: true, message: dedup.reason };
    }

    if (dedup.action === 'merge_reconcile' && dedup.matchedId) {
      const safePatch = { ...dedup.mergedPatch };
      if (typeof safePatch.note === 'string') safePatch.note = safePatch.note.slice(0, 500);
      if ('cardLast4' in safePatch && !/^[0-9]{4}$/.test(String(safePatch.cardLast4 || ''))) {
        safePatch.cardLast4 = '';
      }
      if ('sellerTaxId' in safePatch && !/^[0-9]{8}$/.test(String(safePatch.sellerTaxId || ''))) {
        safePatch.sellerTaxId = '';
      }
      if (Array.isArray(safePatch.invoiceItems)) {
        safePatch.invoiceItems = safePatch.invoiceItems.slice(0, 10).map((it) => ({
          name: String(it?.name || '品項').slice(0, 60),
          quantity: Math.min(100000, Math.max(0, Number(it?.quantity) || 0)),
          unitPrice: Math.min(100000000, Math.max(0, Number(it?.unitPrice) || 0))
        }));
      }
      try {
        await updateDoc(doc(db, 'transactions', dedup.matchedId), {
          ...safePatch,
          updatedAt: now
        });
        return { ok: true, reconciled: true, message: dedup.reason };
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `transactions/${dedup.matchedId}`);
      }
    }

    try {
      await addDoc(collection(db, 'transactions'), prepared);
      return { ok: true };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'transactions');
    }
  }

  async function handleUpdateTransaction(txId, patch) {
    if (!auth.currentUser || !txId) return { ok: false };
    const existing = transactions.find((t) => t.id === txId);
    if (!existing) return { ok: false };

    const now = new Date().toISOString();
    const nextAmount = Number(patch.amount ?? existing.amount ?? 0);
    const nextIsLinePay = Boolean(patch.isLinePay ?? existing.isLinePay);
    const nextPts = nextIsLinePay ? Math.max(0, Number(patch.linePointsUsed ?? existing.linePointsUsed ?? 0)) : 0;
    const nextLpStatus = !nextIsLinePay
      ? 'none'
      : nextPts >= nextAmount
        ? 'paid_points_only'
        : nextPts > 0
          ? 'paid_mixed_points'
          : (patch.linePayStatus && patch.linePayStatus !== 'none' ? patch.linePayStatus : 'paid_credit_card');

    const safeUpdate = {
      amount: nextAmount,
      twdAmount: Number(patch.twdAmount ?? (existing.currency === 'TWD' ? nextAmount : existing.twdAmount ?? nextAmount)),
      merchant: String(patch.merchant ?? existing.merchant ?? '未命名消費').trim().slice(0, 120) || '未命名消費',
      category: String(patch.category ?? existing.category ?? '其他消費').trim().slice(0, 32) || '其他消費',
      transactionDate: String(patch.transactionDate ?? existing.transactionDate ?? now).slice(0, 40),
      bankCode: String(patch.bankCode ?? existing.bankCode ?? '').slice(0, 12),
      bankName: String(patch.bankName ?? existing.bankName ?? '').slice(0, 48),
      cardLast4: /^[0-9]{4}$/.test(String(patch.cardLast4 ?? '')) ? String(patch.cardLast4) : '',
      isLinePay: nextIsLinePay,
      linePayStatus: nextLpStatus,
      linePointsUsed: nextPts,
      cardPaidAmount: Math.max(0, nextAmount - nextPts),
      note: String(patch.note ?? existing.note ?? '').trim().slice(0, 500),
      updatedAt: now
    };

    try {
      await updateDoc(doc(db, 'transactions', txId), safeUpdate);
      return { ok: true };
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `transactions/${txId}`);
      return { ok: false };
    }
  }

  async function handleDeleteTransaction(txId) {
    if (!auth.currentUser || !txId) return;
    try {
      await deleteDoc(doc(db, 'transactions', txId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `transactions/${txId}`);
    }
  }

  function openLotteryAndCarrier() {
    setScanSubMode('lottery');
    setActiveTab('scan');
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* 頂部導覽列 */}
      <header className="safe-top sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-2 px-4 pb-3 pt-1">
          <div className="flex min-w-0 items-center gap-2.5">
            <img src="/icon.svg" alt="台帳通" className="h-8 w-8 shrink-0 rounded-xl shadow" />
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold leading-tight tracking-tight text-white">台帳通</h1>
              <p className="truncate text-[10px] text-emerald-400">自動記帳・全銀行・LINE Pay・發票</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCarrierModalOpen(true)}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300 transition hover:bg-emerald-500/25 active:scale-95"
              title="顯示結帳用手機條碼載具"
            >
              <Barcode className="h-3.5 w-3.5 shrink-0" />
              <span>載具</span>
            </button>

            {authReady && (
              user ? (
                <button
                  type="button"
                  onClick={signOutUser}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-700/80 bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-slate-600"
                >
                  <span className="max-w-[74px] truncate">{user.displayName || user.email}</span>
                  <LogOut className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => ensureSignedIn()}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-70"
                >
                  {signingIn ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LogIn className="h-3.5 w-3.5" />}
                  {signingIn ? '登入中…' : '登入'}
                </button>
              )
            )}
          </div>
        </div>
      </header>

      {/* 內嵌預覽、iOS 主畫面全螢幕或阻擋彈窗時的恢復提示 */}
      {(authNotice || authFallbackUrl) && (
        <div className="mx-auto max-w-lg px-4 pt-3">
          <div className="space-y-2.5 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-100">
            <div className="flex items-start justify-between gap-2">
              <span className="leading-relaxed">{authNotice}</span>
              <button
                type="button"
                onClick={() => {
                  setAuthNotice('');
                  setAuthFallbackUrl('');
                  setShowForcePopupBtn(false);
                  setSigningIn(false);
                }}
                className="shrink-0 rounded-lg p-1 text-amber-300 hover:bg-amber-500/20"
                aria-label="關閉提示"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {authFallbackUrl && (
                <>
                  <a
                    href={authFallbackUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3 py-1.5 font-bold text-slate-950"
                  >
                    Open in Browser to Sign In <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(authFallbackUrl).catch(() => {});
                      setAuthNotice('已複製網址！請切到 iPhone 的 Safari 瀏覽器貼上即可正常 Google 登入。');
                    }}
                    className="rounded-xl border border-amber-400/60 bg-slate-900/70 px-3 py-1.5 font-semibold text-amber-200"
                  >
                    複製網址到 Safari 開啟
                  </button>
                </>
              )}
              {showForcePopupBtn && (
                <button
                  type="button"
                  onClick={() => ensureSignedIn(true)}
                  className="rounded-xl border border-amber-400/40 px-3 py-1.5 font-semibold text-amber-200/80 hover:bg-amber-500/20"
                >
                  仍嘗試直接登入
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 主要內容區 */}
      <main className="mx-auto max-w-lg px-4 pb-28 pt-4">
        {activeTab === 'overview' && (
          <OverviewTab
            user={user}
            transactions={transactions}
            lotteryData={lotteryData}
            preference={preference}
            onNavigate={(tab) => {
              if (tab === 'scan') setScanSubMode('qr');
              setActiveTab(tab);
            }}
            onOpenLottery={openLotteryAndCarrier}
            onOpenCheckoutBarcode={() => setCarrierModalOpen(true)}
            onSaveTransaction={handleSaveTransaction}
            onSignIn={ensureSignedIn}
          />
        )}
        {activeTab === 'scan' && (
          <InvoiceScannerTab
            onSaveTransaction={handleSaveTransaction}
            initialSubMode={scanSubMode}
            transactions={transactions}
            lotteryData={lotteryData}
            onRefreshLottery={() => fetchLotteryNumbers(true)}
            refreshingLottery={refreshingLottery}
            preference={preference}
            onSavePreference={handleSavePreference}
            onOpenCheckoutBarcode={() => setCarrierModalOpen(true)}
          />
        )}
        {activeTab === 'detect' && (
          <SmartDetectTab onSaveTransaction={handleSaveTransaction} />
        )}
        {activeTab === 'records' && (
          <TransactionsTab
            transactions={transactions}
            onDeleteTransaction={handleDeleteTransaction}
            onUpdateTransaction={handleUpdateTransaction}
            onSaveTransaction={handleSaveTransaction}
          />
        )}
        {activeTab === 'shortcuts' && (
          <ShortcutsGuideTab
            user={user}
            keyStatus={keyStatus}
            onSignIn={ensureSignedIn}
          />
        )}
      </main>

      {/* 全螢幕結帳載具條碼視窗 */}
      <CarrierCheckoutModal
        open={carrierModalOpen}
        onClose={() => setCarrierModalOpen(false)}
        preference={preference}
        onGoSetup={openLotteryAndCarrier}
      />

      {/* iPhone 底部 Tab Bar */}
      <nav className="safe-bottom fixed bottom-0 left-0 right-0 z-30 border-t border-slate-800/80 bg-slate-950/90 backdrop-blur-xl">
        <div className="mx-auto grid max-w-lg grid-cols-5 px-2 pt-2">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center gap-1 rounded-xl py-1 transition ${
                  active ? 'text-emerald-400' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className={`h-5 w-5 ${active ? 'scale-110' : ''} transition-transform`} />
                <span className="text-[10px] font-medium">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
