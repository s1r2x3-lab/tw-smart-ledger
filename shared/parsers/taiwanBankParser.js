import { detectTaiwanBank } from './taiwanBanks.js';

/**
 * 參考 MIT 開源 scales-baby/private-apple-pay-shortcuts 的安全過濾設計，
 * 擴充台灣各銀行繁體中文 OTP／3D 驗證／登入認證攔截規則，避免誤把驗證碼或非消費通知記帳。
 */
const OTP_PATTERNS = [
  /驗證碼|動態密碼|動態驗證|交易密碼|一次性密碼|認證碼|簡訊密碼|安全碼|確認碼/u,
  /切勿告知他人|勿告知他人|請勿轉傳|切勿洩漏|請勿提供給他人/u,
  /3d\s*安全驗證|3d\s*驗證|網路交易安全驗證|身分驗證|身份驗證|裝置綁定|行動裝置認證/i,
  /(?<![a-z])(?:otp|one[- ]?time(?: pass(?:word|code)| code)?|verification code|security code|passcode|3-?d secure)(?![a-z])/i,
  /(?:do not|don't|never)\s+(?:share|disclose|reveal|forward|give|tell)/i,
  /(?:valid|expires?)\s+(?:for|in)\s+\d+\s*(?:min|sec)/i,
  /有效時間\s*\d+\s*分|於\s*\d+\s*分鐘內輸入/u
];

const DECLINED_PATTERNS = [
  /交易失敗|授權失敗|刷卡失敗|扣款失敗|餘額不足|額度不足|卡片異常|交易遭拒|未核准|無法完成|已被拒絕|止付/u,
  /(?<![a-z])(?:declined|unsuccessful|rejected|failed|blocked|denied)(?![a-z])/i
];

const REFUND_PATTERNS = [
  /刷退|退款|退刷|沖正|取消授權|取消交易|交易取消|已取消|退回款項|入帳退款/u,
  /(?<![a-z])(?:refund(?:ed)?|reversed?|void(?:ed)?|cancell?ed|credited)(?![a-z])/i
];

const BILL_REMINDER_PATTERNS = [
  /本期帳單|應繳總金額|最低應繳|繳款截止日|帳單已出帳|扣款提醒|自動扣繳通知|繳費截止/u,
  /您已收到轉入|轉入帳號|薪資入帳|存款入帳/u
];

const CATEGORY_RULES = [
  { category: '餐飲美食', pattern: /星巴克|starbucks|麥當勞|mcdonald|肯德基|kfc|摩斯|mos|漢堡王|路易莎|louisa|cama|50嵐|可不可|迷客夏|清心|麻古|龜記|八方雲集|壽司郎|藏壽司|爭鮮|瓦城|鼎泰豐|王品|海底撈|餐廳|咖啡|茶飲|烘焙|麵包|便當|拉麵|燒肉|火鍋|牛肉麵|uber\s*eats|foodpanda|外送|餐飲|小吃|早餐|夜市/i },
  { category: '超商量販', pattern: /7-?eleven|統一超商|全家|familymart|萊爾富|hi-?life|ok超商|全聯|pxmart|家樂福|carrefour|好市多|costco|大潤發|愛買|美廉社|小北百貨|寶雅|poya|屈臣氏|watsons|康是美|cosmed|唐吉訶德|超市|量販/i },
  { category: '交通出行', pattern: /台灣高鐵|高鐵|thsr|台鐵|臺鐵|tra|台北捷運|高雄捷運|桃園捷運|悠遊卡|一卡通|icash|中油|台塑石油|全國加油|加油站|停車|autopass|etag|遠通|uber(?!\s*eats)|yoxi|55688|台灣大車隊|line\s*go|line\s*taxi|和運|格上|irent|goshare|wemo|計程車|客運|航空|長榮|華航|星宇|虎航/i },
  { category: '網購電商', pattern: /momo|富邦媒|pchome|蝦皮|shopee|酷澎|coupang|amazon|博客來|yahoo購物|樂天市場|pinkoi|淘寶|taobao|東森購物|生活市集|apple\.com|apple\s*store|誠品|uniqlo|net|zara|無印良品|muji|ikea|特力屋|迪卡儂|decathlon/i },
  { category: '娛樂訂閱', pattern: /netflix|spotify|youtube|disney\+|apple\.com\/bill|icloud|chatgpt|openai|google\s*one|google\s*play|steam|playstation|nintendo|威秀|秀泰|國賓|美麗華|影城|ktv|錢櫃|好樂迪|健身|world\s*gym|健身工廠|kkbox|巴哈姆特/i },
  { category: '生活繳費', pattern: /中華電信|台灣大哥大|遠傳|電費|台電|水費|瓦斯|天然氣|第四台|寬頻|管理費|保險|保費|國泰人壽|富邦人壽|南山人壽|健保|稅款|學費/i },
  { category: '醫療保健', pattern: /醫院|診所|牙醫|藥局|大樹藥局|丁丁藥局|啄木鳥|佑全|杏一|維康|掛號|健檢/i },
  { category: '旅遊住宿', pattern: /agoda|booking\.com|airbnb|klook|kkday|trip\.com|hotels\.com|雄獅|可樂旅遊|易遊網|飯店|酒店|民宿|溫泉|resort|hotel/i }
];

const CURRENCY_RATES_FALLBACK = {
  TWD: 1,
  USD: 32.5,
  JPY: 0.215,
  EUR: 35.0,
  KRW: 0.0235,
  HKD: 4.18,
  GBP: 41.0,
  SGD: 24.2,
  CNY: 4.48,
  AUD: 21.0,
  THB: 0.94
};

/**
 * 將銀行 HTML 通知信或含雜訊的推播文字清理為乾淨純文字
 */
export function cleanNotificationText(raw = '') {
  if (!raw || typeof raw !== 'string') return '';
  let text = raw;
  if (/<(?:html|body|table|tr|td|div|p|br|span|style|head)\b/i.test(text)) {
    text = text
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<head[\s\S]*?<\/head>/gi, ' ')
      .replace(/<(?:br|\/p|\/div|\/tr|\/li|\/h[1-6])\b[^>]*>/gi, '\n')
      .replace(/<\/td>\s*<td[^>]*>/gi, '：')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'");
  }
  return text
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function categorizeMerchant(merchant = '', extraText = '') {
  const target = `${merchant} ${extraText}`;
  for (const rule of CATEGORY_RULES) {
    if (rule.pattern.test(target)) {
      return rule.category;
    }
  }
  return '其他消費';
}

export function isOtpOrSecurityMessage(text = '') {
  if (!text || typeof text !== 'string') return false;
  // 若訊息中明確出現 OTP / 驗證碼關鍵字，立即攔截
  for (const rx of OTP_PATTERNS) {
    if (rx.test(text)) return true;
  }
  // 去掉符號再檢查混淆字元（如 "O.T.P"、"驗 證 碼"）
  const squeezed = text.replace(/[\s._\-*]/g, '');
  if (/驗證碼|動態密碼|一次性密碼|onetimepassword|verificationcode/i.test(squeezed)) {
    return true;
  }
  return false;
}

function normalizeCurrency(rawCur = '') {
  const up = rawCur.trim().toUpperCase();
  if (!up || up === 'NT$' || up === 'NT' || up === 'NTD' || up === '台幣' || up === '臺幣' || up === '新台幣' || up === '新臺幣' || up === '元' || up === '$') {
    return 'TWD';
  }
  if (up === 'US$') return 'USD';
  if (up === 'JP¥' || up === '¥' || up === '日幣' || up === '日圓') return 'JPY';
  if (up === '€' || up === '歐元') return 'EUR';
  if (up === '£' || up === '英鎊') return 'GBP';
  if (up === 'HK$' || up === '港幣') return 'HKD';
  if (up === '韓元' || up === '韓幣' || up === '₩') return 'KRW';
  if (/^[A-Z]{3}$/.test(up)) return up;
  return 'TWD';
}

export function estimateTwdAmount(amount, currency = 'TWD') {
  const rate = CURRENCY_RATES_FALLBACK[currency] || 1;
  return Math.round(amount * rate);
}

function extractAmountAndCurrency(text) {
  // 優先抓「金額/消費/刷卡/授權/扣款/實付/總計」附近數字，避免抓到卡號末四碼或時間
  const patterns = [
    /(?:新台幣|新臺幣|台幣|臺幣|NT\$?|NTD|TWD)\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\.([0-9]{1,2}))?\s*元?/i,
    /(?:消費金額|刷卡金額|授權金額|交易金額|扣款金額|簽帳金額|折合台幣|折合臺幣|金額|消費|刷卡|簽帳|授權|實付|付款|退款|刷退)[：:\s\n]*(?:新台幣|新臺幣|台幣|臺幣|NT\$?|NTD|TWD|USD|JPY|EUR|KRW|HKD|GBP|SGD|CNY|US\$|¥|\$)?\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\.([0-9]{1,2}))?\s*(?:元|TWD|NTD|USD|JPY|EUR|KRW|HKD)?/i,
    /(USD|JPY|EUR|KRW|HKD|GBP|SGD|CNY|AUD|THB|US\$|HK\$|NT\$|¥|€|£)\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\.([0-9]{1,2}))?/i,
    /([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\.([0-9]{1,2}))?\s*(元|TWD|NTD|USD|JPY|EUR|KRW|HKD)/i
  ];

  // 檢查是否有明確外幣代碼
  const fxMatch = text.match(/\b(USD|JPY|EUR|KRW|HKD|GBP|SGD|CNY|AUD|THB)\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?)/i);
  if (fxMatch) {
    const currency = normalizeCurrency(fxMatch[1]);
    const amount = Number(fxMatch[2].replace(/,/g, ''));
    if (Number.isFinite(amount) && amount > 0) {
      return { amount, currency };
    }
  }

  for (const rx of patterns) {
    const m = text.match(rx);
    if (!m) continue;
    // 判斷哪個群組是金額
    let rawCur = '';
    let whole = '';
    let dec = '';
    if (/^[A-Za-z$¥€£]+$/.test(m[1] || '')) {
      rawCur = m[1];
      whole = m[2];
      dec = m[3] || '';
    } else {
      whole = m[1];
      dec = m[2] || '';
      rawCur = m[3] || '';
    }
    const numStr = `${whole.replace(/,/g, '')}${dec ? `.${dec}` : ''}`;
    const amount = Number(numStr);
    if (Number.isFinite(amount) && amount > 0) {
      // 若原句含 NT$/新台幣/元 則為 TWD
      const currency = normalizeCurrency(rawCur);
      return { amount, currency };
    }
  }
  return null;
}

