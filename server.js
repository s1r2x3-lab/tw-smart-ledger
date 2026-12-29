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
app.use(
  express.text({
    type: ['text/*', 'application/octet-stream', 'multipart/form-data', 'message/rfc822'],
    limit: '512kb'
  })
);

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
      recentEvents: snap.exists && Array.isArray(snap.data()?.recentEvents) ? snap.data().recentEvents : [],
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

function sendShortcutResponse(res, statusCode, payload, plainText = false) {
  if (plainText) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    const lines = [payload.bannerTitle, payload.bannerBody].filter(Boolean);
    return res.status(statusCode).send(lines.join('\n') || '台帳通已處理');
  }
  return res.status(statusCode).json(payload);
}

async function recordWebhookEvent(keyMetaRef, event, incrementCount = false) {
  try {
    const snap = await keyMetaRef.get();
    if (!snap.exists) return;
    const prev = Array.isArray(snap.data()?.recentEvents) ? snap.data().recentEvents : [];
    const nextEvents = [
      {
        at: event.at,
        status: String(event.status || 'info').slice(0, 24),
        channel: String(event.channel || 'auto').slice(0, 24),
        summary: String(event.summary || '').slice(0, 120)
      },
      ...prev
    ].slice(0, 5);
    const patch = {
      lastTriggeredAt: event.at,
      recentEvents: nextEvents,
      updatedAt: event.at
    };
    if (incrementCount) {
      patch.webhookCount = FieldValue.increment(1);
    }
    await keyMetaRef.update(patch);
  } catch (err) {
    console.warn('recordWebhookEvent failed:', err?.message || err);
  }
}

