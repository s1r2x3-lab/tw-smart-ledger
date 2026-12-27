import { TAIWAN_BANKS, detectTaiwanBank } from './taiwanBanks.js';
import { parseTaiwanBankMessage, categorizeMerchant, isOtpOrSecurityMessage, estimateTwdAmount } from './taiwanBankParser.js';
import { parseLinePayMessage, isLinePayNotification, LINE_PAY_STATUS_LABELS } from './linePayParser.js';
import { parseTaiwanQrInvoice, parseTraditionalInvoiceOcr, classifyTaiwanInvoiceQr, isValidTaiwanTaxId } from './taiwanInvoiceParser.js';
import { computeReplayKey, evaluateDeduplication } from './deduplicator.js';
import { encodeCode39Bars, isValidTaiwanCarrierCode, isValidTaiwanDonateCode } from './code39.js';
import {
  FALLBACK_MOF_PERIODS,
  parseMofInvoiceRssXml,
  getInvoicePeriodFromIsoDate,
  checkInvoicePrize,
  quickCheckLast3Digits,
  checkAllTransactionsLottery
} from './invoiceLottery.js';

/**
 * 統一智慧解析入口：自動辨識 Apple Pay、LINE Pay、台灣 38 家銀行簡訊/Email、電子發票 QR、傳統發票 OCR
 */
export function parseAnyInput(payload = {}) {
  const mode = String(payload.mode || payload.sourceChannel || 'auto').toLowerCase();
  const text = String(payload.text || payload.message || payload.ocrText || '').trim();
  const sender = String(payload.sender || payload.from || '').trim();
  const qrLeft = String(payload.qrLeft || '').trim();
  const qrRight = String(payload.qrRight || '').trim();

  // 1. 電子發票 QR Code
  if (mode === 'qr_invoice' || qrLeft || classifyTaiwanInvoiceQr(text) === 'left') {
    const left = qrLeft || text;
    const res = parseTaiwanQrInvoice(left, qrRight);
    if (!res.ok) return { ok: false, ignored: false, reason: res.error };
    const tx = res.transaction;
    tx.replayKey = computeReplayKey({
      sourceChannel: 'qr_invoice',
      amount: tx.amount,
      currency: tx.currency,
      invoiceNumber: tx.invoiceNumber
    });
    return { ok: true, ignored: false, kind: 'qr_invoice', invoice: res.invoice, transaction: tx };
  }

  // 2. 傳統紙本發票 OCR
  if (mode === 'traditional_invoice') {
    const res = parseTraditionalInvoiceOcr(text);
    if (!res.ok) return { ok: false, ignored: false, reason: res.error };
    const tx = res.transaction;
    tx.replayKey = computeReplayKey({
      sourceChannel: 'traditional_invoice',
      amount: tx.amount,
      currency: tx.currency,
      merchant: tx.merchant,
      invoiceNumber: tx.invoiceNumber,
      dateBucket: tx.transactionDate.slice(0, 10)
    });
    return { ok: true, ignored: false, kind: 'traditional_invoice', confidence: res.confidence, parsed: res.parsed, transaction: tx };
  }

  // 3. Apple Pay 捷徑交易自動化
  if (mode === 'apple_pay' || (payload.amount !== undefined && payload.amount !== null && payload.amount !== '' && !text)) {
    const res = parseTaiwanBankMessage({
      text,
      sender,
      sourceChannel: 'apple_pay',
      cardName: payload.cardName || payload.card || '',
      merchant: payload.merchant || '',
      amount: payload.amount,
      currency: payload.currency || 'TWD',
      date: payload.date || null
    });
    if (!res.ok) return res;
    const tx = res.transaction;
    tx.replayKey = computeReplayKey({
      sourceChannel: 'apple_pay',
      amount: tx.amount,
      currency: tx.currency,
      merchant: tx.merchant,
      bankCode: tx.bankCode,
      dateBucket: tx.transactionDate.slice(0, 16)
    });
    return { ...res, kind: 'apple_pay' };
  }

  // 4. LINE Pay 專用解析（若訊息來自 LINE Pay 官方通知／截圖文字／包含點數或 iPASS MONEY）
  const looksLikeDedicatedLinePay =
    mode === 'line_pay' ||
    (isLinePayNotification(text, sender) &&
      (/LINE\s*POINTS|iPASS\s*MONEY|一卡通\s*MONEY|付款完成|付款成功|付款金額|使用點數|商店名稱|付款方式|交易已取消|取消付款|LINE Pay 通知/i.test(text) ||
        /line\s*pay/i.test(sender)));

  if (looksLikeDedicatedLinePay) {
    const lpRes = parseLinePayMessage({ text, sender, date: payload.date || null });
    if (lpRes.ok) {
      const tx = lpRes.transaction;
      tx.replayKey = computeReplayKey({
        sourceChannel: 'line_pay',
        amount: tx.amount,
        currency: tx.currency,
        merchant: tx.merchant,
        bankCode: tx.bankCode,
        dateBucket: tx.transactionDate.slice(0, 16)
      });
      return { ...lpRes, kind: 'line_pay' };
    }
    if (mode === 'line_pay') return lpRes;
  }

  // 5. 台灣全銀行信用卡簡訊／Email 通知（亦自動偵測特店中的 LINEPAY* 綁卡消費）
  const bankChannel = mode === 'bank_email' ? 'bank_email' : 'bank_sms';
  const bankRes = parseTaiwanBankMessage({
    text,
    sender,
    sourceChannel: bankChannel,
    cardName: payload.cardName || '',
    merchant: payload.merchant || '',
    date: payload.date || null
  });
  if (bankRes.ok) {
    const tx = bankRes.transaction;
    tx.replayKey = computeReplayKey({
      sourceChannel: bankChannel,
      amount: tx.amount,
      currency: tx.currency,
      merchant: tx.merchant,
      bankCode: tx.bankCode,
      dateBucket: tx.transactionDate.slice(0, 16)
    });
    return { ...bankRes, kind: bankChannel };
  }
  return bankRes;
}

export {
  TAIWAN_BANKS,
  LINE_PAY_STATUS_LABELS,
  detectTaiwanBank,
  parseTaiwanBankMessage,
  parseLinePayMessage,
  isLinePayNotification,
  parseTaiwanQrInvoice,
  parseTraditionalInvoiceOcr,
  classifyTaiwanInvoiceQr,
  isValidTaiwanTaxId,
  categorizeMerchant,
  isOtpOrSecurityMessage,
  estimateTwdAmount,
  computeReplayKey,
  evaluateDeduplication,
  encodeCode39Bars,
  isValidTaiwanCarrierCode,
  isValidTaiwanDonateCode,
  FALLBACK_MOF_PERIODS,
  parseMofInvoiceRssXml,
  getInvoicePeriodFromIsoDate,
  checkInvoicePrize,
  quickCheckLast3Digits,
  checkAllTransactionsLottery
};