function extractCardLast4(text) {
  const patterns = [
    /(?:卡號末四碼|卡號後四碼|卡號末4碼|末四碼|後四碼|末4碼|後4碼|卡尾號|尾號|尾碼|卡號|ending(?:\s+in)?|\*{2,4}|X{2,4})[：:\s\-()（）*X]*([0-9]{4})(?![0-9])/i,
    /\(\s*([0-9]{4})\s*\)/
  ];
  for (const rx of patterns) {
    const m = text.match(rx);
    if (m && m[1]) return m[1];
  }
  return '';
}

function extractMerchant(text, bankName = '') {
  const patterns = [
    /(?:特約商店|消費商店|交易商店|消費地點|交易地點|消費通路|特店名稱|商戶名稱|特店|商店名稱|商店|商家|店家|通路)[：:\s\n]+([^\n，,。；;]{2,50})/,
    /(?:於|在)\s*([^\n，,。；;於在]{2,45}?)\s*(?:刷卡|簽帳|消費|授權|付款|交易|扣款|新台幣|新臺幣|台幣|臺幣|NT\$|NTD|TWD|\$)/,
    /\bat\s+([A-Za-z0-9\u4e00-\u9fff*._\-\s]{2,45}?)(?:\s+on\s+|\.|,|\n|$)/i
  ];

  for (const rx of patterns) {
    const m = text.match(rx);
    if (m && m[1]) {
      const cleaned = m[1]
        .replace(/^(?:貴戶|您|卡友|信用卡|卡片)\s*/, '')
        .replace(/\s*(?:刷卡|簽帳|消費|授權|金額|成功|通知).*$/, '')
        .trim();
      if (cleaned.length >= 2 && cleaned !== bankName && !/^\d{1,2}[:/]\d{2}$/.test(cleaned)) {
        return cleaned.slice(0, 80);
      }
    }
  }
  return '';
}

