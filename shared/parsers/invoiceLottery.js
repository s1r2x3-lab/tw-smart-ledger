/**
 * 台灣財政部統一發票開獎期別、RSS 解析與全自動對獎引擎
 */

export const FALLBACK_MOF_PERIODS = [
  {
    periodKey: '115-09-10',
    rocYear: 115,
    startMonth: 9,
    endMonth: 10,
    label: '115年 09~10月',
    special: '97606522',
    grand: '76160702',
    first: ['02096005', '28745017', '76740352'],
    extraSix: [],
    drawDate: '2026-11-25',
    link: 'https://www.etax.nat.gov.tw/etw-main/ETW183W2_11509'
  },
  {
    periodKey: '115-07-08',
    rocYear: 115,
    startMonth: 7,
    endMonth: 8,
    label: '115年 07~08月',
    special: '89996565',
    grand: '91098182',
    first: ['54348835', '44991397', '06595111'],
    extraSix: [],
    drawDate: '2026-09-25',
    link: 'https://www.etax.nat.gov.tw/etw-main/ETW183W2_11507'
  },
  {
    periodKey: '115-05-06',
    rocYear: 115,
    startMonth: 5,
    endMonth: 6,
    label: '115年 05~06月',
    special: '38548029',
    grand: '10138845',
    first: ['24121106', '28589937', '83663333'],
    extraSix: [],
    drawDate: '2026-07-25',
    link: 'https://www.etax.nat.gov.tw/etw-main/ETW183W2_11505'
  },
  {
    periodKey: '115-03-04',
    rocYear: 115,
    startMonth: 3,
    endMonth: 4,
    label: '115年 03~04月',
    special: '19531471',
    grand: '85941329',
    first: ['07225810', '20231230', '83518781'],
    extraSix: [],
    drawDate: '2026-05-25',
    link: 'https://www.etax.nat.gov.tw/etw-main/ETW183W2_11503'
  },
  {
    periodKey: '115-01-02',
    rocYear: 115,
    startMonth: 1,
    endMonth: 2,
    label: '115年 01~02月',
    special: '87510041',
    grand: '32220522',
    first: ['21677046', '44662410', '31262513'],
    extraSix: [],
    drawDate: '2026-03-25',
    link: 'https://www.etax.nat.gov.tw/etw-main/ETW183W2_11501'
  },
  {
    periodKey: '114-11-12',
    rocYear: 114,
    startMonth: 11,
    endMonth: 12,
    label: '114年 11~12月',
    special: '97023797',
    grand: '00507588',
    first: ['92377231', '05232592', '78125249'],
    extraSix: [],
    drawDate: '2026-01-25',
    link: 'https://www.etax.nat.gov.tw/etw-main/ETW183W2_11411'
  }
];

function stripCdata(raw = '') {
  return raw.replace(/^<!\[CDATA\[/, '').replace(/\]\]>$/, '').trim();
}

/**
 * 計算該期發票的預計開獎日（次一單月 25 日）
 */
export function computeDrawDate(rocYear, endMonth) {
  const adYear = Number(rocYear) + 1911;
  if (endMonth === 12) {
    return `${adYear + 1}-01-25`;
  }
  return `${adYear}-${String(endMonth + 1).padStart(2, '0')}-25`;
}

/**
 * 依交易日期（ISO 字串）換算所屬台灣統一發票雙月期別
 */
export function getInvoicePeriodFromIsoDate(isoDate = '') {
  const m = String(isoDate || '').match(/^(\d{4})-(\d{2})/);
  if (!m) return null;
  const adYear = Number(m[1]);
  const month = Number(m[2]);
  if (adYear < 2000 || month < 1 || month > 12) return null;

  const rocYear = adYear - 1911;
  const startMonth = month % 2 === 1 ? month : month - 1;
  const endMonth = startMonth + 1;
  const sm = String(startMonth).padStart(2, '0');
  const em = String(endMonth).padStart(2, '0');

  return {
    periodKey: `${rocYear}-${sm}-${em}`,
    rocYear,
    startMonth,
    endMonth,
    label: `${rocYear}年 ${sm}~${em}月`,
    expectedDrawDate: computeDrawDate(rocYear, endMonth)
  };
}

