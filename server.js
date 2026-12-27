import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore, FieldValue } from 'firebase-admin/firestore';
import {
  parseAnyInput,
  evaluateDeduplication,
  LINE_PAY_STATUS_LABELS,
  FALLBACK_MOF_PERIODS,
  parseMofInvoiceRssXml
} from './shared/parsers/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const configPath = path.join(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));

const adminApp = getApps().length
  ? getApps()[0]
  : initializeApp({ projectId: firebaseConfig.projectId });

const adminAuth = getAdminAuth(adminApp);
const adminDb = getAdminFirestore(adminApp, firebaseConfig.firestoreDatabaseId);

const app = express();
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  next();
});
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '256kb' }));
app.use(express.text({ type: ['text/*', 'application/octet-stream'], limit: '256kb' }));

const LOTTERY_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
let lotteryCache = {
  fetchedAt: 0,
  source: 'fallback',
  periods: FALLBACK_MOF_PERIODS
};

async function getLatestMofLottery(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && lotteryCache.fetchedAt > 0 && now - lotteryCache.fetchedAt < LOTTERY_CACHE_TTL_MS) {
    return lotteryCache;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const resp = await fetch('https://invoice.etax.nat.gov.tw/invoice.xml', {
      signal: controller.signal,
      headers: { 'User-Agent': 'TW-Smart-Ledger/1.0' }
    });
    clearTimeout(timer);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const xml = await resp.text();
    const parsed = parseMofInvoiceRssXml(xml);
    if (parsed.length > 0) {
      lotteryCache = {
        fetchedAt: now,
        source: 'mof_live',
        periods: parsed
      };
      return lotteryCache;
    }
  } catch (err) {
    console.warn('MOF RSS fetch failed, using fallback periods:', err?.message || err);
  }
  return lotteryCache;
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

async function verifyBearerIdToken(req, res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({ error: '未提供登入驗證權杖' });
  }
  const idToken = header.slice(7).trim();
  if (!idToken) {
    return res.status(401).json({ error: '登入權杖無效' });
  }
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    req.user = decoded;
    return next();
  } catch (err) {
    console.error('verifyIdToken failed:', err?.message || err);
    return res.status(401).json({ error: '身分驗證失敗，請重新登入' });
  }
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'tw-smart-ledger', timestamp: new Date().toISOString() });
});

/**
 * 取得財政部稅務入口網最新統一發票開獎號碼（6 小時快取，離線自動降級）
 */
app.get('/api/invoice-lottery/latest', async (req, res) => {
  const force = req.query.refresh === '1';
  const data = await getLatestMofLottery(force);
  res.json({
    ok: true,
    source: data.source,
    updatedAt: data.fetchedAt ? new Date(data.fetchedAt).toISOString() : null,
    periods: data.periods
  });
});

/**
 * 產生或重新輪替使用者的 iPhone 捷徑自動化金鑰（僅回傳明文一次；雜湊僅存於純後端 automationKeySecrets 集合）
 */
app.post('/api/shortcut-key/rotate', verifyBearerIdToken, async (req, res) => {
  try {
    const uid = req.user.uid;
    const rawToken = `twl_${crypto.randomBytes(24).toString('base64url')}`;
    const keyHash = sha256Hex(rawToken);
    const keyPrefix = rawToken.slice(0, 12);
    const now = new Date().toISOString();

    const metaRef = adminDb.collection('automationKeys').doc(uid);
    const snap = await metaRef.get();
    const prevCount = snap.exists ? Number(snap.data()?.webhookCount || 0) : 0;

    // 停用舊雜湊金鑰（含相容舊版存放於 automationKeys.keyHash 的紀錄）
    const oldSecrets = await adminDb
      .collection('automationKeySecrets')
      .where('ownerId', '==', uid)
      .where('active', '==', true)
      .get();
    const batch = adminDb.batch();
    for (const docSnap of oldSecrets.docs) {
      batch.update(docSnap.ref, { active: false, updatedAt: now });
    }

    // 僅存放展示中繼資料於 automationKeys/{uid}（不含任何密鑰雜湊）
    batch.set(metaRef, {
      ownerId: uid,
      keyPrefix,
      active: true,
      webhookCount: prevCount,
      lastTriggeredAt: snap.exists ? snap.data()?.lastTriggeredAt || '' : '',
      updatedAt: now
    });

    // 僅存放雜湊於純後端集合 automationKeySecrets/{keyHash}
    batch.set(adminDb.collection('automationKeySecrets').doc(keyHash), {
      ownerId: uid,
      active: true,
      updatedAt: now
    });

    await batch.commit();

    return res.json({
      ok: true,
      token: rawToken,
      keyPrefix,
      active: true,
      updatedAt: now
    });
  } catch (err) {
    console.error('rotate key error:', err);
    return res.status(500).json({ error: '產生捷徑金鑰失敗，請稍後再試' });
  }
});

