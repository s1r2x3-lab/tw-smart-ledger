import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Camera,
  QrCode,
  FileText,
  Upload,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RefreshCw,
  Save,
  Sparkles,
  StopCircle,
  Trophy
} from 'lucide-react';
import {
  classifyTaiwanInvoiceQr,
  parseTaiwanQrInvoice,
  parseTraditionalInvoiceOcr
} from '../../shared/parsers/index.js';
import InvoiceLotteryTab from './InvoiceLotteryTab.jsx';

const SAMPLE_LEFT_QR =
  'AB112233441151226999900000144000001540000000004595252ydXZt4LAN1UHN/j1juVcRA==:**********:2:3:1:大冰拿鐵:1:155:起司可頌:1:85';
const SAMPLE_RIGHT_QR = '**:黑糖珍珠鮮奶:1:100';

const SAMPLE_TRADITIONAL_OCR = `統一發票（收銀機二聯式）
台灣中油股份有限公司 台北信義加油站
統一編號: 03707901
發票號碼: CD-88451290
115年12月26日 18:24
95無鉛汽油 32.5公升
總計: NT$980 TX
現金實收: 1000 找零: 20`;

export default function InvoiceScannerTab({
  onSaveTransaction,
  initialSubMode = 'qr',
  transactions = [],
  lotteryData = null,
  onRefreshLottery,
  refreshingLottery = false,
  preference = null,
  onSavePreference,
  onOpenCheckoutBarcode
}) {
  const [scanMode, setScanMode] = useState(initialSubMode); // 'qr' | 'traditional' | 'lottery'
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');

  useEffect(() => {
    if (initialSubMode) setScanMode(initialSubMode);
  }, [initialSubMode]);

  // QR 狀態
  const [qrLeft, setQrLeft] = useState('');
  const [qrRight, setQrRight] = useState('');
  const [qrResult, setQrResult] = useState(null);

  // 傳統紙本發票 OCR 狀態
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrStatus, setOcrStatus] = useState('');
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrRawText, setOcrRawText] = useState('');
  const [previewImage, setPreviewImage] = useState('');

  // 共用可編輯草稿（確認後寫入帳本）
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const fileInputRef = useRef(null);

  function stopCamera() {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }

  useEffect(() => {
    return () => stopCamera();
  }, []);

  // 當切換模式時關閉相機
  useEffect(() => {
    stopCamera();
    setCameraError('');
  }, [scanMode]);

  function applyQrStrings(nextLeft, nextRight) {
    setQrLeft(nextLeft);
    setQrRight(nextRight);
    if (!nextLeft) {
      setQrResult(null);
      return;
    }
    const parsed = parseTaiwanQrInvoice(nextLeft, nextRight);
    setQrResult(parsed);
    if (parsed.ok) {
      setDraft({ ...parsed.transaction });
      setFeedback(null);
    }
  }

  function handleDetectedQrText(codeText) {
    const kind = classifyTaiwanInvoiceQr(codeText);
    if (kind === 'left') {
      applyQrStrings(codeText, qrRight);
      if (!qrRight) {
        setFeedback({ type: 'info', text: '已讀到左側 QR 發票！若有右側 QR 可繼續掃描以取得完整品項，或直接入帳。' });
      }
    } else if (kind === 'right') {
      applyQrStrings(qrLeft, codeText);
      if (qrLeft) {
        stopCamera();
        setFeedback({ type: 'success', text: '左右雙 QR Code 已完整合併解析！' });
      } else {
        setFeedback({ type: 'info', text: '已讀到右側品項 QR，請將鏡頭左移對準左側 QR Code。' });
      }
    } else {
      setFeedback({ type: 'warn', text: '偵測到非台灣電子發票格式 QR Code，請對準發票下方左右 QR 碼。' });
    }
  }

  async function startCamera() {
    setCameraError('');
    setFeedback(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.setAttribute('playsinline', 'true');
          videoRef.current.play().catch(() => {});
          if (scanMode === 'qr') {
            tickQrScan();
          }
        }
      });
    } catch (err) {
      setCameraError(
        `無法開啟相機（${err?.message || '請在 iPhone Safari 允許相機權限'}）。您也可以直接使用下方「拍照／上傳發票圖片」按鈕。`
      );
    }
  }

  function tickQrScan() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !streamRef.current) return;

    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const found = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'dontInvert'
      });
      if (found?.data) {
        handleDetectedQrText(found.data);
      }
    }
    rafRef.current = requestAnimationFrame(tickQrScan);
  }

  // 對影像做灰階與高對比強化，提升台灣傳統長條發票熱感／點陣字 OCR 準確度
  function preprocessCanvasForOcr(sourceCanvas) {
    const out = document.createElement('canvas');
    const maxW = 1400;
    const scale = sourceCanvas.width > maxW ? maxW / sourceCanvas.width : 1;
    out.width = Math.round(sourceCanvas.width * scale);
    out.height = Math.round(sourceCanvas.height * scale);
    const ctx = out.getContext('2d');
    ctx.drawImage(sourceCanvas, 0, 0, out.width, out.height);
    const imgData = ctx.getImageData(0, 0, out.width, out.height);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      // 對比強化
      const boosted = gray > 145 ? 255 : gray < 85 ? 0 : Math.min(255, Math.max(0, (gray - 115) * 2.2 + 128));
      d[i] = d[i + 1] = d[i + 2] = boosted;
    }
    ctx.putImageData(imgData, 0, 0);
    return out;
  }

  async function runOcrOnCanvas(sourceCanvas) {
    setOcrRunning(true);
    setOcrProgress(5);
    setOcrStatus('影像增強與載入繁體中文辨識引擎...');
    setFeedback(null);
    try {
      const enhanced = preprocessCanvasForOcr(sourceCanvas);
      setPreviewImage(enhanced.toDataURL('image/jpeg', 0.85));

      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker('chi_tra+eng', 1, {
        logger: (m) => {
          if (m.status) setOcrStatus(`辨識中：${m.status}`);
          if (typeof m.progress === 'number') {
            setOcrProgress(Math.max(10, Math.round(m.progress * 100)));
          }
        }
      });
      const { data } = await worker.recognize(enhanced);
      await worker.terminate();

      const text = (data?.text || '').trim();
      setOcrRawText(text);
      const parsed = parseTraditionalInvoiceOcr(text);
      if (parsed.ok) {
        setDraft({ ...parsed.transaction });
        setFeedback({
          type: parsed.confidence >= 60 ? 'success' : 'info',
          text: `傳統發票 OCR 完成（信心度 ${parsed.confidence}%），請核對下方號碼與金額後入帳。`
        });
      } else {
        setFeedback({ type: 'warn', text: parsed.error });
      }
    } catch (err) {
      setFeedback({ type: 'error', text: `OCR 辨識失敗：${err?.message || '請確認網路連線或重新拍攝清晰照片'}` });
    } finally {
      setOcrRunning(false);
    }
  }

  async function captureCameraFrameForOcr() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    stopCamera();
    await runOcrOnCanvas(canvas);
  }

  async function handleFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setFeedback(null);

    const imgUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = async () => {
      const canvas = canvasRef.current || document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(imgUrl);

      if (scanMode === 'qr') {
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const found = jsQR(imageData.data, imageData.width, imageData.height);
        if (found?.data) {
          handleDetectedQrText(found.data);
        } else {
          // 嘗試掃描圖片左半部與右半部，支援單張發票同時拍到左右雙 QR
          const halfW = Math.floor(canvas.width / 2);
          const leftData = ctx.getImageData(0, 0, halfW, canvas.height);
          const rightData = ctx.getImageData(halfW, 0, canvas.width - halfW, canvas.height);
          const lQr = jsQR(leftData.data, leftData.width, leftData.height);
          const rQr = jsQR(rightData.data, rightData.width, rightData.height);
          if (lQr?.data || rQr?.data) {
            let nextL = qrLeft;
            let nextR = qrRight;
            for (const q of [lQr?.data, rQr?.data].filter(Boolean)) {
              const k = classifyTaiwanInvoiceQr(q);
              if (k === 'left') nextL = q;
              if (k === 'right') nextR = q;
            }
            applyQrStrings(nextL, nextR);
            setFeedback({ type: 'success', text: '已從照片自動切分並解析電子發票 QR Code！' });
          } else {
            setFeedback({
              type: 'warn',
              text: '照片中未偵測到清晰的電子發票 QR Code。若為傳統無 QR 發票，請切換至「傳統紙本發票 OCR」。'
            });
          }
        }
      } else {
        await runOcrOnCanvas(canvas);
      }
    };
    img.src = imgUrl;
  }

  async function handleSave() {
    if (!draft) return;
    if (!Number(draft.amount) || Number(draft.amount) <= 0) {
      setFeedback({ type: 'error', text: '請填入大於 0 的消費金額' });
      return;
    }
    setSaving(true);
    try {
      const res = await onSaveTransaction({
        ...draft,
        amount: Number(draft.amount),
        twdAmount: Number(draft.amount)
      });
      if (res?.ok) {
        setFeedback({
          type: 'success',
          text: res.reconciled
            ? `已自動配對合併至既有刷卡紀錄！${res.message || ''}`
            : res.skipped
              ? `提醒：${res.message || '此張發票已經記過帳，已略過重複寫入。'}`
              : `已成功儲存發票紀錄（${draft.invoiceNumber || draft.merchant}）！`
        });
        if (!res.skipped) {
          setDraft(null);
          setQrLeft('');
          setQrRight('');
          setQrResult(null);
          setPreviewImage('');
        }
      }
    } finally {
      setSaving(false);
    }
  }

  const modeSwitcher = (
    <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-900 p-1.5">
      <button
        type="button"
        onClick={() => setScanMode('qr')}
        className={`flex items-center justify-center gap-1 rounded-xl py-2.5 text-[11px] font-semibold transition ${
          scanMode === 'qr' ? 'bg-emerald-500 text-slate-950 shadow' : 'text-slate-300 hover:text-white'
        }`}
      >
        <QrCode className="h-3.5 w-3.5" />
        雙 QR 發票
      </button>
      <button
        type="button"
        onClick={() => setScanMode('traditional')}
        className={`flex items-center justify-center gap-1 rounded-xl py-2.5 text-[11px] font-semibold transition ${
          scanMode === 'traditional' ? 'bg-emerald-500 text-slate-950 shadow' : 'text-slate-300 hover:text-white'
        }`}
      >
        <FileText className="h-3.5 w-3.5" />
        傳統發票 OCR
      </button>
      <button
        type="button"
        onClick={() => setScanMode('lottery')}
        className={`flex items-center justify-center gap-1 rounded-xl py-2.5 text-[11px] font-semibold transition ${
          scanMode === 'lottery' ? 'bg-amber-400 text-slate-950 shadow' : 'text-slate-300 hover:text-white'
        }`}
      >
        <Trophy className="h-3.5 w-3.5" />
        對獎・載具
      </button>
    </div>
  );

  if (scanMode === 'lottery') {
    return (
      <div className="space-y-4">
        {modeSwitcher}
        <InvoiceLotteryTab
          transactions={transactions}
          lotteryData={lotteryData}
          onRefreshLottery={onRefreshLottery}
          refreshingLottery={refreshingLottery}
          preference={preference}
          onSavePreference={onSavePreference}
          onOpenCheckoutBarcode={onOpenCheckoutBarcode}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {modeSwitcher}

      {/* 相機視窗與拍攝控制 */}
      <div className="glass-panel overflow-hidden rounded-3xl p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">
              {scanMode === 'qr' ? '財政部電子發票左右 QR 即時掃描' : '傳統長條／二聯三聯紙本發票相機 OCR'}
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-400">
              {scanMode === 'qr'
                ? '毫秒級純離線解碼：支援左 QR 金額統編＋右 QR (**) 完整品項明細'
                : '自動影像去噪強化＋繁體中文 OCR，擷取字軌號碼、民國日期、統編與總計金額'}
            </p>
          </div>
        </div>

        {/* 即時相機預覽 */}
        <div className="relative mt-3 overflow-hidden rounded-2xl bg-slate-950">
          {cameraActive ? (
            <div className="relative aspect-[4/3] w-full">
              <video ref={videoRef} className="h-full w-full object-cover" muted playsInline />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div
                  className={`rounded-2xl border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)] ${
                    scanMode === 'qr' ? 'h-48 w-48' : 'h-56 w-4/5'
                  }`}
                />
              </div>
              <div className="absolute bottom-3 left-0 right-0 flex justify-center gap-2 px-3">
                {scanMode === 'traditional' && (
                  <button
                    type="button"
                    onClick={captureCameraFrameForOcr}
                    className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500 px-5 py-2 text-xs font-bold text-slate-950 shadow-lg"
                  >
                    <Camera className="h-4 w-4" /> 拍攝並辨識文字
                  </button>
                )}
                <button
                  type="button"
                  onClick={stopCamera}
                  className="inline-flex items-center gap-1 rounded-full bg-slate-900/90 px-4 py-2 text-xs font-medium text-white backdrop-blur"
                >
                  <StopCircle className="h-4 w-4 text-rose-400" /> 關閉鏡頭
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 px-4 py-7 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
                {scanMode === 'qr' ? <QrCode className="h-6 w-6" /> : <Camera className="h-6 w-6" />}
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={startCamera}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 active:scale-95"
                >
                  <Camera className="h-4 w-4" /> 開啟 iPhone 相機
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-100 transition hover:bg-slate-700 active:scale-95"
                >
                  <Upload className="h-4 w-4" /> 拍照／選發票圖片
                </button>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFileUpload}
                className="hidden"
              />
            </div>
          )}
          <canvas ref={canvasRef} className="hidden" />
        </div>

        {cameraError && (
          <div className="mt-3 flex items-start gap-2 rounded-xl bg-rose-500/10 p-3 text-xs text-rose-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{cameraError}</span>
          </div>
        )}

        {/* 快速實測按鈕（無實體發票時也能立即驗證解析能力） */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3">
          <span className="text-[11px] text-slate-400">手邊沒發票？直接載入台灣標準測試範本：</span>
          {scanMode === 'qr' ? (
            <button
              type="button"
              onClick={() => {
                applyQrStrings(SAMPLE_LEFT_QR, SAMPLE_RIGHT_QR);
                setFeedback({ type: 'success', text: '已載入財政部 v1.9 左右雙 QR 範例並完成解碼！' });
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-[11px] font-medium text-emerald-300 hover:bg-slate-700"
            >
              <Sparkles className="h-3.5 w-3.5" /> 載入雙 QR 發票範例
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setOcrRawText(SAMPLE_TRADITIONAL_OCR);
                const parsed = parseTraditionalInvoiceOcr(SAMPLE_TRADITIONAL_OCR);
                if (parsed.ok) {
                  setDraft({ ...parsed.transaction });
                  setFeedback({ type: 'success', text: `已載入傳統收銀機發票範例（信心度 ${parsed.confidence}%）！` });
                }
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-[11px] font-medium text-emerald-300 hover:bg-slate-700"
            >
              <Sparkles className="h-3.5 w-3.5" /> 載入傳統長條發票範例
            </button>
          )}
        </div>
      </div>

      {/* OCR 進度條 */}
      {ocrRunning && (
        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-2 font-medium text-emerald-300">
              <Loader2 className="h-4 w-4 animate-spin" />
              {ocrStatus || '正在辨識傳統發票文字...'}
            </span>
            <span className="font-semibold text-white tabular-nums">{ocrProgress}%</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-800">
            <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${ocrProgress}%` }} />
          </div>
        </div>
      )}

      {/* QR 手動貼上區（方便外部掃碼器或複製貼上） */}
      {scanMode === 'qr' && (
        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-200">QR 原始字串狀態</span>
            <div className="flex items-center gap-2 text-[11px]">
              <span className={qrLeft ? 'text-emerald-400' : 'text-slate-500'}>
                {qrLeft ? '✓ 左側 QR' : '○ 待掃左側'}
              </span>
              <span className={qrRight ? 'text-emerald-400' : 'text-slate-500'}>
                {qrRight ? '✓ 右側品項 QR' : '○ 右側選填'}
              </span>
            </div>
          </div>
          <input
            type="text"
            value={qrLeft}
            onChange={(e) => applyQrStrings(e.target.value, qrRight)}
            placeholder="掃描或貼上左側 QR（77 碼以上，如 AB11223344...）"
            className="mt-2 w-full rounded-xl border border-slate-700/80 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-200 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
          <input
            type="text"
            value={qrRight}
            onChange={(e) => applyQrStrings(qrLeft, e.target.value)}
            placeholder="選填：掃描或貼上右側 QR（以 ** 開頭之延續品項）"
            className="mt-2 w-full rounded-xl border border-slate-700/80 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-200 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>
      )}

      {/* 傳統發票 OCR 文字修正區 */}
      {scanMode === 'traditional' && (ocrRawText || previewImage) && (
        <div className="glass-panel rounded-2xl p-4 space-y-2.5">
          {previewImage && (
            <img src={previewImage} alt="發票強化預覽" className="max-h-40 w-full rounded-xl object-contain bg-slate-950" />
          )}
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-200">OCR 辨識文字（可微調重新解析）</span>
            <button
              type="button"
              onClick={() => {
                const parsed = parseTraditionalInvoiceOcr(ocrRawText);
                if (parsed.ok) setDraft({ ...parsed.transaction });
              }}
              className="inline-flex items-center gap-1 text-[11px] text-emerald-400 hover:text-emerald-300"
            >
              <RefreshCw className="h-3 w-3" /> 重新解析
            </button>
          </div>
          <textarea
            rows={4}
            value={ocrRawText}
            onChange={(e) => setOcrRawText(e.target.value)}
            className="w-full rounded-xl border border-slate-700/80 bg-slate-950 p-2.5 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
          />
        </div>
      )}

      {/* 狀態提示 */}
      {feedback && (
        <div
          className={`flex items-start gap-2 rounded-2xl p-3.5 text-xs ${
            feedback.type === 'success'
              ? 'bg-emerald-500/15 text-emerald-200 border border-emerald-500/30'
              : feedback.type === 'error'
                ? 'bg-rose-500/15 text-rose-200 border border-rose-500/30'
                : 'bg-sky-500/15 text-sky-200 border border-sky-500/30'
          }`}
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* 解析結果確認與入帳表單 */}
      {draft && (
        <div className="glass-panel rounded-3xl border border-emerald-500/30 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-emerald-300">
              發票解析結果（入帳時自動比對刷卡防重複）
            </h4>
            {qrResult?.invoice?.sellerTaxIdValid && (
              <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] text-emerald-300">
                統編驗證通過
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[11px] text-slate-400">發票號碼</label>
              <input
                type="text"
                value={draft.invoiceNumber || ''}
                onChange={(e) => setDraft({ ...draft, invoiceNumber: e.target.value.toUpperCase() })}
                placeholder="AB-12345678"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-white"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400">含稅總計 (TWD)</label>
              <input
                type="number"
                value={draft.amount || ''}
                onChange={(e) => setDraft({ ...draft, amount: Number(e.target.value) })}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-white tabular-nums"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400">消費日期</label>
              <input
                type="date"
                value={String(draft.transactionDate || '').slice(0, 10)}
                onChange={(e) => setDraft({ ...draft, transactionDate: `${e.target.value}T12:00:00+08:00` })}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400">賣方統編</label>
              <input
                type="text"
                value={draft.sellerTaxId || ''}
                onChange={(e) => setDraft({ ...draft, sellerTaxId: e.target.value })}
                placeholder="8 碼統編"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[11px] text-slate-400">商家／發票摘要</label>
              <input
                type="text"
                value={draft.merchant || ''}
                onChange={(e) => setDraft({ ...draft, merchant: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400">消費分類</label>
              <select
                value={draft.category || '其他消費'}
                onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                {['餐飲美食', '超商量販', '交通出行', '網購電商', '娛樂訂閱', '生活繳費', '醫療保健', '旅遊住宿', '其他消費'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          {/* 顯示 QR 解析出來的明細品項 */}
          {Array.isArray(draft.invoiceItems) && draft.invoiceItems.length > 0 && (
            <div className="rounded-xl bg-slate-950/90 p-3">
              <p className="mb-1.5 text-[11px] font-semibold text-slate-300">
                發票品項明細（{draft.invoiceItems.length} 項）
              </p>
              <div className="space-y-1">
                {draft.invoiceItems.map((item, idx) => (
                  <div key={`${item.name}-${idx}`} className="flex justify-between text-xs text-slate-300">
                    <span className="truncate pr-2">{item.name} × {item.quantity}</span>
                    <span className="shrink-0 tabular-nums text-slate-400">NT${item.unitPrice}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 py-3 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            儲存至雲端帳本（自動與刷卡配對去重）
          </button>
        </div>
      )}
    </div>
  );
}
