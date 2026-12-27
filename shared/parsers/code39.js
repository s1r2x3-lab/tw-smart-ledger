/**
 * 標準 ISO/IEC 16388 Code 39 條碼編碼器（台灣財政部手機條碼載具指定規格）
 * 每個字元由 9 個元素組成（5 條黑線 + 4 條白空，交替排列），其中 3 寬 (w) 6 窄 (n)。
 */
const CODE39_MAP = {
  '0': 'nnnwwnwnn',
  '1': 'wnnwnnnnw',
  '2': 'nnwwnnnnw',
  '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw',
  '5': 'wnnwwnnnn',
  '6': 'nnwwwnnnn',
  '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn',
  '9': 'nnwwnnwnn',
  A: 'wnnnnwnnw',
  B: 'nnwnnwnnw',
  C: 'wnwnnwnnn',
  D: 'nnnnwwnnw',
  E: 'wnnnwwnnn',
  F: 'nnwnwwnnn',
  G: 'nnnnnwwnw',
  H: 'wnnnnwwnn',
  I: 'nnwnnwwnn',
  J: 'nnnnwwwnn',
  K: 'wnnnnnnww',
  L: 'nnwnnnnww',
  M: 'wnwnnnnwn',
  N: 'nnnnwnnww',
  O: 'wnnnwnnwn',
  P: 'nnwnwnnwn',
  Q: 'nnnnnnwww',
  R: 'wnnnnnwwn',
  S: 'nnwnnnwwn',
  T: 'nnnnwnwwn',
  U: 'wwnnnnnnw',
  V: 'nwwnnnnnw',
  W: 'wwwnnnnnn',
  X: 'nwnnwnnnw',
  Y: 'wwnnwnnnn',
  Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw',
  '.': 'wwnnnnwnn',
  ' ': 'nwwnnnwnn',
  '$': 'nwnwnwnnn',
  '/': 'nwnwnnnwn',
  '+': 'nwnnnwnwn',
  '%': 'nnnwnwnwn',
  '*': 'nwnnwnwnn'
};

/**
 * 驗證財政部手機條碼載具格式（/ 開頭 + 7 碼大寫英數字、+、-、.）
 */
export function isValidTaiwanCarrierCode(code = '') {
  return /^\/[0-9A-Z.+\-]{7}$/.test(String(code || '').trim().toUpperCase());
}

/**
 * 驗證台灣電子發票愛心碼（3~7 碼純數字）
 */
export function isValidTaiwanDonateCode(code = '') {
  return /^[0-9]{3,7}$/.test(String(code || '').trim());
}

/**
 * 將字串轉換為 Code 39 向量條碼矩形座標（含前後 * 起訖碼與靜音區）
 */
export function encodeCode39Bars(rawText = '', wideRatio = 3, quietUnits = 10) {
  const clean = String(rawText || '').trim().toUpperCase();
  if (!clean) return { ok: false, error: '條碼內容為空', bars: [], totalUnits: 0 };

  for (const ch of clean) {
    if (!CODE39_MAP[ch] || ch === '*') {
      return { ok: false, error: `不支援的 Code 39 字元：${ch}`, bars: [], totalUnits: 0 };
    }
  }

  const full = `*${clean}*`;
  const bars = [];
  let cursor = quietUnits;

  for (let c = 0; c < full.length; c++) {
    const pattern = CODE39_MAP[full[c]];
    for (let i = 0; i < pattern.length; i++) {
      const width = pattern[i] === 'w' ? wideRatio : 1;
      const isBlackBar = i % 2 === 0;
      if (isBlackBar) {
        bars.push({ x: cursor, width });
      }
      cursor += width;
    }
    // 字元間隙（1 窄白空）
    if (c < full.length - 1) {
      cursor += 1;
    }
  }

  const totalUnits = cursor + quietUnits;
  return { ok: true, encodedText: clean, bars, totalUnits };
}
