import { detectTaiwanBank } from './taiwanBanks.js';
import { categorizeMerchant, isOtpOrSecurityMessage } from './taiwanBankParser.js';

export const LINE_PAY_STATUS_LABELS = {
  none: '非 LINE Pay',
  paid_credit_card: 'LINE Pay 信用卡實付',
  paid_mixed_points: 'LINE Pay 點數折抵＋信用卡',
  paid_points_only: 'LINE POINTS 全額折抵',
  paid_ipass_money: 'iPASS MONEY 餘額付款',
  refunded: 'LINE Pay 已取消／退款',
  failed: 'LINE Pay 付款失敗'
};

function extractNumberAfter(text, patterns) {
  for (const rx of patterns) {
    const m = text.match(rx);
    if (m && m[1]) {
      const val = Number(m[1].replace(/,/g, ''));
      if (Number.isFinite(val)) return val;
    }
  }
  return null;
}

/**
 * 判斷訊息或截圖文字是否屬於 LINE Pay 交易通知
 */
export function isLinePayNotification(text = '', sender = '') {
  const combined = `${sender} ${text}`;
  return /line\s*pay|linepay|line\s*points|ipass\s*money|一卡通\s*money|連加網路|連加\*/i.test(combined);
}

/**
 * 深度解析 LINE Pay 付款情況（支援 Email 通知、LINE 錢包通知截圖 OCR、捷徑擷取文字）
 */