/**
 * 解析財政部稅務入口網官方 RSS XML（https://invoice.etax.nat.gov.tw/invoice.xml）
 */
export function parseMofInvoiceRssXml(xml = '') {
  const items = [];
  const itemMatches = String(xml || '').match(/<item>[\s\S]*?<\/item>/g) || [];

  for (const block of itemMatches) {
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
    const descMatch = block.match(/<description>([\s\S]*?)<\/description>/);
    const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/);
    if (!titleMatch || !descMatch) continue;

    const title = stripCdata(titleMatch[1]);
    const desc = stripCdata(descMatch[1]);
    const link = linkMatch ? stripCdata(linkMatch[1]) : 'https://invoice.etax.nat.gov.tw/';

    const periodMatch = title.match(/(\d{3})\s*年\s*(\d{2})\s*[~-]\s*(\d{2})\s*月/);
    if (!periodMatch) continue;
    const rocYear = Number(periodMatch[1]);
    const startMonth = Number(periodMatch[2]);
    const endMonth = Number(periodMatch[3]);

    const specialMatch = desc.match(/特別獎[：:\s]*([0-9]{8})/);
    const grandMatch = desc.match(/特獎[：:\s]*([0-9]{8})/);
    const firstMatch = desc.match(/頭獎[：:\s]*([0-9、,\s]+)/);
    const extraMatch = desc.match(/增開六獎[：:\s]*([0-9、,\s]+)/);

    if (!specialMatch || !grandMatch || !firstMatch) continue;

    const first = (firstMatch[1].match(/[0-9]{8}/g) || []).slice(0, 6);
    const extraSix = extraMatch ? extraMatch[1].match(/[0-9]{3}/g) || [] : [];

    items.push({
      periodKey: `${rocYear}-${String(startMonth).padStart(2, '0')}-${String(endMonth).padStart(2, '0')}`,
      rocYear,
      startMonth,
      endMonth,
      label: `${rocYear}年 ${String(startMonth).padStart(2, '0')}~${String(endMonth).padStart(2, '0')}月`,
      special: specialMatch[1],
      grand: grandMatch[1],
      first,
      extraSix,
      drawDate: computeDrawDate(rocYear, endMonth),
      link
    });
  }

  return items;
}

/**
 * 擷取發票號碼中的 8 碼純數字（支援 AB-12345678 或 AB12345678 或 12345678）
 */
export function extractInvoiceDigits(invoiceNumber = '') {
  const m = String(invoiceNumber || '').toUpperCase().match(/([0-9]{8})$/);
  return m ? m[1] : '';
}

const FIRST_PRIZE_TIERS = [
  { digits: 8, tier: 'first', prizeName: '頭獎', prizeAmount: 200000 },
  { digits: 7, tier: 'second', prizeName: '二獎', prizeAmount: 40000 },
  { digits: 6, tier: 'third', prizeName: '三獎', prizeAmount: 10000 },
  { digits: 5, tier: 'fourth', prizeName: '四獎', prizeAmount: 4000 },
  { digits: 4, tier: 'fifth', prizeName: '五獎', prizeAmount: 1000 },
  { digits: 3, tier: 'sixth', prizeName: '六獎', prizeAmount: 200 }
];

/**
 * 比對單張 8 碼發票是否中獎
 */
