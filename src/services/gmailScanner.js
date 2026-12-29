import { fetchWorkspaceApi } from './googleAuth.js';
import { parseAnyInput, cleanNotificationText } from '../../shared/parsers/index.js';

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

function decodeBase64UrlUtf8(data = '') {
  if (!data) return '';
  try {
    const b64 = data.replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
    const binary = atob(b64 + pad);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

function extractBodyFromPayload(payload) {
  if (!payload) return '';
  const plainParts = [];
  const htmlParts = [];

  function walk(part) {
    if (!part) return;
    const mime = String(part.mimeType || '').toLowerCase();
    if (part.body?.data) {
      const decoded = decodeBase64UrlUtf8(part.body.data);
      if (mime.includes('text/plain')) {
        plainParts.push(decoded);
      } else if (mime.includes('text/html')) {
        htmlParts.push(decoded);
      } else if (!mime || mime.startsWith('text/')) {
        plainParts.push(decoded);
      }
    }
    if (Array.isArray(part.parts)) {
      for (const child of part.parts) {
        walk(child);
      }
    }
  }

  walk(payload);

  const plainText = plainParts.join('\n').trim();
  if (plainText.length >= 20) {
    return cleanNotificationText(plainText);
  }
  const htmlText = htmlParts.join('\n').trim();
  if (htmlText) {
    return cleanNotificationText(htmlText);
  }
  return cleanNotificationText(plainText);
}

function getHeader(headers = [], name = '') {
  const target = name.toLowerCase();
  const found = headers.find((h) => String(h.name || '').toLowerCase() === target);
  return found ? String(found.value || '').trim() : '';
}

function parseEmailIsoDate(dateHeader, internalDateMs) {
  if (internalDateMs && Number.isFinite(Number(internalDateMs))) {
    return new Date(Number(internalDateMs)).toISOString();
  }
  if (dateHeader) {
    const parsed = new Date(dateHeader);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  return new Date().toISOString();
}

/**
 * 一鍵掃描使用者 Gmail 中的台灣銀行刷卡與 LINE Pay 消費通知信（唯讀）
 */
export async function scanGmailBankNotifications({ days = 30, maxMessages = 35, onProgress } = {}) {
  const safeDays = Math.max(1, Math.min(180, Number(days) || 30));
  const safeMax = Math.max(5, Math.min(60, Number(maxMessages) || 35));

  const q = [
    `newer_than:${safeDays}d`,
    '(刷卡 OR 消費通知 OR 授權通知 OR 交易通知 OR 簽帳 OR "LINE Pay" OR 信用卡消費 OR 即時消費通知 OR 玉山銀行 OR 國泰世華 OR 中國信託 OR 台新銀行 OR 台北富邦 OR 永豐銀行 OR 星展銀行 OR 聯邦銀行 OR 第一銀行 OR 華南銀行 OR 兆豐銀行 OR 合作金庫 OR "LINE Bank")',
    '-category:promotions',
    '-category:social'
  ].join(' ');

  onProgress?.({ stage: 'listing', current: 0, total: 0, message: `正在搜尋近 ${safeDays} 天 Gmail 銀行刷卡與 LINE Pay 通知信…` });

  const listUrl = `${GMAIL_API_BASE}/messages?q=${encodeURIComponent(q)}&maxResults=${safeMax}`;
  const listData = await fetchWorkspaceApi(listUrl, {}, { interactive: true });
  const messageRefs = Array.isArray(listData?.messages) ? listData.messages : [];

  if (messageRefs.length === 0) {
    return {
      scannedCount: 0,
      transactions: [],
      filteredCount: 0
    };
  }

  const transactions = [];
  let filteredCount = 0;
  let scannedCount = 0;
  const batchSize = 5;

  for (let i = 0; i < messageRefs.length; i += batchSize) {
    const slice = messageRefs.slice(i, i + batchSize);
    const details = await Promise.all(
      slice.map((m) =>
        fetchWorkspaceApi(
          `${GMAIL_API_BASE}/messages/${encodeURIComponent(m.id)}?format=full`,
          {},
          { interactive: false }
        ).catch(() => null)
      )
    );

    for (const msg of details) {
      scannedCount += 1;
      if (!msg) continue;

      const headers = msg.payload?.headers || [];
      const from = getHeader(headers, 'From');
      const subject = getHeader(headers, 'Subject');
      const dateHeader = getHeader(headers, 'Date');
      const bodyText = extractBodyFromPayload(msg.payload) || String(msg.snippet || '');
      const combinedText = [subject ? `主旨：${subject}` : '', bodyText].filter(Boolean).join('\n');
      const fallbackDate = parseEmailIsoDate(dateHeader, msg.internalDate);

      const parsed = parseAnyInput({
        text: combinedText,
        sender: from,
        mode: 'auto',
        date: fallbackDate
      });

      if (parsed?.ok && parsed.transaction) {
        const tx = { ...parsed.transaction };
        if (!tx.sourceChannel || tx.sourceChannel === 'bank_sms') {
          tx.sourceChannel = 'bank_email';
        }
        transactions.push(tx);
      } else {
        filteredCount += 1;
      }
    }

    onProgress?.({
      stage: 'reading',
      current: scannedCount,
      total: messageRefs.length,
      message: `已分析 ${scannedCount} / ${messageRefs.length} 封通知信（已找到 ${transactions.length} 筆刷卡明細）`
    });
  }

  return {
    scannedCount,
    transactions,
    filteredCount
  };
}
