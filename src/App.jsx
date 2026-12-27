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
  Barcode
} from 'lucide-react';
import {
  auth,
  db,
  OperationType,
  handleFirestoreError,
  signInWithGoogle,
  signOutUser,
  getStandaloneSignInUrl,
  isEmbeddedIframe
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
  const [authFallbackUrl, setAuthFallbackUrl] = useState('');
  const [authNotice, setAuthNotice] = useState('');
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

      if (!currentUser) {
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
        (err) => handleFirestoreError(err, OperationType.LIST, 'transactions')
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

  async function ensureSignedIn() {
    if (auth.currentUser) return auth.currentUser;
    setAuthNotice('');
    try {
      const signedIn = await signInWithGoogle();
      setAuthFallbackUrl('');
      return signedIn;
    } catch (err) {
      const code = err?.code || '';
      if (
        isEmbeddedIframe() ||
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/unauthorized-domain'
      ) {
        setAuthFallbackUrl(getStandaloneSignInUrl());
        setAuthNotice('目前瀏覽環境阻擋了登入視窗，請點擊下方「在瀏覽器中開啟並登入」。');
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
        <div className="mx-auto flex max-w-lg items-center justify-between px-4 pb-3 pt-1">
          <div className="flex items-center gap-2.5">
            <img src="/icon.svg" alt="台帳通" className="h-8 w-8 rounded-xl shadow" />
            <div>
              <h1 className="text-base font-bold tracking-tight text-white">台帳通</h1>
              <p className="text-[10px] text-emerald-400">iPhone 自動記帳・全銀行・LINE Pay・發票</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCarrierModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300 transition hover:bg-emerald-500/25 active:scale-95"
              title="顯示結帳用手機條碼載具"
            >
              <Barcode className="h-3.5 w-3.5" />
              載具
            </button>

            {authReady && (
              user ? (
                <button
                  type="button"
                  onClick={signOutUser}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-slate-600"
                >
                  <span className="max-w-[76px] truncate">{user.displayName || user.email}</span>
                  <LogOut className="h-3.5 w-3.5 text-slate-400" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={ensureSignedIn}
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                >
                  <LogIn className="h-3.5 w-3.5" /> 登入
                </button>
              )
            )}
          </div>
        </div>
      </header>

      {/* 內嵌預覽或阻擋彈窗時的外部開啟連結 */}
      {(authNotice || authFallbackUrl) && (
        <div className="mx-auto max-w-lg px-4 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
            <span>{authNotice}</span>
            {authFallbackUrl && (
              <a
                href={authFallbackUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3 py-1.5 font-bold text-slate-950"
              >
                Open in Browser to Sign In <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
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
