/**
 * 跨通道防重複與智慧配對引擎
 * 參考 MIT 開源 scales-baby/private-apple-pay-shortcuts (64-bit FNV-1a replayKey)
 * 並整合 TedLin1993/all-set-tw 的「刷卡＋LINE Pay＋發票自動配對去重」邏輯。
 */

export function computeReplayKey({ sourceChannel = '', amount = 0, currency = 'TWD', merchant = '', bankCode = '', invoiceNumber = '', dateBucket = '' }) {
  const fields = invoiceNumber
    ? ['inv-v1', invoiceNumber.toUpperCase(), String(Math.round(amount))]
    : ['tx-v1', sourceChannel, bankCode, String(Number(amount).toFixed(2)), currency.toUpperCase(), merchant.trim().toLowerCase().slice(0, 24), dateBucket];

  const payload = fields.map((f) => `${f.length}:${f}`).join('');
  let hash = 0xcbf29ce484222325n;
  for (const ch of payload) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(ch.codePointAt(0))) * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, '0');
}

function toMs(iso) {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : Date.now();
}

function isInvoiceChannel(ch) {
  return ch === 'qr_invoice' || ch === 'traditional_invoice';
}

function isCardChannel(ch) {
  return ch === 'apple_pay' || ch === 'bank_sms' || ch === 'bank_email';
}

/**
 * 比對新交易與既有紀錄：
 * - exact_duplicate: 相同發票號碼或相同 replayKey，應直接略過
 * - merge_reconcile: 跨通道同一筆消費（例如 刷卡通知 + 發票、或 LINE Pay + 銀行刷卡），應合併配對而非重複記帳
 * - new: 全新交易
 */