/**
 * 停用使用者的 iPhone 捷徑自動化金鑰
 */
app.delete('/api/shortcut-key', verifyBearerIdToken, async (req, res) => {
  try {
    const uid = req.user.uid;
    const now = new Date().toISOString();
    const batch = adminDb.batch();

    const metaRef = adminDb.collection('automationKeys').doc(uid);
    const snap = await metaRef.get();
    if (snap.exists) {
      batch.update(metaRef, { active: false, updatedAt: now });
    }

    const oldSecrets = await adminDb
      .collection('automationKeySecrets')
      .where('ownerId', '==', uid)
      .where('active', '==', true)
      .get();
    for (const docSnap of oldSecrets.docs) {
      batch.update(docSnap.ref, { active: false, updatedAt: now });
    }

    await batch.commit();
    return res.json({ ok: true, active: false });
  } catch (err) {
    console.error('revoke key error:', err);
    return res.status(500).json({ error: '停用捷徑金鑰失敗' });
  }
});

async function handleShortcutIngest(rawKey, payload, res) {
  try {
    const cleanKey = String(rawKey || '').trim();
    if (!cleanKey || !cleanKey.startsWith('twl_')) {
      return res.status(401).json({
        ok: false,
        bannerTitle: '台帳通驗證失敗',
        bannerBody: '請先在 App 內產生並填入有效的 iPhone 捷徑金鑰'
      });
    }

    const keyHash = sha256Hex(cleanKey);
    const secretSnap = await adminDb.collection('automationKeySecrets').doc(keyHash).get();

    if (!secretSnap.exists || secretSnap.data()?.active !== true) {
      return res.status(401).json({
        ok: false,
        bannerTitle: '台帳通金鑰已失效',
        bannerBody: '此捷徑金鑰不存在或已停用，請重新產生金鑰'
      });
    }

    const ownerId = secretSnap.data().ownerId;
    const keyMetaRef = adminDb.collection('automationKeys').doc(ownerId);

    const parsed = parseAnyInput(payload || {});
    if (!parsed.ok) {
      return res.status(200).json({
        ok: true,
        skipped: true,
        reason: parsed.reason || '已略過非消費訊息',
        bannerTitle: '台帳通已略過訊息',
        bannerBody: parsed.reason || '此訊息非刷卡消費或屬於 OTP 驗證碼'
      });
    }

    const tx = parsed.transaction;
    if (Array.isArray(tx.invoiceItems)) {
      tx.invoiceItems = tx.invoiceItems.slice(0, 10);
    }
    const now = new Date().toISOString();

    const recentSnap = await adminDb
      .collection('transactions')
      .where('ownerId', '==', ownerId)
      .limit(60)
      .get();

    const recentList = recentSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const dedup = evaluateDeduplication(tx, recentList);

    if (dedup.action === 'exact_duplicate') {
      return res.status(200).json({
        ok: true,
        skipped: true,
        dedupAction: 'exact_duplicate',
        matchedId: dedup.matchedId,
        bannerTitle: '台帳通：已略過重複紀錄',
        bannerBody: dedup.reason
      });
    }

    if (dedup.action === 'merge_reconcile' && dedup.matchedId) {
      const safePatch = { ...dedup.mergedPatch };
      if (typeof safePatch.note === 'string') safePatch.note = safePatch.note.slice(0, 500);
      if (Array.isArray(safePatch.invoiceItems)) safePatch.invoiceItems = safePatch.invoiceItems.slice(0, 10);
      await adminDb.collection('transactions').doc(dedup.matchedId).update({
        ...safePatch,
        updatedAt: now
      });
      await keyMetaRef.update({
        webhookCount: FieldValue.increment(1),
        lastTriggeredAt: now
      });
      return res.status(200).json({
        ok: true,
        reconciled: true,
        transactionId: dedup.matchedId,
        bannerTitle: `已配對合併：${tx.merchant}`,
        bannerBody: dedup.reason
      });
    }

    const docData = {
      ...tx,
      ownerId,
      createdAt: now,
      updatedAt: now
    };
    const createdRef = await adminDb.collection('transactions').add(docData);
    await keyMetaRef.update({
      webhookCount: FieldValue.increment(1),
      lastTriggeredAt: now
    });

    const lpTag = tx.isLinePay ? `｜${LINE_PAY_STATUS_LABELS[tx.linePayStatus] || 'LINE Pay'}` : '';
    const cardTag = tx.bankName ? `${tx.bankName}${tx.cardLast4 ? `(${tx.cardLast4})` : ''}` : '自動記帳';
    const bannerTitle = tx.paymentStatus === 'declined'
      ? `刷卡失敗提醒：${tx.merchant}`
      : tx.type === 'refund'
        ? `已記錄退款：${tx.merchant}`
        : `已自動記帳 NT$${tx.twdAmount}`;

    return res.status(201).json({
      ok: true,
      transactionId: createdRef.id,
      transaction: { id: createdRef.id, ...docData },
      bannerTitle,
      bannerBody: `${cardTag} · ${tx.merchant} ${tx.currency} ${tx.amount}${lpTag}`
    });
  } catch (err) {
    console.error('ingest shortcut error:', err?.message || 'internal_error');
    return res.status(500).json({
      ok: false,
      bannerTitle: '台帳通處理錯誤',
      bannerBody: '伺服器暫時無法寫入紀錄，請稍後再試'
    });
  }
}

