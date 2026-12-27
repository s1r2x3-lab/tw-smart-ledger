/**
 * 台灣全銀行與信用卡發卡機構資料庫（38 家）
 * 涵蓋公股銀行、民營銀行、純網銀、外商在台發卡與國際組織台灣發卡。
 */
export const TAIWAN_BANKS = [
  { code: '808', name: '玉山銀行', short: '玉山', color: '#009E73', aliases: ['玉山銀行', '玉山卡', '玉山信卡', '玉山Wallet', 'E.SUN', 'ESUN', '玉山'] },
  { code: '013', name: '國泰世華銀行', short: '國泰世華', color: '#00A859', aliases: ['國泰世華銀行', '國泰世華', 'CUBE卡', 'CUBE', '國泰卡', 'Cathay United', 'Cathay', '國泰'] },
  { code: '822', name: '中國信託銀行', short: '中國信託', color: '#007C7E', aliases: ['中國信託銀行', '中國信託', '中信銀', '中信卡', '中信LINE Pay卡', 'CTBC', '中信'] },
  { code: '812', name: '台新銀行', short: '台新', color: '#D91B24', aliases: ['台新銀行', '台新銀', '台新卡', 'Richart Life', 'Richart', '太陽卡', '玫瑰卡', 'Taishin', '台新'] },
  { code: '012', name: '台北富邦銀行', short: '台北富邦', color: '#008FD3', aliases: ['台北富邦銀行', '台北富邦', '富邦銀行', '富邦卡', '富邦J卡', 'Fubon', '富邦'] },
  { code: '807', name: '永豐銀行', short: '永豐', color: '#C8102E', aliases: ['永豐銀行', '永豐銀', '永豐卡', '大戶卡', '幣倍卡', 'DAWHO', 'SinoPac', '永豐'] },
  { code: '803', name: '聯邦銀行', short: '聯邦', color: '#0066B3', aliases: ['聯邦銀行', '聯邦銀', '聯邦卡', '賴點卡', '吉鶴卡', 'New New Bank', 'UBOT', '聯邦'] },
  { code: '810', name: '星展銀行(台灣)', short: '星展', color: '#E31837', aliases: ['星展銀行', '星展銀', '星展卡', 'DBS', 'eco永續卡', '星展'] },
  { code: '007', name: '第一銀行', short: '第一銀行', color: '#1A7A4C', aliases: ['第一銀行', '第一商業銀行', '一銀', 'iLEO', 'First Bank'] },
  { code: '008', name: '華南銀行', short: '華南銀行', color: '#CF1F2E', aliases: ['華南銀行', '華南商業銀行', '華銀', '華南卡', 'SnY', 'Hua Nan', '華南'] },
  { code: '017', name: '兆豐銀行', short: '兆豐銀行', color: '#6E2B8B', aliases: ['兆豐銀行', '兆豐國際商銀', '兆豐銀', '兆豐卡', 'Mega Bank', '兆豐'] },
  { code: '009', name: '彰化銀行', short: '彰化銀行', color: '#B71C1C', aliases: ['彰化銀行', '彰化商業銀行', '彰銀', 'My樂卡', 'Chang Hwa', 'CHB'] },
  { code: '004', name: '臺灣銀行', short: '臺灣銀行', color: '#8C1D40', aliases: ['臺灣銀行', '台灣銀行', '臺銀', '台銀', 'Bank of Taiwan', 'BOT'] },
  { code: '005', name: '土地銀行', short: '土地銀行', color: '#00694E', aliases: ['臺灣土地銀行', '台灣土地銀行', '土地銀行', '土銀', 'Land Bank'] },
  { code: '006', name: '合作金庫銀行', short: '合庫銀行', color: '#007A53', aliases: ['合作金庫銀行', '合作金庫', '合庫銀', '合庫卡', 'TCB', '合庫'] },
  { code: '050', name: '臺灣企銀', short: '臺灣企銀', color: '#E65100', aliases: ['臺灣企銀', '台灣企銀', '臺灣中小企銀', '臺企銀', '台企銀', 'TBB'] },
  { code: '011', name: '上海商業儲蓄銀行', short: '上海商銀', color: '#C62828', aliases: ['上海商業儲蓄銀行', '上海商銀', '上海銀行', '小小兵卡', 'SCSB'] },
  { code: '103', name: '新光銀行', short: '新光銀行', color: '#D32F2F', aliases: ['新光銀行', '新光銀', '新光卡', '寰宇現金回饋卡', 'Shin Kong', 'SKB', '新光'] },
  { code: '805', name: '遠東商銀', short: '遠東商銀', color: '#C51162', aliases: ['遠東國際商業銀行', '遠東商銀', '遠東銀行', '遠銀', 'Bankee', 'FEIB'] },
  { code: '809', name: '凱基銀行', short: '凱基銀行', color: '#1565C0', aliases: ['凱基銀行', '凱基銀', '凱基卡', '魔BUY卡', 'KGI Bank', 'KGI', '凱基'] },
  { code: '806', name: '元大銀行', short: '元大銀行', color: '#0D47A1', aliases: ['元大銀行', '元大銀', '元大卡', '鑽金卡', 'Yuanta', '元大'] },
  { code: '081', name: '滙豐(台灣)銀行', short: '滙豐銀行', color: '#DB0011', aliases: ['滙豐銀行', '匯豐銀行', '滙豐(台灣)', '匯豐(台灣)', 'HSBC', '旅人卡', '匯鑽卡', '滙豐', '匯豐'] },
  { code: '052', name: '渣打銀行', short: '渣打銀行', color: '#0072AA', aliases: ['渣打國際商業銀行', '渣打銀行', '渣打銀', '渣打卡', 'Standard Chartered', '渣打'] },
  { code: '824', name: '連線商業銀行(LINE Bank)', short: 'LINE Bank', color: '#06C755', aliases: ['連線商業銀行', 'LINE Bank', '快點卡', '聯名卡'] },
  { code: '823', name: '將來銀行', short: '將來銀行', color: '#F9A825', aliases: ['將來銀行', 'NEXT BANK', '將將卡'] },
  { code: '826', name: '樂天國際銀行', short: '樂天銀行', color: '#BF0000', aliases: ['樂天國際銀行', '樂天銀行', '樂天信用卡', '台灣樂天信用卡', 'Rakuten Card', '樂天'] },
  { code: '048', name: '王道銀行', short: '王道銀行', color: '#FF6F00', aliases: ['王道銀行', '王道銀', 'O-Bank', '王道'] },
  { code: '053', name: '台中銀行', short: '台中銀行', color: '#2E7D32', aliases: ['台中商業銀行', '台中銀行', '台中銀', 'TCBB'] },
  { code: '108', name: '陽信銀行', short: '陽信銀行', color: '#0277BD', aliases: ['陽信商業銀行', '陽信銀行', '陽信銀', 'Sunny Bank', '陽信'] },
  { code: '118', name: '板信商銀', short: '板信商銀', color: '#00838F', aliases: ['板信商業銀行', '板信商銀', '板信銀行', 'BOP', '板信'] },
  { code: '147', name: '三信商銀', short: '三信商銀', color: '#283593', aliases: ['三信商業銀行', '三信商銀', '三信銀行', 'COTABank', '三信'] },
  { code: '016', name: '高雄銀行', short: '高雄銀行', color: '#0288D1', aliases: ['高雄銀行', '高銀', 'Bank of Kaohsiung'] },
  { code: '816', name: '安泰銀行', short: '安泰銀行', color: '#1B5E20', aliases: ['安泰商業銀行', '安泰銀行', '安泰銀', 'EnTie', '安泰'] },
  { code: '021', name: '花旗銀行(已併入星展)', short: '花旗/星展', color: '#003B70', aliases: ['花旗銀行', '花旗卡', 'Citibank', 'Citi'] },
  { code: '700', name: '中華郵政', short: '中華郵政', color: '#2E7D32', aliases: ['中華郵政', '郵局VISA', '郵政VISA', '郵局金融卡', 'Post'] },
  { code: 'AMEX', name: '美國運通(台灣)', short: '美國運通', color: '#006FCF', aliases: ['美國運通', 'American Express', 'AMEX', 'AE卡'] },
  { code: '101', name: '瑞興銀行', short: '瑞興銀行', color: '#5D4037', aliases: ['瑞興銀行', '瑞興商業銀行', '瑞興'] },
  { code: '102', name: '華泰銀行', short: '華泰銀行', color: '#455A64', aliases: ['華泰銀行', '華泰商業銀行', '華泰'] }
];

/**
 * 依簡訊／Email／卡片名稱自動偵測台灣銀行發卡機構
 */
export function detectTaiwanBank(text = '', senderHint = '') {
  const combined = `${senderHint} ${text}`;
  const lower = combined.toLowerCase();

  // 優先比對完整銀行名與長別名，避免短別名誤判
  let bestMatch = null;
  let bestLen = 0;

  for (const bank of TAIWAN_BANKS) {
    for (const alias of bank.aliases) {
      const target = alias.toLowerCase();
      // 英文短別名需要邊界檢查，避免 "bot" / "citi" / "ae" 誤中一般英文單字
      const isAsciiShort = /^[a-z0-9.\s-]+$/i.test(alias) && alias.length <= 5;
      let matched = false;
      if (isAsciiShort) {
        const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        matched = new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, 'i').test(combined);
      } else {
        matched = lower.includes(target);
      }
      if (matched && alias.length > bestLen) {
        bestLen = alias.length;
        bestMatch = bank;
      }
    }
  }

  return bestMatch;
}
