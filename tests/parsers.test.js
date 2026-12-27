import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TAIWAN_BANKS,
  detectTaiwanBank,
  parseAnyInput,
  parseTaiwanQrInvoice,
  parseTraditionalInvoiceOcr,
  isValidTaiwanTaxId,
  evaluateDeduplication
} from '../shared/parsers/index.js';

test('supports at least 35 Taiwan banks and detects major & digital banks', () => {
  assert.ok(TAIWAN_BANKS.length >= 35);
  assert.equal(detectTaiwanBank('【玉山銀行】刷卡通知')?.code, '808');
  assert.equal(detectTaiwanBank('國泰世華CUBE卡末四碼3309')?.code, '013');
  assert.equal(detectTaiwanBank('中國信託銀行消費通知')?.code, '822');
  assert.equal(detectTaiwanBank('台新Richart卡消費')?.code, '812');
  assert.equal(detectTaiwanBank('連線商業銀行 LINE Bank 快點卡')?.code, '824');
  assert.equal(detectTaiwanBank('星展銀行 DBS eco永續卡')?.code, '810');
  assert.equal(detectTaiwanBank('臺灣銀行信用卡消費')?.code, '004');
  assert.equal(detectTaiwanBank('American Express 刷卡消費')?.code, 'AMEX');
});

test('strictly rejects OTP and 3D secure messages in Chinese and English', () => {
  const otp1 = parseAnyInput({
    text: '永豐銀行3D安全驗證碼：849201，有效時間5分鐘，切勿告知他人以防詐騙（消費金額NT$3,200）。',
    sender: '永豐銀行'
  });
  assert.equal(otp1.ok, false);
  assert.equal(otp1.ignored, true);

  const otp2 = parseAnyInput({
    text: 'Your DBS OTP is 123456 to approve NT$1,500 at Starbucks. Do not share.',
    sender: 'DBS'
  });
  assert.equal(otp2.ok, false);
});

test('parses Taiwan credit card SMS, foreign currency, refunds, and Apple Pay', () => {
  const esun = parseAnyInput({
    text: '【玉山銀行】您卡號末四碼8821於12/26 12:35在星巴克信義門市消費新台幣155元，交易已核准。',
    sender: '玉山銀行'
  });
  assert.equal(esun.ok, true);
  assert.equal(esun.transaction.bankCode, '808');
  assert.equal(esun.transaction.cardLast4, '8821');
  assert.equal(esun.transaction.amount, 155);
  assert.equal(esun.transaction.category, '餐飲美食');

  const fx = parseAnyInput({
    text: '台新銀行通知：貴戶卡號末四碼5501於2026/12/26於DONKI SHIBUYA消費JPY 8,500元，授權成功。',
    sender: '台新銀行'
  });
  assert.equal(fx.ok, true);
  assert.equal(fx.transaction.currency, 'JPY');
  assert.equal(fx.transaction.amount, 8500);
  assert.ok(fx.transaction.twdAmount > 1000 && fx.transaction.twdAmount < 3000);

  const refund = parseAnyInput({
    text: '台北富邦銀行：卡號後四碼1042於momo購物網取消交易刷退新台幣1,290元。',
    sender: '台北富邦'
  });
  assert.equal(refund.ok, true);
  assert.equal(refund.transaction.type, 'refund');
  assert.equal(refund.transaction.paymentStatus, 'refunded');

  const ap = parseAnyInput({
    mode: 'apple_pay',
    amount: '240',
    merchant: '全家便利商店',
    cardName: '國泰世華 CUBE (3309)'
  });
  assert.equal(ap.ok, true);
  assert.equal(ap.transaction.bankCode, '013');
  assert.equal(ap.transaction.cardLast4, '3309');
  assert.equal(ap.transaction.category, '超商量販');
});

