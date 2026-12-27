import { categorizeMerchant } from './taiwanBankParser.js';

/**
 * 驗證台灣 8 碼統一編號（支援財政部現行 5 整除與舊制 10 整除規範）
 */
export function isValidTaiwanTaxId(taxId = '') {
  if (!/^[0-9]{8}$/.test(taxId)) return false;
  const weights = [1, 2, 1, 2, 1, 2, 4, 1];
  let sum = 0;
  for (let i = 0; i < 8; i++) {
    const product = Number(taxId[i]) * weights[i];
    sum += Math.floor(product / 10) + (product % 10);
  }
  if (sum % 5 === 0) return true;
  if (taxId[6] === '7' && (sum + 1) % 5 === 0) return true;
  return false;
}

/**
 * 財政部電子發票左右雙 QR Code 離線解碼器（規格 v1.9，參考 MIT 開源 shiftline-tw/docrush）
 *
 * 左側 QR 前綴固定 77 碼：
 *   [0..10]  發票字軌號碼 (2 碼大寫英文 + 8 碼數字)
 *   [10..17] 民國開立日期 (YYYMMDD)
 *   [17..21] 隨機碼 (4 碼)
 *   [21..29] 未稅銷售額 (8 碼十六進位)
 *   [29..37] 含稅總計額 (8 碼十六進位)
 *   [37..45] 買方統編 (8 碼，00000000 代表一般消費者)
 *   [45..53] 賣方統編 (8 碼)
 *   [53..77] 加密驗證資訊 (24 碼)
 * 後綴（以 ':' 分隔）：
 *   :營業人自行使用區:完整品目筆數:交易品目總筆數:編碼參數(0=Big5,1=UTF-8,2=Base64):品名:數量:單價:...
 * 右側 QR Code 以 "**" 開頭，接續品項明細。
 */
export function classifyTaiwanInvoiceQr(raw = '') {
  const s = String(raw || '').trim();
  if (s.startsWith('**')) return 'right';
  if (s.length >= 77 && /^[A-Z]{2}[0-9]{8}[0-9]{7}/.test(s)) return 'left';
  return 'unknown';
}

function decodeItemField(str, encoding) {
  if (encoding === 2) {
    try {
      const bin = atob(str);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      return new TextDecoder('utf-8').decode(bytes);
    } catch {
      return str;
    }
  }
  return str;
}

function parseQrItems(rawItemsStr = '', encoding = 1) {
  const parts = rawItemsStr.split(':');
  const items = [];
  for (let i = 0; i + 2 < parts.length; i += 3) {
    const name = decodeItemField(parts[i], encoding).trim();
    const quantity = Number(parts[i + 1]) || 1;
    const unitPrice = Number(parts[i + 2]) || 0;
    if (name) {
      items.push({ name: name.slice(0, 60), quantity, unitPrice });
    }
  }
  return items;
}