export function evaluateDeduplication(incoming, existingList = []) {
  const incomingMs = toMs(incoming.transactionDate);

  // 1. 精準去重：發票號碼相同或 replayKey 相同
  for (const old of existingList) {
    if (incoming.invoiceNumber && old.invoiceNumber && incoming.invoiceNumber === old.invoiceNumber) {
      return { action: 'exact_duplicate', matchedId: old.id, reason: `發票號碼 ${incoming.invoiceNumber} 已存在` };
    }
    if (incoming.replayKey && old.replayKey && incoming.replayKey === old.replayKey) {
      return { action: 'exact_duplicate', matchedId: old.id, reason: '偵測到重複的自動記帳通知（指紋完全相同）' };
    }
  }

  // 2. 跨通道配對 1：LINE Pay 通知 <-> 銀行刷卡通知（5 分鐘內、金額吻合總額或卡片實付）
  for (const old of existingList) {
    const diffSec = Math.abs(incomingMs - toMs(old.transactionDate)) / 1000;
    if (diffSec > 600) continue;

    const incomingIsLp = incoming.sourceChannel === 'line_pay';
    const oldIsLp = old.sourceChannel === 'line_pay';

    if (incomingIsLp && isCardChannel(old.sourceChannel) && old.isLinePay) {
      const amountMatch =
        Math.abs(old.amount - incoming.amount) < 0.01 ||
        (incoming.cardPaidAmount > 0 && Math.abs(old.amount - incoming.cardPaidAmount) < 0.01);
      if (amountMatch) {
        return {
          action: 'merge_reconcile',
          matchedId: old.id,
          mergedPatch: {
            amount: incoming.amount,
            twdAmount: incoming.twdAmount,
            isLinePay: true,
            linePayStatus: incoming.linePayStatus,
            linePointsUsed: incoming.linePointsUsed,
            cardPaidAmount: incoming.cardPaidAmount || old.amount,
            merchant: incoming.merchant !== 'LINE Pay 商店' ? incoming.merchant : old.merchant,
            reconciled: true,
            note: `${old.note ? `${old.note} | ` : ''}已與 LINE Pay 通知自動配對合併`
          },
          reason: '已自動配對合併「銀行刷卡通知」與「LINE Pay 付款詳情」'
        };
      }
    }

    if (oldIsLp && isCardChannel(incoming.sourceChannel) && incoming.isLinePay) {
      const amountMatch =
        Math.abs(incoming.amount - old.amount) < 0.01 ||
        (old.cardPaidAmount > 0 && Math.abs(incoming.amount - old.cardPaidAmount) < 0.01);
      if (amountMatch) {
        return {
          action: 'merge_reconcile',
          matchedId: old.id,
          mergedPatch: {
            bankCode: incoming.bankCode || old.bankCode,
            bankName: incoming.bankName || old.bankName,
            cardLast4: incoming.cardLast4 || old.cardLast4,
            cardPaidAmount: incoming.amount,
            reconciled: true,
            note: `${old.note ? `${old.note} | ` : ''}已自動配對 ${incoming.bankName}（末四碼 ${incoming.cardLast4 || '----'}）`
          },
          reason: '已自動配對合併「LINE Pay 通知」與「銀行刷卡卡片」'
        };
      }
    }
  }

  // 3. 跨通道配對 2：發票（QR / 傳統） <-> 刷卡／LINE Pay（48 小時內、金額完全一致、尚未綁定發票）
  for (const old of existingList) {
    const diffHours = Math.abs(incomingMs - toMs(old.transactionDate)) / (1000 * 3600);
    if (diffHours > 48) continue;
    if (Math.abs(Number(incoming.twdAmount || incoming.amount) - Number(old.twdAmount || old.amount)) >= 1) continue;

    if (isInvoiceChannel(incoming.sourceChannel) && !old.invoiceNumber && (isCardChannel(old.sourceChannel) || old.sourceChannel === 'line_pay')) {
      return {
        action: 'merge_reconcile',
        matchedId: old.id,
        mergedPatch: {
          invoiceNumber: incoming.invoiceNumber,
          invoiceType: incoming.invoiceType,
          sellerTaxId: incoming.sellerTaxId,
          invoiceItems: incoming.invoiceItems || [],
          reconciled: true,
          note: `${old.note ? `${old.note} | ` : ''}已配對發票 ${incoming.invoiceNumber}`
        },
        reason: `發票 ${incoming.invoiceNumber} 已與既有刷卡／LINE Pay 紀錄配對（避免重複計算）`
      };
    }

    if ((isCardChannel(incoming.sourceChannel) || incoming.sourceChannel === 'line_pay') && isInvoiceChannel(old.sourceChannel)) {
      return {
        action: 'merge_reconcile',
        matchedId: old.id,
        mergedPatch: {
          bankCode: incoming.bankCode,
          bankName: incoming.bankName,
          cardLast4: incoming.cardLast4,
          isLinePay: incoming.isLinePay,
          linePayStatus: incoming.linePayStatus,
          linePointsUsed: incoming.linePointsUsed,
          cardPaidAmount: incoming.cardPaidAmount,
          merchant: incoming.merchant || old.merchant,
          reconciled: true,
          note: `${old.note ? `${old.note} | ` : ''}已自動配對 ${incoming.bankName}`
        },
        reason: `刷卡／LINE Pay 紀錄已與發票 ${old.invoiceNumber} 配對合併`
      };
    }
  }

  // 4. Apple Pay 與同銀行簡訊短時間內重複（3 分鐘內同金額）
  for (const old of existingList) {
    const diffSec = Math.abs(incomingMs - toMs(old.transactionDate)) / 1000;
    if (diffSec <= 180 && Math.abs(incoming.amount - old.amount) < 0.01 && incoming.currency === old.currency) {
      if ((incoming.sourceChannel === 'apple_pay' && old.sourceChannel === 'bank_sms') ||
          (incoming.sourceChannel === 'bank_sms' && old.sourceChannel === 'apple_pay')) {
        return {
          action: 'merge_reconcile',
          matchedId: old.id,
          mergedPatch: {
            bankCode: incoming.bankCode || old.bankCode,
            bankName: incoming.bankName || old.bankName,
            cardLast4: incoming.cardLast4 || old.cardLast4,
            reconciled: true,
            note: `${old.note ? `${old.note} | ` : ''}已合併 Apple Pay 與銀行通知`
          },
          reason: '已自動合併同筆 Apple Pay 感應與銀行刷卡通知'
        };
      }
    }
  }

  return { action: 'new', matchedId: null, reason: '全新消費紀錄' };
}