test('detects all LINE Pay payment statuses accurately', () => {
  const mixed = parseAnyInput({
    sender: 'LINE Pay',
    text: 'LINE Pay 付款完成通知\n商店名稱：全聯福利中心\n付款總金額：NT$520\n使用 LINE POINTS 折抵：70 點\n信用卡實付：NT$450（中國信託 末四碼 7712）'
  });
  assert.equal(mixed.ok, true);
  assert.equal(mixed.transaction.isLinePay, true);
  assert.equal(mixed.transaction.linePayStatus, 'paid_mixed_points');
  assert.equal(mixed.transaction.amount, 520);
  assert.equal(mixed.transaction.linePointsUsed, 70);
  assert.equal(mixed.transaction.cardPaidAmount, 450);
  assert.equal(mixed.transaction.bankCode, '822');

  const pointsOnly = parseAnyInput({
    sender: 'LINE Pay',
    text: 'LINE Pay 付款成功！商店：7-ELEVEN，付款總金額 NT$89，LINE POINTS 折抵 89 點，信用卡實付 NT$0。'
  });
  assert.equal(pointsOnly.ok, true);
  assert.equal(pointsOnly.transaction.linePayStatus, 'paid_points_only');
  assert.equal(pointsOnly.transaction.cardPaidAmount, 0);

  const ipass = parseAnyInput({
    sender: 'LINE Pay',
    text: 'LINE Pay 通知：您於 50嵐忠孝店 完成付款，交易金額 NT$65，付款方式：iPASS MONEY 帳戶餘額扣款 65 元。'
  });
  assert.equal(ipass.ok, true);
  assert.equal(ipass.transaction.linePayStatus, 'paid_ipass_money');

  const bankLinePay = parseAnyInput({
    sender: '國泰世華',
    text: '國泰世華CUBE卡末四碼3309於2026/12/26 19:10於LINEPAY*壽司郎台北館前店刷卡NT$640元。'
  });
  assert.equal(bankLinePay.ok, true);
  assert.equal(bankLinePay.transaction.isLinePay, true);
  assert.equal(bankLinePay.transaction.linePayStatus, 'paid_credit_card');
  assert.equal(bankLinePay.transaction.merchant, '壽司郎台北館前店');
});

test('decodes MOF v1.9 dual QR e-invoice and validates Taiwan tax ID', () => {
  assert.equal(isValidTaiwanTaxId('04595252'), true);
  assert.equal(isValidTaiwanTaxId('03707901'), true);
  assert.equal(isValidTaiwanTaxId('12345679'), false);

  const left = 'AB112233441151226999900000144000001540000000004595252ydXZt4LAN1UHN/j1juVcRA==:**********:2:3:1:大冰拿鐵:1:155:起司可頌:1:85';
  const right = '**:黑糖珍珠鮮奶:1:100';
  const res = parseTaiwanQrInvoice(left, right);
  assert.equal(res.ok, true);
  assert.equal(res.invoice.invoiceNumber, 'AB-11223344');
  assert.equal(res.invoice.isoDate, '2026-12-26');
  assert.equal(res.invoice.totalAmount, 340);
  assert.equal(res.invoice.items.length, 3);
  assert.equal(res.invoice.items[2].name, '黑糖珍珠鮮奶');
});

test('parses traditional paper invoice OCR text with ROC date and OCR digit cleanup', () => {
  const ocr = `統一發票（收銀機二聯式）
台灣中油股份有限公司 台北信義加油站
統一編號: 03707901
發票號碼: CD-8845I29O
115年12月26日 18:24
總計: NT$980 TX`;
  const res = parseTraditionalInvoiceOcr(ocr);
  assert.equal(res.ok, true);
  assert.equal(res.parsed.invoiceNumber, 'CD-88451290');
  assert.equal(res.parsed.isoDate, '2026-12-26');
  assert.equal(res.parsed.sellerTaxId, '03707901');
  assert.equal(res.parsed.totalAmount, 980);
  assert.equal(res.confidence, 100);
});

test('reconciles LINE Pay + bank SMS and invoice + credit card without double counting', () => {
  const bankCard = parseAnyInput({
    sender: '中國信託',
    text: '中國信託末四碼7712於2026/12/26 20:15於LINEPAY*全聯福利中心消費NT$450元。'
  }).transaction;
  bankCard.id = 'tx-bank-1';

  const linePayDetail = parseAnyInput({
    sender: 'LINE Pay',
    text: 'LINE Pay 付款完成通知\n商店名稱：全聯福利中心\n付款總金額：NT$520\n使用 LINE POINTS 折抵：70 點\n信用卡實付：NT$450（中國信託 末四碼 7712）\n交易時間：2026/12/26 20:15'
  }).transaction;

  const mergedLp = evaluateDeduplication(linePayDetail, [bankCard]);
  assert.equal(mergedLp.action, 'merge_reconcile');
  assert.equal(mergedLp.matchedId, 'tx-bank-1');
  assert.equal(mergedLp.mergedPatch.linePointsUsed, 70);

  const invoiceTx = parseAnyInput({
    mode: 'qr_invoice',
    qrLeft: 'AB112233441151226999900000144000002080000000004595252ydXZt4LAN1UHN/j1juVcRA==:**********:1:1:1:鮮奶:1:520'
  }).transaction;
  // 0x208 = 520
  const mergedInv = evaluateDeduplication(invoiceTx, [{ ...bankCard, amount: 520, twdAmount: 520 }]);
  assert.equal(mergedInv.action, 'merge_reconcile');
  assert.equal(mergedInv.mergedPatch.invoiceNumber, 'AB-11223344');
});