async function handleShortcutIngest(rawKey, payload, res, options = {}) {
  const plainText = options.plainText === true;
  try {
    const cleanKey = String(rawKey || '').trim();
    if (!cleanKey || !cleanKey.startsWith('twl_')) {
      return sendShortcutResponse(res, 401, {
        ok: false,
        bannerTitle: '台帳通驗證失敗',
        bannerBody: '請先在 App 內產生並填入有效的 iPhone 捷徑金鑰'
      }, plainText);
    }

    const keyHash = sha256Hex(cleanKey);
    const secretSnap = await adminDb.collection('automationKeySecrets').doc(keyHash).get();

    if (!secretSnap.exists || secretSnap.data()?.active !== true) {
      return sendShortcutResponse(res, 401, {
        ok: false,
        bannerTitle: '台帳通金鑰已失效',
        bannerBody: '此捷徑金鑰不存在或已停用，請重新產生金鑰'
      }, plainText);
    }

    const ownerId = secretSnap.data().ownerId;
    const keyMetaRef = adminDb.collection('automationKeys').doc(ownerId);
    const now = new Date().toISOString();

    const parsed = parseAnyInput(payload || {});
    if (!parsed.ok) {
      await recordWebhookEvent(keyMetaRef, {
        at: now,
        status: 'skipped',
        channel: payload?.mode || 'auto',
        summary: parsed.reason || '已略過非消費訊息'
      });
      return sendShortcutResponse(res, 200, {
        ok: true,
        skipped: true,
        reason: parsed.reason || '已略過非消費訊息',
        bannerTitle: '台帳通已略過訊息',
        bannerBody: parsed.reason || '此訊息非刷卡消費或屬於 OTP 驗證碼'
      }, plainText);
    }

    const tx = parsed.transaction;
    if (Array.isArray(tx.invoiceItems)) {
      tx.invoiceItems = tx.invoiceItems.slice(0, 10);
    }

    const recentSnap = await adminDb
      .collection('transactions')
      .where('ownerId', '==', ownerId)
      .limit(60)
      .get();

    const recentList = recentSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const dedup = evaluateDeduplication(tx, recentList);

    if (dedup.action === 'exact_duplicate') {
      await recordWebhookEvent(keyMetaRef, {
        at: now,
        status: 'duplicate',
        channel: tx.sourceChannel,
        summary: `略過重複：${tx.merchant} NT$${tx.twdAmount}`
      });
      return sendShortcutResponse(res, 200, {
        ok: true,
        skipped: true,
        dedupAction: 'exact_duplicate',
        matchedId: dedup.matchedId,
        bannerTitle: '台帳通：已略過重複紀錄',
        bannerBody: dedup.reason
      }, plainText);
    }

    if (dedup.action === 'merge_reconcile' && dedup.matchedId) {
      const safePatch = { ...dedup.mergedPatch };
      if (typeof safePatch.note === 'string') safePatch.note = safePatch.note.slice(0, 500);
      if (Array.isArray(safePatch.invoiceItems)) safePatch.invoiceItems = safePatch.invoiceItems.slice(0, 10);
      await adminDb.collection('transactions').doc(dedup.matchedId).update({
        ...safePatch,
        updatedAt: now
      });
      await recordWebhookEvent(
        keyMetaRef,
        {
          at: now,
          status: 'reconciled',
          channel: tx.sourceChannel,
          summary: `自動配對：${tx.merchant} NT$${tx.twdAmount}`
        },
        true
      );
      return sendShortcutResponse(res, 200, {
        ok: true,
        reconciled: true,
        transactionId: dedup.matchedId,
        bannerTitle: `已配對合併：${tx.merchant}`,
        bannerBody: dedup.reason
      }, plainText);
    }

    const docData = {
      ...tx,
      ownerId,
      createdAt: now,
      updatedAt: now
    };
    const createdRef = await adminDb.collection('transactions').add(docData);
    await recordWebhookEvent(
      keyMetaRef,
      {
        at: now,
        status: 'created',
        channel: tx.sourceChannel,
        summary: `已記帳：${tx.bankName || '刷卡'} · ${tx.merchant} NT$${tx.twdAmount}`
      },
      true
    );

    const lpTag = tx.isLinePay ? `｜${LINE_PAY_STATUS_LABELS[tx.linePayStatus] || 'LINE Pay'}` : '';
    const cardTag = tx.bankName ? `${tx.bankName}${tx.cardLast4 ? `(${tx.cardLast4})` : ''}` : '自動記帳';
    const bannerTitle = tx.paymentStatus === 'declined'
      ? `刷卡失敗提醒：${tx.merchant}`
      : tx.type === 'refund'
        ? `已記錄退款：${tx.merchant}`
        : `已自動記帳 NT$${tx.twdAmount}`;

    return sendShortcutResponse(res, 201, {
      ok: true,
      transactionId: createdRef.id,
      transaction: { id: createdRef.id, ...docData },
      bannerTitle,
      bannerBody: `${cardTag} · ${tx.merchant} ${tx.currency} ${tx.amount}${lpTag}`
    }, plainText);
  } catch (err) {
    console.error('ingest shortcut error:', err?.message || 'internal_error');
    return sendShortcutResponse(res, 500, {
      ok: false,
      bannerTitle: '台帳通處理錯誤',
      bannerBody: '伺服器暫時無法寫入紀錄，請稍後再試'
    }, plainText);
  }
}

function cleanQueryStr(v) {
  return typeof v === 'string' ? v.trim() : '';
}