export function parseLinePayMessage({ text = '', sender = '', date = null }) {
  const cleanText = String(text || '').trim();
  if (!cleanText) {
    return { ok: false, ignored: true, reason: 'LINE Pay 內容為空' };
  }

  if (isOtpOrSecurityMessage(cleanText)) {
    return { ok: false, ignored: true, reason: '偵測到 LINE Pay 驗證碼／安全碼，已自動略過' };
  }

  if (!isLinePayNotification(cleanText, sender)) {
    return { ok: false, ignored: true, reason: '非 LINE Pay 相關通知' };
  }

  // 判斷狀態：退款／取消／失敗／成功
  const isRefund = /已取消|取消付款|退款完成|已退款|退回點數|交易已取消|refund|cancelled/i.test(cleanText);
  const isFailed = !isRefund && /付款失敗|授權失敗|扣款失敗|餘額不足|無法付款|交易失敗|failed|declined/i.test(cleanText);

  // 擷取總金額、點數折抵、信用卡實付、iPASS MONEY 餘額
  const pointsUsed = extractNumberAfter(cleanText, [
    /(?:使用\s*)?LINE\s*POINTS?\s*(?:折抵|點數|扣抵)?[：:\s-]*([0-9,]+)\s*點?/i,
    /點數折抵[：:\s-]*([0-9,]+)\s*(?:點|元)?/,
    /折抵點數[：:\s-]*([0-9,]+)\s*(?:點|元)?/
  ]) || 0;

  const cardPaidRaw = extractNumberAfter(cleanText, [
    /(?:信用卡|簽帳金融卡|卡片)(?:實付|付款|扣款)?[：:\s]*(?:NT\$?|TWD)?\s*([0-9,]+)\s*元?/i,
    /實付金額[：:\s]*(?:NT\$?|TWD)?\s*([0-9,]+)\s*元?/i
  ]);

  const ipassPaid = extractNumberAfter(cleanText, [
    /(?:iPASS\s*MONEY|一卡通\s*MONEY|帳戶餘額)(?:付款|扣款)?[：:\s]*(?:NT\$?|TWD)?\s*([0-9,]+)\s*元?/i
  ]);

  let totalAmount = extractNumberAfter(cleanText, [
    /(?:付款總金額|交易總額|交易金額|付款金額|訂單金額|退款金額|取消金額|總金額|金額)[：:\s]*(?:NT\$?|TWD)?\s*([0-9,]+)\s*元?/i,
    /(?:NT\$?|TWD)\s*([0-9,]+)\s*元?/i,
    /([0-9,]+)\s*元/
  ]);

  const isIpassChannel = /iPASS\s*MONEY|一卡通\s*MONEY|帳戶餘額/i.test(cleanText) || ipassPaid !== null;

  // 若只給了點數和實付，自動回推總金額
  if (totalAmount === null) {
    if (cardPaidRaw !== null || pointsUsed > 0 || ipassPaid !== null) {
      totalAmount = (cardPaidRaw || 0) + (ipassPaid || 0) + pointsUsed;
    }
  }

  if (totalAmount === null || totalAmount < 0) {
    return { ok: false, ignored: true, reason: '未能從 LINE Pay 通知中解析出交易金額' };
  }

  // 計算信用卡實付金額與 LINE Pay 付款類型
  let cardPaidAmount = 0;
  let linePayStatus = 'paid_credit_card';

  if (isFailed) {
    linePayStatus = 'failed';
    cardPaidAmount = 0;
  } else if (isRefund) {
    linePayStatus = 'refunded';
    cardPaidAmount = cardPaidRaw !== null ? cardPaidRaw : Math.max(0, totalAmount - pointsUsed);
  } else if (pointsUsed > 0 && pointsUsed >= totalAmount && (cardPaidRaw === null || cardPaidRaw === 0)) {
    linePayStatus = 'paid_points_only';
    cardPaidAmount = 0;
  } else if (isIpassChannel) {
    linePayStatus = 'paid_ipass_money';
    cardPaidAmount = 0;
  } else if (pointsUsed > 0) {
    linePayStatus = 'paid_mixed_points';
    cardPaidAmount = cardPaidRaw !== null ? cardPaidRaw : Math.max(0, totalAmount - pointsUsed);
  } else {
    linePayStatus = 'paid_credit_card';
    cardPaidAmount = cardPaidRaw !== null ? cardPaidRaw : totalAmount;
  }

  // 擷取商家名稱
  let merchant = '';
  const merchantPatterns = [
    /(?:商店名稱|付款店家|特約商店|交易商店|店家|商家|商店)[：:\s]+([^\n，,。；;]{2,50})/,
    /(?:於|在|向)\s*([^\n，,。；;]{2,40}?)\s*(?:完成付款|付款|消費|取消|退款)/,
    /(?:LINEPAY|LINE\s*PAY|連加)\*([^\n，,。；;]{2,40})/i
  ];
  for (const rx of merchantPatterns) {
    const m = cleanText.match(rx);
    if (m && m[1]) {
      merchant = m[1].trim();
      break;
    }
  }
  if (!merchant) merchant = 'LINE Pay 商店';

  // 偵測綁定的台灣銀行與卡號末四碼
  const bank = isIpassChannel ? null : detectTaiwanBank(cleanText, sender);
  const last4Match = cleanText.match(/(?:末四碼|後四碼|末4碼|尾號|\*{2,4}|卡號)[：:\s()（）]*([0-9]{4})(?![0-9])/);
  const cardLast4 = last4Match ? last4Match[1] : '';

  // 日期解析
  let transactionDate = date || new Date().toISOString();
  const dtMatch = cleanText.match(/(20\d{2})[/-](\d{1,2})[/-](\d{1,2})(?:[\sT]+(\d{1,2}):(\d{2}))?/);
  if (!date && dtMatch) {
    const [, y, m, d, hh = '12', mm = '00'] = dtMatch;
    transactionDate = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T${hh.padStart(2, '0')}:${mm.padStart(2, '0')}:00+08:00`;
  }

  // 組合清楚的付款狀態說明
  const summaryParts = [LINE_PAY_STATUS_LABELS[linePayStatus]];
  if (pointsUsed > 0) summaryParts.push(`點數折抵 ${pointsUsed} 點`);
  if (cardPaidAmount > 0 && !isFailed) summaryParts.push(`卡片實付 NT$${cardPaidAmount}`);
  if (isIpassChannel && !isFailed) summaryParts.push(`餘額扣款 NT$${ipassPaid ?? Math.max(0, totalAmount - pointsUsed)}`);

  return {
    ok: true,
    ignored: false,
    transaction: {
      amount: totalAmount,
      currency: 'TWD',
      twdAmount: totalAmount,
      type: isRefund ? 'refund' : 'expense',
      merchant: merchant.slice(0, 80),
      category: categorizeMerchant(merchant, cleanText),
      transactionDate,
      sourceChannel: 'line_pay',
      paymentStatus: isFailed ? 'declined' : isRefund ? 'refunded' : linePayStatus === 'paid_points_only' ? 'points_only' : 'approved',
      bankCode: bank?.code || (isIpassChannel ? 'IPASS' : ''),
      bankName: bank?.name || (isIpassChannel ? 'iPASS MONEY' : linePayStatus === 'paid_points_only' ? 'LINE POINTS' : 'LINE Pay 綁定卡'),
      cardLast4,
      isLinePay: true,
      linePayStatus,
      linePointsUsed: pointsUsed,
      cardPaidAmount,
      invoiceNumber: '',
      invoiceType: 'none',
      sellerTaxId: '',
      invoiceItems: [],
      reconciled: false,
      note: summaryParts.join(' · ')
    }
  };
}