import {
  encodeCode39Bars,
  isValidTaiwanCarrierCode,
  isValidTaiwanDonateCode,
  FALLBACK_MOF_PERIODS,
  parseMofInvoiceRssXml,
  getInvoicePeriodFromIsoDate,
  checkInvoicePrize,
  quickCheckLast3Digits,
  checkAllTransactionsLottery
} from '../shared/parsers/index.js';

test('validates Taiwan mobile carrier barcode and encodes ISO Code 39 bars', () => {
  assert.equal(isValidTaiwanCarrierCode('/AB12+CD'), true);
  assert.equal(isValidTaiwanCarrierCode('/0.9-XY+'), true);
  assert.equal(isValidTaiwanCarrierCode('AB123456'), false);
  assert.equal(isValidTaiwanCarrierCode('/AB12'), false);
  assert.equal(isValidTaiwanDonateCode('919'), true);
  assert.equal(isValidTaiwanDonateCode('25885'), true);
  assert.equal(isValidTaiwanDonateCode('12'), false);

  const encoded = encodeCode39Bars('/AB12+CD');
  assert.equal(encoded.ok, true);
  assert.equal(encoded.encodedText, '/AB12+CD');
  // 8 chars + 2 start/stop '*' = 10 chars * 5 black bars per char = 50 bars
  assert.equal(encoded.bars.length, 50);
  assert.ok(encoded.totalUnits > 100);
});

test('parses MOF RSS XML and accurately checks Taiwan Uniform Invoice prizes', () => {
  const sampleXml = `<?xml version="1.0" encoding="UTF-8"?><rss><channel><item>
    <title><![CDATA[115年 09~10月]]></title>
    <link><![CDATA[https://www.etax.nat.gov.tw/etw-main/ETW183W2_11509]]></link>
    <description><![CDATA[<p>特別獎：97606522</p><p>特獎：76160702</p><p>頭獎：02096005、28745017、76740352</p>]]></description>
  </item></channel></rss>`;

  const periods = parseMofInvoiceRssXml(sampleXml);
  assert.equal(periods.length, 1);
  const p = periods[0];
  assert.equal(p.periodKey, '115-09-10');
  assert.equal(p.special, '97606522');
  assert.equal(p.first.length, 3);

  assert.equal(checkInvoicePrize('AB-97606522', p).prizeAmount, 10000000);
  assert.equal(checkInvoicePrize('CD-76160702', p).prizeAmount, 2000000);
  assert.equal(checkInvoicePrize('EF-02096005', p).prizeAmount, 200000);
  assert.equal(checkInvoicePrize('GH-92096005', p).prizeAmount, 40000);
  assert.equal(checkInvoicePrize('IJ-11096005', p).prizeAmount, 10000);
  assert.equal(checkInvoicePrize('KL-99996005', p).prizeAmount, 4000);
  assert.equal(checkInvoicePrize('MN-99996005'.replace('96005', '16005'), p).prizeAmount, 1000);
  assert.equal(checkInvoicePrize('OP-11111005', p).prizeAmount, 200);
  assert.equal(checkInvoicePrize('QR-11111999', p).won, false);

  const q3Win = quickCheckLast3Digits('005', p);
  assert.equal(q3Win.status, 'won');
  const q3Special = quickCheckLast3Digits('522', p);
  assert.equal(q3Special.status, 'check_full');
  const q3Miss = quickCheckLast3Digits('999', p);
  assert.equal(q3Miss.status, 'miss');

  assert.equal(getInvoicePeriodFromIsoDate('2026-10-18T12:00:00+08:00')?.periodKey, '115-09-10');
  assert.equal(getInvoicePeriodFromIsoDate('2026-12-26T12:00:00+08:00')?.expectedDrawDate, '2027-01-25');

  const batch = checkAllTransactionsLottery(
    [
      { id: '1', invoiceNumber: 'AB-11111005', transactionDate: '2026-10-02T12:00:00+08:00', merchant: '7-11' },
      { id: '2', invoiceNumber: 'CD-88451290', transactionDate: '2026-12-26T12:00:00+08:00', merchant: '中油' },
      { id: '3', invoiceNumber: 'EF-00000000', transactionDate: '2026-09-15T12:00:00+08:00', merchant: '全家' }
    ],
    FALLBACK_MOF_PERIODS
  );
  assert.equal(batch.winners.length, 1);
  assert.equal(batch.totalPrizeAmount, 200);
  assert.equal(batch.notDrawnYet.length, 1);
  assert.equal(batch.checkedNoWin.length, 1);
});
