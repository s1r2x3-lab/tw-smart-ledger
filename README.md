# 台帳通 TW Smart Ledger

專為台灣 iPhone 使用者設計的智慧自動記帳 PWA，整合 **iPhone 捷徑背景自動執行**、**台灣 38 家全銀行信用卡偵測**、**LINE Pay 付款情況深度拆解**、**財政部電子發票雙 QR 掃描**、**傳統紙本發票相機 OCR**、**統一發票自動對獎** 與 **結帳手機條碼載具（Code 39）**。

🌐 **線上體驗**：https://tw-smart-ledger.cloud.run

## 核心特色

- **iPhone 背景自動記帳（免提供網銀密碼）**
  - 內建專屬加密 Webhook 端點（`POST /api/ingest/shortcut`），雲端僅於純後端 `automationKeySecrets` 集合保存 SHA-256 雜湊。
  - 支援 4 大 iOS「捷徑」自動化通道：Apple Pay 交易感應、銀行刷卡簡訊、銀行／LINE Pay 消費 Email、動作按鈕／背面輕點截圖辨識 LINE Pay。
- **全台灣 38 家銀行與發卡機構偵測（含 OTP 安全攔截）**
  - 涵蓋公股、民營、外商在台及純網銀（玉山、國泰世華、中信、台新、富邦、永豐、聯邦、星展、第一、華南、兆豐、彰銀、臺銀、土銀、合庫、LINE Bank、將來、樂天、王道、滙豐、渣打、美國運通、中華郵政等）。
  - 嚴格攔截中英文 OTP／3D 驗證碼與帳單繳費提醒，支援外幣估算與刷退／刷卡失敗判斷。
- **LINE Pay 6 種付款狀態自動判斷**
  - 精準拆解：信用卡實付、LINE POINTS 點數折抵＋信用卡混合付款、LINE POINTS 全額折抵（實付 NT\$0）、iPASS MONEY 餘額付款、退款／取消、付款失敗。
- **電子發票雙 QR ＋ 傳統紙本發票相機 OCR**
  - 依財政部 v1.9 規格離線解碼左右雙 QR Code（字軌號碼、民國轉西元日期、16 進位未稅／含稅金額、賣方統編與檢查碼驗證、完整品項明細）。
  - 內建影像高對比前處理與瀏覽器端繁體中文 OCR（`Tesseract.js`）解析長條收銀機／二聯三聯傳統紙本發票。
- **跨通道自動去重配對**
  - 結合 64-bit FNV-1a 指紋與時間金額配對，自動合併同一筆消費的「銀行刷卡通知＋LINE Pay 詳情＋掃描發票」，不重複記帳。
- **財政部統一發票自動對獎 ＋ 結帳手機條碼載具**
  - 即時同步財政部稅務入口網官方開獎 RSS（特別獎 1,000 萬～六獎 200 元），批次對獎帳本所有發票，並附紙本發票末 3 碼速對機。
  - 內建標準 ISO/IEC 16388 Code 39 向量條碼產生器，一鍵全螢幕亮出手機條碼載具與愛心捐贈碼給店員掃描。

## 本機開發與測試

```bash
npm install
npm test          # 執行 9 組核心解析器與對獎／條碼單元測試
npm run lint:rules # 靜態檢查 firestore.rules
npm run build     # 建置前端 PWA 至 dist/
npm start         # 啟動 Node.js 伺服器（預設 port 8080）
```

## 專案結構

- `shared/parsers/` — 前後端共用的台灣金融與發票純 JS 解析引擎（銀行、LINE Pay、雙 QR、傳統發票 OCR、對獎、Code 39、防重複配對）
- `server.js` — Express 伺服器（iPhone 捷徑 Webhook、安全金鑰輪替、財政部開獎 RSS 代理與快取）
- `src/` — React + Tailwind CSS 行動優先 PWA 前端
- `firestore.rules` — 最小權限單一擁有者 Firestore 安全規則
- `tests/parsers.test.js` — Node.js 內建測試套件（由 GitHub Actions CI 自動執行）

## 開源致謝（MIT）

- `shiftline-tw/docrush` — 財政部電子發票雙 QR Code v1.9 解碼規範參考
- `scales-baby/private-apple-pay-shortcuts` — OTP 驗證碼安全攔截與 64-bit FNV-1a 去重設計參考
- `TedLin1993/all-set-tw` — 台灣刷卡與發票自動配對去重概念參考