function extractMultipartText(rawBody = '') {
  if (!rawBody || !rawBody.includes('Content-Disposition:')) return rawBody;
  const parts = rawBody.split(/--[^\r\n]+/);
  const texts = [];
  for (const part of parts) {
    const idx = part.indexOf('\r\n\r\n');
    if (idx === -1) continue;
    const header = part.slice(0, idx);
    if (/content-type:\s*image\//i.test(header)) continue;
    const val = part.slice(idx + 4).replace(/\r\n$/, '').trim();
    if (val) texts.push(val);
  }
  return texts.join('\n').trim() || rawBody;
}

function normalizeShortPayload(req) {
  const q = req.query || {};
  const body = req.body;
  const rawAmt = q.a ?? q.amount;
  const fromQuery = {
    mode: cleanQueryStr(q.mode) || (rawAmt !== undefined && String(rawAmt).trim() !== '' ? 'apple_pay' : 'auto'),
    amount: rawAmt !== undefined ? String(rawAmt).trim() : undefined,
    currency: cleanQueryStr(q.cur || q.currency) || undefined,
    merchant: cleanQueryStr(q.m || q.merchant),
    cardName: cleanQueryStr(q.c || q.card || q.cardName),
    sender: cleanQueryStr(q.s || q.sender),
    text: cleanQueryStr(q.t || q.text)
  };

  if (typeof body === 'string' && body.trim()) {
    const trimmed = body.trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const parsedJson = JSON.parse(trimmed);
        if (parsedJson && typeof parsedJson === 'object') {
          return {
            ...fromQuery,
            ...parsedJson,
            amount: parsedJson.amount ?? parsedJson.a ?? fromQuery.amount,
            currency: parsedJson.currency ?? parsedJson.cur ?? fromQuery.currency,
            merchant: parsedJson.merchant ?? parsedJson.m ?? fromQuery.merchant,
            cardName: parsedJson.cardName ?? parsedJson.card ?? parsedJson.c ?? fromQuery.cardName,
            sender: parsedJson.sender ?? parsedJson.s ?? fromQuery.sender,
            text: parsedJson.text ?? parsedJson.message ?? parsedJson.t ?? fromQuery.text
          };
        }
      } catch {
        // 非 JSON 則依純文字／multipart 處理
      }
    }
    return {
      ...fromQuery,
      mode: cleanQueryStr(q.mode) || 'auto',
      text: extractMultipartText(trimmed)
    };
  }
  if (body && typeof body === 'object' && Object.keys(body).length > 0) {
    const knownText = body.text ?? body.message ?? body.body ?? body.content ?? body.t;
    const knownAmount = body.amount ?? body.a;
    // 若 iOS 捷徑用 x-www-form-urlencoded 送出整段原始簡訊，整段文字常會變成唯一 key
    let fallbackText = fromQuery.text;
    if (!knownText && knownAmount === undefined) {
      const entries = Object.entries(body)
        .map(([k, v]) => (v ? `${k}=${v}` : k))
        .filter(Boolean);
      if (entries.length > 0) {
        fallbackText = entries.join('\n').trim();
      }
    }
    return {
      ...fromQuery,
      ...body,
      amount: knownAmount ?? fromQuery.amount,
      currency: body.currency ?? body.cur ?? fromQuery.currency,
      merchant: body.merchant ?? body.m ?? fromQuery.merchant,
      cardName: body.cardName ?? body.card ?? body.c ?? fromQuery.cardName,
      sender: body.sender ?? body.s ?? fromQuery.sender,
      text: knownText ?? fallbackText
    };
  }
  return fromQuery;
}

/**
 * 超簡化 iPhone 捷徑短網址端點（免標頭、免 JSON）：
 *  - GET  /s/:key?a=155&m=星巴克&c=玉山銀行  （Apple Pay 免展開進階設定）
 *  - POST /s/:key  （純文字 body 直接送入銀行簡訊／Email／LINE Pay 截圖文字）
 *  - 可選 ?fmt=text 直接回傳適合 iPhone 通知橫幅的純文字
 */
app.get('/s/:key', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const plainText = String(req.query?.fmt || '').toLowerCase() === 'text';
  return handleShortcutIngest(req.params.key, normalizeShortPayload(req), res, { plainText });
});

app.post('/s/:key', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const plainText = String(req.query?.fmt || '').toLowerCase() === 'text';
  return handleShortcutIngest(req.params.key, normalizeShortPayload(req), res, { plainText });
});

/**
 * 標準 iPhone「捷徑」自動化 JSON Webhook 端點（Header: x-shortcut-key）
 */
app.post('/api/ingest/shortcut', async (req, res) => {
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const rawKey = bearer || String(req.headers['x-shortcut-key'] || req.body?.shortcutKey || '').trim();
  const plainText = String(req.query?.fmt || '').toLowerCase() === 'text';
  return handleShortcutIngest(rawKey, req.body || {}, res, { plainText });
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
