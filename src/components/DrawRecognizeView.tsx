import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Eraser,
  Loader2,
  RotateCcw,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import type {
  DigitRecognitionResult,
  SegmentedDigitPatch,
} from '../types/recognition';
import { recognizeDigits } from '../utils/apiClient';
import {
  isCanvasBlank,
  segmentDigitsFromCanvas,
} from '../utils/imagePreprocessing';

interface DrawRecognizeViewProps {
  onSuccess: (summary: string, digitsCount: number, confidence: number) => void;
  onVerifyAccuracy: (isAccurate: boolean) => void;
}

const CANVAS_W = 680;
const CANVAS_H = 340;

export function DrawRecognizeView({
  onSuccess,
  onVerifyAccuracy,
}: DrawRecognizeViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const undoStackRef = useRef<ImageData[]>([]);
  const isDrawingRef = useRef(false);
  const autoTimerRef = useRef<number | null>(null);

  const [strokeWidth, setStrokeWidth] = useState<number>(12);
  const [autoRecognize, setAutoRecognize] = useState<boolean>(false);
  const [canUndo, setCanUndo] = useState<boolean>(false);
  const [patches, setPatches] = useState<SegmentedDigitPatch[]>([]);
  const [result, setResult] = useState<DigitRecognitionResult | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [feedbackGiven, setFeedbackGiven] = useState<'accurate' | 'incorrect' | null>(null);

  // Initialize crisp white canvas background
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  }, []);

  useEffect(() => {
    return () => {
      if (autoTimerRef.current) {
        window.clearTimeout(autoTimerRef.current);
      }
    };
  }, []);

  const refreshSegments = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (isCanvasBlank(canvas)) {
      setPatches([]);
      return;
    }
    const segs = segmentDigitsFromCanvas(canvas, 12);
    setPatches(segs);
  }, []);

  const runRecognition = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (isCanvasBlank(canvas)) {
      setError('The drawing canvas is empty. Please draw at least one digit before recognizing.');
      return;
    }

    setError(null);
    setLoading(true);
    setFeedbackGiven(null);

    try {
      const segs = segmentDigitsFromCanvas(canvas, 12);
      setPatches(segs);
      const dataUrl = canvas.toDataURL('image/png');
      const base64 = dataUrl.split(',')[1] || '';

      const res = await recognizeDigits({
        imageBase64: base64,
        mimeType: 'image/png',
        segmentedCount: segs.length,
        mode: 'canvas',
      });

      if (!res.hasDigits || !res.predictedNumber) {
        setResult(null);
        setError('No recognizable handwritten digits were detected. Try writing darker or larger digits.');
        return;
      }

      setResult(res);
      const tokenCount = res.predictedNumber.replace(/\s+/g, '').length || 1;
      onSuccess(res.predictedNumber, tokenCount, res.confidence);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to recognize handwritten input.'
      );
    } finally {
      setLoading(false);
    }
  }, [onSuccess]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const w = rect.width || CANVAS_W;
    const h = rect.height || CANVAS_H;
    return {
      x: ((e.clientX - rect.left) / w) * CANVAS_W,
      y: ((e.clientY - rect.top) / h) * CANVAS_H,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    if (autoTimerRef.current) {
      window.clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }

    // Save snapshot for Undo
    const snapshot = ctx.getImageData(0, 0, CANVAS_W, CANVAS_H);
    undoStackRef.current.push(snapshot);
    if (undoStackRef.current.length > 30) {
      undoStackRef.current.shift();
    }
    setCanUndo(true);
    setError(null);

    canvas.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;

    const pt = getCanvasPoint(e);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = strokeWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineTo(pt.x + 0.01, pt.y + 0.01);
    ctx.stroke();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const pt = getCanvasPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }

    refreshSegments();

    if (autoRecognize) {
      if (autoTimerRef.current) window.clearTimeout(autoTimerRef.current);
      autoTimerRef.current = window.setTimeout(() => {
        runRecognition();
      }, 700);
    }
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const last = undoStackRef.current.pop();
    if (last) {
      ctx.putImageData(last, 0, 0);
    }
    setCanUndo(undoStackRef.current.length > 0);
    refreshSegments();
    if (isCanvasBlank(canvas)) {
      setResult(null);
      setFeedbackGiven(null);
    }
  };

  const handleClear = () => {
    if (autoTimerRef.current) {
      window.clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    undoStackRef.current = [];
    setCanUndo(false);
    setPatches([]);
    setResult(null);
    setError(null);
    setFeedbackGiven(null);
  };

  const handleFeedback = (accurate: boolean) => {
    if (feedbackGiven !== null) return;
    setFeedbackGiven(accurate ? 'accurate' : 'incorrect');
    onVerifyAccuracy(accurate);
  };

  const sortedProbs = Array.isArray(result?.digitProbabilities)
    ? [...result.digitProbabilities].sort((a, b) => Number(a.digit) - Number(b.digit))
    : [];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Drawing Canvas Column */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Handwriting Canvas
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Write a single digit (0–9) or a multi-digit number using mouse, trackpad, or touch.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500">Stroke:</span>
              <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
                {[
                  { label: 'Fine', value: 7 },
                  { label: 'Medium', value: 12 },
                  { label: 'Bold', value: 18 },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setStrokeWidth(opt.value)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      strokeWidth === opt.value
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="relative rounded-xl border border-slate-300 bg-white overflow-hidden">
            <canvas
              ref={canvasRef}
              width={CANVAS_W}
              height={CANVAS_H}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{ touchAction: 'none' }}
              className="w-full h-auto block cursor-crosshair bg-white"
              aria-label="Handwritten digit drawing canvas"
            />
          </div>

          {/* Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={runRecognition}
                disabled={loading}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-indigo-600"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Recognizing...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    <span>Recognize</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleUndo}
                disabled={!canUndo || loading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Undo</span>
              </button>

              <button
                type="button"
                onClick={handleClear}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
              >
                <Eraser className="h-4 w-4" aria-hidden="true" />
                <span>Clear Canvas</span>
              </button>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoRecognize}
                onChange={(e) => setAutoRecognize(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
              />
              <span>Auto-recognize on stroke end</span>
            </label>
          </div>

          {error && (
            <div
              role="alert"
              className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-xs sm:text-sm text-red-800"
            >
              {error}
            </div>
          )}

          {/* Client-side 28x28 MNIST Segmentation Strip */}
          <div className="pt-3 border-t border-slate-100">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-700">
                Preprocessed 28×28 Normalized Digit Segments
              </p>
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {patches.length} detected
              </span>
            </div>
            {patches.length === 0 ? (
              <p className="mt-2 text-xs text-slate-400">
                Draw digits above to preview grayscale Otsu thresholding and connected-component centering.
              </p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2.5">
                {patches.map((patch) => (
                  <div
                    key={patch.index}
                    className="flex flex-col items-center gap-1 p-1.5 rounded-lg border border-slate-200 bg-slate-50"
                  >
                    <img
                      src={patch.dataUrl}
                      alt={`Normalized 28x28 digit segment ${patch.index + 1}`}
                      className="w-11 h-11 rounded border border-slate-300 [image-rendering:pixelated]"
                    />
                    <span className="font-mono text-[11px] tabular-nums text-slate-500">
                      #{patch.index + 1}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Recognition Result Card */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Recognition Output
            </h2>
            {result && (
              <span className="font-mono text-xs tabular-nums text-indigo-700 font-medium">
                Confidence: {result.confidence}%
              </span>
            )}
          </div>

          {!result && !loading && (
            <div className="py-12 text-center border border-dashed border-slate-200 rounded-xl px-4">
              <p className="text-sm font-medium text-slate-700">
                Ready for handwriting input
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Draw one or more digits on the canvas and click Recognize to view the predicted
                output and class probabilities.
              </p>
            </div>
          )}

          {loading && (
            <div className="py-14 flex flex-col items-center justify-center gap-3 border border-slate-100 rounded-xl bg-slate-50/50">
              <Loader2 className="h-7 w-7 text-indigo-600 animate-spin" />
              <p className="text-xs font-medium text-slate-600">
                Running digit classification and probability analysis...
              </p>
            </div>
          )}

          {result && !loading && (
            <div className="space-y-6">
              <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    {result.isMultiDigit ? 'Predicted Number Sequence' : 'Predicted Digit'}
                  </p>
                  <p className="mt-1 font-mono text-4xl sm:text-5xl font-bold tracking-tight tabular-nums text-slate-900">
                    {result.predictedNumber}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">Confidence Score</p>
                  <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-indigo-600">
                    {result.confidence}%
                  </p>
                </div>
              </div>

              {result.segments && result.segments.length > 1 && (
                <div>
                  <p className="text-xs font-medium text-slate-700 mb-2">
                    Per-Digit Sequence Breakdown
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {result.segments.map((seg, i) => (
                      <div
                        key={`${seg.position}-${i}`}
                        className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-center min-w-[54px]"
                      >
                        <p className="font-mono text-lg font-bold text-slate-900">
                          {seg.digit}
                        </p>
                        <p className="font-mono text-[11px] tabular-nums text-slate-500">
                          {seg.confidence}%
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {sortedProbs.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-slate-700 mb-3">
                    Digit Class Probabilities (0–9)
                  </p>
                  <div className="space-y-2">
                    {sortedProbs.map((item) => {
                      const pct = Math.max(0, Math.min(100, Math.round(item.probability)));
                      const isTop =
                        item.digit === result.predictedNumber[0] ||
                        pct === Math.max(...sortedProbs.map((p) => Math.round(p.probability)));
                      return (
                        <div key={item.digit} className="flex items-center gap-3">
                          <span className="w-4 font-mono text-xs font-semibold tabular-nums text-slate-700">
                            {item.digit}
                          </span>
                          <div className="flex-1 h-2.5 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-200 ${
                                isTop ? 'bg-indigo-600' : 'bg-slate-300'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="w-10 text-right font-mono text-xs tabular-nums text-slate-600">
                            {pct}%
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {result.notes && (
                <p className="text-xs leading-relaxed text-slate-600 border-t border-slate-100 pt-3">
                  {result.notes}
                </p>
              )}

              {/* Real Accuracy Verification */}
              <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-slate-500">
                  {feedbackGiven
                    ? feedbackGiven === 'accurate'
                      ? 'Logged as accurate in session metrics'
                      : 'Logged as incorrect in session metrics'
                    : 'Verify prediction accuracy:'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={feedbackGiven !== null}
                    onClick={() => handleFeedback(true)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                      feedbackGiven === 'accurate'
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-50'
                    }`}
                  >
                    {feedbackGiven === 'accurate' ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <ThumbsUp className="h-3.5 w-3.5" />
                    )}
                    <span>Accurate</span>
                  </button>
                  <button
                    type="button"
                    disabled={feedbackGiven !== null}
                    onClick={() => handleFeedback(false)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                      feedbackGiven === 'incorrect'
                        ? 'bg-red-50 border-red-300 text-red-800'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-50'
                    }`}
                  >
                    <ThumbsDown className="h-3.5 w-3.5" />
                    <span>Incorrect</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