export function parseTaiwanQrInvoice(leftRaw = '', rightRaw = '') {
  const left = String(leftRaw || '').trim();
  const right = String(rightRaw || '').trim();

  if (left.length < 77) {
    return { ok: false, error: '左側電子發票 QR Code 長度不足 77 碼，請對準左側 QR Code 重新掃描' };
  }

  const invNumRaw = left.slice(0, 10);
  if (!/^[A-Z]{2}[0-9]{8}$/.test(invNumRaw)) {
    return { ok: false, error: `發票字軌號碼格式不符：${invNumRaw}` };
  }
  const invoiceNumber = `${invNumRaw.slice(0, 2)}-${invNumRaw.slice(2)}`;

  const rocDate = left.slice(10, 17);
  const rocYear = Number(rocDate.slice(0, 3));
  const month = Number(rocDate.slice(3, 5));
  const day = Number(rocDate.slice(5, 7));
  const westernYear = rocYear + 1911;
  if (!Number.isInteger(rocYear) || month < 1 || month > 12 || day < 1 || day > 31) {
    return { ok: false, error: `無效的民國發票日期：${rocDate}` };
  }
  const isoDate = `${westernYear}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  const randomCode = left.slice(17, 21).trim();
  const salesAmount = parseInt(left.slice(21, 29), 16);
  const totalAmount = parseInt(left.slice(29, 37), 16);
  if (!Number.isFinite(totalAmount) || totalAmount < 0) {
    return { ok: false, error: '含稅總計額（十六進位）解析失敗' };
  }

  const buyerTaxIdRaw = left.slice(37, 45);
  const buyerTaxId = buyerTaxIdRaw === '00000000' ? '' : buyerTaxIdRaw;
  const sellerTaxId = left.slice(45, 53);

  // 合併右側 QR（去除開頭 **）
  let combined = left;
  if (right) {
    const rightBody = right.startsWith('**') ? right.slice(2) : right;
    // 若左側結尾沒有冒號且右側開頭也沒有冒號，直接銜接（依財政部規範）
    combined += rightBody;
  }

  let items = [];
  let encoding = 1;
  let totalItemCount = 0;
  const suffix = combined.slice(77);
  if (suffix.startsWith(':')) {
    const segments = suffix.slice(1).split(':');
    // segments[0]: 營業人自行使用區, [1]: 完整品目筆數, [2]: 總筆數, [3]: 編碼參數, [4..]: 品項
    totalItemCount = Number(segments[2]) || 0;
    encoding = Number(segments[3]);
    if (!Number.isFinite(encoding)) encoding = 1;
    if (segments.length > 4) {
      items = parseQrItems(segments.slice(4).join(':'), encoding);
    }
  }

  const itemSummary = items.length > 0 ? items.map((x) => x.name).slice(0, 3).join('、') : '';
  const merchant = itemSummary
    ? `統一發票 ${invoiceNumber}（${itemSummary}）`.slice(0, 80)
    : `統一發票 ${invoiceNumber}（統編 ${sellerTaxId}）`;

  return {
    ok: true,
    invoice: {
      invoiceNumber,
      rocDate,
      isoDate,
      randomCode,
      salesAmount: Number.isFinite(salesAmount) ? salesAmount : totalAmount,
      totalAmount,
      buyerTaxId,
      sellerTaxId,
      sellerTaxIdValid: isValidTaiwanTaxId(sellerTaxId),
      items,
      totalItemCount,
      hasRightQr: Boolean(right),
      needsRightQr: totalItemCount > items.length && !right
    },
    transaction: {
      amount: totalAmount,
      currency: 'TWD',
      twdAmount: totalAmount,
      type: 'expense',
      merchant,
      category: categorizeMerchant(itemSummary, sellerTaxId),
      transactionDate: `${isoDate}T12:00:00+08:00`,
      sourceChannel: 'qr_invoice',
      paymentStatus: 'approved',
      bankCode: '',
      bankName: '電子發票 QR',
      cardLast4: '',
      isLinePay: false,
      linePayStatus: 'none',
      linePointsUsed: 0,
      cardPaidAmount: 0,
      invoiceNumber,
      invoiceType: 'qr_einvoice',
      sellerTaxId,
      invoiceItems: items.slice(0, 20),
      reconciled: false,
      note: items.length > 0
        ? `QR 發票解析成功（${items.length} 項：${items.map((i) => `${i.name}×${i.quantity}`).slice(0, 4).join('、')}）`
        : `QR 發票解析成功（隨機碼 ${randomCode}，賣方統編 ${sellerTaxId}）`
    }
  };
}

/**
 * 修正傳統長條發票 OCR 常見字元混淆（如發票號碼數字段把 O 誤判為 0、I/l 誤判為 1）
 */
function fixOcrDigits(raw = '') {
  return raw
    .replace(/[OoQq]/g, '0')
    .replace(/[Il|]/g, '1')
    .replace(/[Zz]/g, '2')
    .replace(/[Ss]/g, '5')
    .replace(/[Bb]/g, '8');
}

/**
 * 傳統紙本發票（收銀機長條發票／手開二聯三聯）OCR 文字解析器
 */
export function parseTraditionalInvoiceOcr(ocrText = '') {
  const raw = String(ocrText || '').trim();
  if (!raw) {
    return { ok: false, error: 'OCR 未辨識到文字，請保持發票平整、光線充足後重試' };
  }

  // 1. 發票號碼：2 碼英文字軌 + 8 碼數字（允許連字號、空白或少量 OCR 混淆）
  let invoiceNumber = '';
  const invMatch = raw.match(/([A-Z]{2})[\s\-—~]*([0-9OoIl|SsBb]{8})(?![0-9])/);
  if (invMatch) {
    const digits = fixOcrDigits(invMatch[2]);
    if (/^[0-9]{8}$/.test(digits)) {
      invoiceNumber = `${invMatch[1]}-${digits}`;
    }
  }

  // 2. 日期（支援民國年 115年12月26日、115-12-26、115/12/26 或西元 2026/12/26）
  let isoDate = new Date().toISOString().slice(0, 10);
  let dateFound = false;
  const rocMatch = raw.match(/(1[01]\d)\s*[年/.\-]\s*(\d{1,2})\s*[月/.\-]\s*(\d{1,2})\s*日?/);
  if (rocMatch) {
    const y = Number(rocMatch[1]) + 1911;
    const m = Number(rocMatch[2]);
    const d = Number(rocMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      isoDate = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      dateFound = true;
    }
  } else {
    const adMatch = raw.match(/(202\d)\s*[年/.\-]\s*(\d{1,2})\s*[月/.\-]\s*(\d{1,2})/);
    if (adMatch) {
      const m = Number(adMatch[2]);
      const d = Number(adMatch[3]);
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        isoDate = `${adMatch[1]}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        dateFound = true;
      }
    }
  }

  // 3. 賣方統一編號（優先抓「統編 / NO. / 統一編號」旁的 8 碼，並以統編檢查碼驗證）
  let sellerTaxId = '';
  const taxExplicit = raw.match(/(?:統一編號|統編|賣方|NO\.?)[：:\s]*([0-9]{8})/i);
  if (taxExplicit && isValidTaiwanTaxId(taxExplicit[1])) {
    sellerTaxId = taxExplicit[1];
  } else {
    const all8 = raw.match(/(?<!\d)[0-9]{8}(?!\d)/g) || [];
    const invDigits = invoiceNumber.slice(3);
    for (const candidate of all8) {
      if (candidate !== invDigits && isValidTaiwanTaxId(candidate)) {
        sellerTaxId = candidate;
        break;
      }
    }
  }

  // 4. 總計金額（優先抓「總計 / 合計 / 應付 / 實收 / 現金 / 銷售額總計」）
  let totalAmount = 0;
  const totalPatterns = [
    /(?:總計|合計|總金額|應付金額|應付|實收|現金|金額合計|合\s*計|總\s*計)[：:\s]*(?:NT\$?|\$)?\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)\s*(?:元|TX)?/i,
    /(?:NT\$?|\$)\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)\s*(?:元|TX)?/i,
    /([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)\s*(?:TX|元)/
  ];
  for (const rx of totalPatterns) {
    const m = raw.match(rx);
    if (m && m[1]) {
      const v = Number(m[1].replace(/,/g, ''));
      if (Number.isFinite(v) && v > 0 && v < 10000000) {
        totalAmount = v;
        break;
      }
    }
  }

  // 5. 嘗試從前幾行找店家名稱
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length >= 2);
  let merchant = '';
  for (const line of lines.slice(0, 6)) {
    if (/統一發票|收銀機|二聯式|三聯式|電子發票|證明聯|^[0-9\s\-/年月日:]+$|^[A-Z]{2}-?[0-9]{8}$/.test(line)) {
      continue;
    }
    if (/公司|商行|企業|超商|百貨|門市|店|餐廳|咖啡|藥局|加油站|行號|有限|股份/.test(line)) {
      merchant = line.replace(/\s+/g, ' ').slice(0, 60);
      break;
    }
  }
  if (!merchant) {
    merchant = invoiceNumber ? `傳統發票 ${invoiceNumber}` : '傳統紙本發票';
  }

  // 計算解析信心度（供畫面提示使用者確認）
  let confidence = 0;
  if (invoiceNumber) confidence += 35;
  if (totalAmount > 0) confidence += 35;
  if (dateFound) confidence += 15;
  if (sellerTaxId) confidence += 15;

  return {
    ok: true,
    confidence,
    parsed: {
      invoiceNumber,
      isoDate,
      dateFound,
      sellerTaxId,
      totalAmount,
      merchant,
      rawPreview: raw.slice(0, 400)
    },
    transaction: {
      amount: totalAmount,
      currency: 'TWD',
      twdAmount: totalAmount,
      type: 'expense',
      merchant,
      category: categorizeMerchant(merchant, raw),
      transactionDate: `${isoDate}T12:00:00+08:00`,
      sourceChannel: 'traditional_invoice',
      paymentStatus: 'approved',
      bankCode: '',
      bankName: '傳統紙本發票',
      cardLast4: '',
      isLinePay: false,
      linePayStatus: 'none',
      linePointsUsed: 0,
      cardPaidAmount: 0,
      invoiceNumber,
      invoiceType: 'traditional_paper',
      sellerTaxId,
      invoiceItems: [],
      reconciled: false,
      note: `傳統發票 OCR 辨識（信心度 ${confidence}%${sellerTaxId ? ` · 統編 ${sellerTaxId}` : ''}）`
    }
  };
}