function normalizeShortPayload(req) {
  const q = req.query || {};
  const body = req.body;
  const fromQuery = {
    mode: q.mode || (q.a || q.amount ? 'apple_pay' : 'auto'),
    amount: q.a ?? q.amount ?? undefined,
    merchant: q.m ?? q.merchant ?? '',
    cardName: q.c ?? q.card ?? q.cardName ?? '',
    sender: q.s ?? q.sender ?? '',
    text: q.t ?? q.text ?? ''
  };

  if (typeof body === 'string' && body.trim()) {
    return {
      ...fromQuery,
      mode: q.mode || 'auto',
      text: body.trim()
    };
  }
  if (body && typeof body === 'object' && Object.keys(body).length > 0) {
    return {
      ...fromQuery,
      ...body,
      amount: body.amount ?? body.a ?? fromQuery.amount,
      merchant: body.merchant ?? body.m ?? fromQuery.merchant,
      cardName: body.cardName ?? body.card ?? body.c ?? fromQuery.cardName,
      sender: body.sender ?? body.s ?? fromQuery.sender,
      text: body.text ?? body.message ?? body.t ?? fromQuery.text
    };
  }
  return fromQuery;
}

/**
 * 超簡化 iPhone 捷徑短網址端點（免標頭、免 JSON）：
 *  - GET  /s/:key?a=155&m=星巴克&c=玉山銀行  （Apple Pay 免展開進階設定）
 *  - POST /s/:key  （純文字 body 直接送入銀行簡訊／Email／LINE Pay 截圖文字）
 */
app.get('/s/:key', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  return handleShortcutIngest(req.params.key, normalizeShortPayload(req), res);
});

app.post('/s/:key', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  return handleShortcutIngest(req.params.key, normalizeShortPayload(req), res);
});

/**
 * 標準 iPhone「捷徑」自動化 JSON Webhook 端點（Header: x-shortcut-key）
 */
app.post('/api/ingest/shortcut', async (req, res) => {
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const rawKey = bearer || String(req.headers['x-shortcut-key'] || req.body?.shortcutKey || '').trim();
  return handleShortcutIngest(rawKey, req.body || {}, res);
});

// 靜態資源與 SPA 路由
const distDir = path.join(__dirname, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir, { maxAge: '1h' }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/s/')) return next();
    return res.sendFile(path.join(distDir, 'index.html'));
  });
}

const port = Number(process.env.PORT || 8080);
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.listen(port, host, () => {
  console.log(`TW Smart Ledger listening on http://localhost:${port}`);
});