function extractDateTime(text) {
  // 西元 YYYY/MM/DD HH:mm 或 MM/DD HH:mm
  const fullIso = text.match(/(20\d{2})[/-](\d{1,2})[/-](\d{1,2})(?:[\sT]+(\d{1,2}):(\d{2}))?/);
  if (fullIso) {
    const [, y, m, d, hh = '12', mm = '00'] = fullIso;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T${hh.padStart(2, '0')}:${mm.padStart(2, '0')}:00+08:00`;
  }
  // 民國 115/12/26 或 115年12月26日
  const roc = text.match(/(1\d{2})[年/.-](\d{1,2})[月/.-](\d{1,2})日?(?:\s+(\d{1,2}):(\d{2}))?/);
  if (roc) {
    const y = Number(roc[1]) + 1911;
    const m = roc[2].padStart(2, '0');
    const d = roc[3].padStart(2, '0');
    const hh = (roc[4] || '12').padStart(2, '0');
    const mm = (roc[5] || '00').padStart(2, '0');
    return `${y}-${m}-${d}T${hh}:${mm}:00+08:00`;
  }
  // 僅月/日（例如 12/26 14:30）
  const md = text.match(/(?<!\d)(\d{1,2})[月/](\d{1,2})日?(?:\s+(\d{1,2}):(\d{2}))?/);
  if (md) {
    const now = new Date();
    const y = now.getFullYear();
    const mNum = Number(md[1]);
    const dNum = Number(md[2]);
    if (mNum >= 1 && mNum <= 12 && dNum >= 1 && dNum <= 31) {
      const m = String(mNum).padStart(2, '0');
      const d = String(dNum).padStart(2, '0');
      const hh = (md[3] || String(now.getHours())).padStart(2, '0');
      const mm = (md[4] || String(now.getMinutes())).padStart(2, '0');
      return `${y}-${m}-${d}T${hh}:${mm}:00+08:00`;
    }
  }
  return new Date().toISOString();
}

/**
 * 解析台灣銀行信用卡簡訊／Email 或 Apple Pay 捷徑資料
 */
export function parseTaiwanBankMessage({ text = '', sender = '', sourceChannel = 'bank_sms', cardName = '', merchant = '', amount = null, currency = 'TWD', date = null }) {
  // 1. Apple Pay 捷徑結構化輸入
  if (sourceChannel === 'apple_pay' && (amount !== null && amount !== undefined && amount !== '')) {
    const rawAmountStr = String(amount).trim();
    const numericAmount = Number(rawAmountStr.replace(/[^0-9.]/g, ''));
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return { ok: false, ignored: true, reason: 'Apple Pay 金額為空或無法辨識（可能是交通閘門預扣）' };
    }
    const inferredCurMatch = rawAmountStr.match(/(NT\$|US\$|HK\$|JP¥|USD|JPY|EUR|KRW|HKD|GBP|SGD|CNY|AUD|THB|TWD|NTD|¥|€|£|₩|\$)/i);
    const effectiveCurrency = currency && currency !== 'TWD'
      ? currency
      : (inferredCurMatch ? inferredCurMatch[1] : (currency || 'TWD'));
    const bank = detectTaiwanBank(`${cardName} ${text}`, sender);
    const cleanMerchant = (merchant || extractMerchant(text) || 'Apple Pay 消費').trim();
    const normCur = normalizeCurrency(effectiveCurrency);
    const isLinePay = /line\s*pay|linepay|連加/i.test(`${cleanMerchant} ${text}`);
    return {
      ok: true,
      ignored: false,
      transaction: {
        amount: numericAmount,
        currency: normCur,
        twdAmount: estimateTwdAmount(numericAmount, normCur),
        type: 'expense',
        merchant: cleanMerchant,
        category: categorizeMerchant(cleanMerchant, text),
        transactionDate: date || new Date().toISOString(),
        sourceChannel: 'apple_pay',
        paymentStatus: 'approved',
        bankCode: bank?.code || '',
        bankName: bank?.name || (cardName ? cardName.slice(0, 48) : 'Apple Pay 卡片'),
        cardLast4: extractCardLast4(`${cardName} ${text}`),
        isLinePay,
        linePayStatus: isLinePay ? 'paid_credit_card' : 'none',
        linePointsUsed: 0,
        cardPaidAmount: numericAmount,
        invoiceNumber: '',
        invoiceType: 'none',
        sellerTaxId: '',
        invoiceItems: [],
        reconciled: false,
        note: cardName ? `Apple Pay（${cardName}）自動記帳` : 'Apple Pay 自動記帳'
      }
    };
  }

  const cleanText = cleanNotificationText(String(text || ''));
  if (!cleanText) {
    return { ok: false, ignored: true, reason: '訊息內容為空' };
  }

  // 2. OTP 與驗證碼安全攔截（最高優先）
  if (isOtpOrSecurityMessage(cleanText)) {
    return { ok: false, ignored: true, reason: '偵測到 OTP／安全驗證碼訊息，已自動略過以防誤記' };
  }

  // 3. 帳單提醒／入帳通知（非即時消費）
  if (BILL_REMINDER_PATTERNS.some((rx) => rx.test(cleanText))) {
    return { ok: false, ignored: true, reason: '偵測為帳單繳費提醒或轉入通知，非刷卡消費' };
  }

  // 4. 辨識銀行與金額
  const bank = detectTaiwanBank(`${cardName} ${cleanText}`, sender);
  const money = extractAmountAndCurrency(cleanText);
  if (!money) {
    return { ok: false, ignored: true, reason: '未偵測到有效消費金額' };
  }

  // 5. 判斷交易狀態（失敗 / 退款 / 核准）
  const isDeclined = DECLINED_PATTERNS.some((rx) => rx.test(cleanText));
  const isRefund = !isDeclined && REFUND_PATTERNS.some((rx) => rx.test(cleanText));
  const paymentStatus = isDeclined ? 'declined' : isRefund ? 'refunded' : 'approved';
  const type = isRefund ? 'refund' : 'expense';

  const extractedMerchant = (merchant || extractMerchant(cleanText, bank?.name || '') || (bank ? `${bank.short}刷卡消費` : '信用卡消費')).trim();
  const cardLast4 = extractCardLast4(`${cardName} ${cleanText}`);
  const isLinePay = /line\s*pay|linepay\*?|連加\*?/i.test(`${extractedMerchant} ${cleanText}`);

  // 若為 LINEPAY*商家，清理特店名稱讓報表更直觀
  const displayMerchant = extractedMerchant
    .replace(/^(?:LINE\s*PAY|LINEPAY|連加)[\s*_\-－：:]+/i, '')
    .trim() || extractedMerchant;

  return {
    ok: true,
    ignored: false,
    transaction: {
      amount: money.amount,
      currency: money.currency,
      twdAmount: estimateTwdAmount(money.amount, money.currency),
      type,
      merchant: displayMerchant,
      category: categorizeMerchant(displayMerchant, cleanText),
      transactionDate: date || extractDateTime(cleanText),
      sourceChannel,
      paymentStatus,
      bankCode: bank?.code || '',
      bankName: bank?.name || '未分類台灣銀行',
      cardLast4,
      isLinePay,
      linePayStatus: isLinePay ? (isRefund ? 'refunded' : isDeclined ? 'failed' : 'paid_credit_card') : 'none',
      linePointsUsed: 0,
      cardPaidAmount: isDeclined ? 0 : money.amount,
      invoiceNumber: '',
      invoiceType: 'none',
      sellerTaxId: '',
      invoiceItems: [],
      reconciled: false,
      note: isDeclined
        ? '偵測為刷卡失敗／遭拒通知（不計入支出總額）'
        : isRefund
          ? '偵測為刷退／取消授權通知'
          : isLinePay
            ? '透過銀行刷卡通知偵測為 LINE Pay 綁卡消費'
            : ''
    }
  };
}