export function checkInvoicePrize(invoiceNumber, period) {
  const digits = extractInvoiceDigits(invoiceNumber);
  if (!digits || !period) {
    return { won: false, prizeName: '', prizeAmount: 0, matchedDigits: 0, tier: 'invalid' };
  }

  if (period.special && digits === period.special) {
    return { won: true, prizeName: '特別獎', prizeAmount: 10000000, matchedDigits: 8, tier: 'special' };
  }
  if (period.grand && digits === period.grand) {
    return { won: true, prizeName: '特獎', prizeAmount: 2000000, matchedDigits: 8, tier: 'grand' };
  }

  let best = null;
  for (const target of period.first || []) {
    for (const rule of FIRST_PRIZE_TIERS) {
      if (digits.slice(-rule.digits) === target.slice(-rule.digits)) {
        if (!best || rule.prizeAmount > best.prizeAmount) {
          best = {
            won: true,
            prizeName: rule.prizeName,
            prizeAmount: rule.prizeAmount,
            matchedDigits: rule.digits,
            tier: rule.tier
          };
        }
        break;
      }
    }
  }
  if (best) return best;

  for (const ext of period.extraSix || []) {
    if (digits.slice(-3) === ext) {
      return { won: true, prizeName: '增開六獎', prizeAmount: 200, matchedDigits: 3, tier: 'extra_six' };
    }
  }

  return { won: false, prizeName: '未中獎', prizeAmount: 0, matchedDigits: 0, tier: 'none' };
}

/**
 * 紙本發票快速「末三碼」對獎（適合手邊有一疊發票時快速核對）
 */
export function quickCheckLast3Digits(last3Raw = '', period) {
  const last3 = String(last3Raw || '').replace(/\D/g, '');
  if (last3.length !== 3 || !period) {
    return { status: 'incomplete', message: '請輸入發票末 3 碼數字' };
  }

  const hits = [];
  if (period.special?.endsWith(last3)) {
    hits.push({ kind: 'special_candidate', label: `末三碼符合特別獎（${period.special}）！請立刻核對完整 8 碼` });
  }
  if (period.grand?.endsWith(last3)) {
    hits.push({ kind: 'grand_candidate', label: `末三碼符合特獎（${period.grand}）！請立刻核對完整 8 碼` });
  }
  for (const f of period.first || []) {
    if (f.endsWith(last3)) {
      hits.push({ kind: 'first_hit', label: `恭喜至少中六獎 NT$200！請核對頭獎全碼（${f}）確認是否中二～頭獎` });
    }
  }
  for (const ext of period.extraSix || []) {
    if (ext === last3) {
      hits.push({ kind: 'extra_six', label: '恭喜中增開六獎 NT$200！' });
    }
  }

  if (hits.length === 0) {
    return { status: 'miss', message: `末三碼 ${last3} 未中獎`, hits: [] };
  }
  const guaranteedWin = hits.some((h) => h.kind === 'first_hit' || h.kind === 'extra_six');
  return {
    status: guaranteedWin ? 'won' : 'check_full',
    message: hits.map((h) => h.label).join('；'),
    hits
  };
}

/**
 * 批次對獎使用者帳本中的所有已掃描發票（支援 QR 與傳統發票）
 */
export function checkAllTransactionsLottery(transactions = [], periods = []) {
  const periodMap = new Map(periods.map((p) => [p.periodKey, p]));
  const winners = [];
  const notDrawnYet = [];
  const checkedNoWin = [];
  let totalPrizeAmount = 0;

  for (const tx of transactions) {
    if (!tx.invoiceNumber) continue;
    const digits = extractInvoiceDigits(tx.invoiceNumber);
    if (!digits) continue;

    const periodInfo = getInvoicePeriodFromIsoDate(tx.transactionDate);
    if (!periodInfo) continue;

    const official = periodMap.get(periodInfo.periodKey);
    if (!official) {
      notDrawnYet.push({
        tx,
        periodLabel: periodInfo.label,
        expectedDrawDate: periodInfo.expectedDrawDate
      });
      continue;
    }

    const result = checkInvoicePrize(tx.invoiceNumber, official);
    if (result.won) {
      totalPrizeAmount += result.prizeAmount;
      winners.push({
        tx,
        periodLabel: official.label,
        ...result
      });
    } else {
      checkedNoWin.push({
        tx,
        periodLabel: official.label
      });
    }
  }

  return {
    totalInvoices: winners.length + notDrawnYet.length + checkedNoWin.length,
    winners,
    totalPrizeAmount,
    notDrawnYet,
    checkedNoWin
  };
}
