import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileImage,
  Loader2,
  PenTool,
  ScanLine,
} from 'lucide-react';
import type {
  AppSection,
  EvaluationState,
  RecognitionHistoryItem,
} from '../types/recognition';
import { fetchUrlAsDataUrl, recognizeDocument } from '../utils/apiClient';
import { processImageWithPipeline } from '../utils/imagePreprocessing';

const HERO_ILLUSTRATION_PATH =
  '/src/assets/images/dashboard_handwriting_ai_1795791426530.jpg';
const SAMPLE_DIGITS_PATH =
  '/src/assets/images/sample_handwritten_digits_1795791426683.jpg';

interface DashboardViewProps {
  totalImagesProcessed: number;
  totalDigitsRecognized: number;
  evaluation: EvaluationState;
  history: RecognitionHistoryItem[];
  onNavigate: (section: AppSection) => void;
  onRecordEvaluation: (accurateUnits: number, totalUnits: number) => void;
}

export function DashboardView({
  totalImagesProcessed,
  totalDigitsRecognized,
  evaluation,
  history,
  onNavigate,
  onRecordEvaluation,
}: DashboardViewProps) {
  const [imgError, setImgError] = useState(false);
  const [runningBenchmark, setRunningBenchmark] = useState(false);
  const [benchmarkNote, setBenchmarkNote] = useState<string | null>(null);
  const [benchmarkError, setBenchmarkError] = useState<string | null>(null);

  const accuracyDisplay =
    evaluation.totalUnits > 0
      ? `${((evaluation.accurateUnits / evaluation.totalUnits) * 100).toFixed(1)}%`
      : 'Not evaluated';

  const latestActivity = history[0];

  async function handleRunLiveEvaluation() {
    setRunningBenchmark(true);
    setBenchmarkError(null);
    setBenchmarkNote(null);

    try {
      const dataUrl = await fetchUrlAsDataUrl(SAMPLE_DIGITS_PATH);
      const processed = await processImageWithPipeline(dataUrl, {
        rotation: 0,
        enhanceContrast: true,
        grayscale: true,
      });

      const res = await recognizeDocument({
        imageBase64: processed.base64,
        mimeType: processed.mimeType,
        scanMode: 'image',
      });

      const groundTruth = ['4829', '705', '193', '84'];
      const extractedClean = res.extractedNumbers.map((item) =>
        item.value.replace(/[^0-9]/g, '')
      );

      let matchedCount = 0;
      for (const expected of groundTruth) {
        if (extractedClean.includes(expected)) {
          matchedCount++;
        }
      }

      onRecordEvaluation(matchedCount, groundTruth.length);
      setBenchmarkNote(
        `Evaluated against 4 ground-truth multi-digit samples: ${matchedCount}/${groundTruth.length} exact matches.`
      );
    } catch (err) {
      setBenchmarkError(
        err instanceof Error ? err.message : 'Live benchmark evaluation failed.'
      );
    } finally {
      setRunningBenchmark(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Welcome Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div>
            <p className="text-xs font-medium text-indigo-600">
              Numerical Recognition Workspace
            </p>
            <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
              Extract handwritten numbers from canvases, documents, and bank passbooks
            </h1>
            <p className="mt-3 text-sm sm:text-base leading-relaxed text-slate-600 max-w-2xl">
              Combine local grayscale binarization and digit segmentation with layout-aware
              AI vision to classify handwritten figures, inspect probability scores, and
              export structured financial tables.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('draw')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-indigo-600"
            >
              <PenTool className="h-4 w-4" aria-hidden="true" />
              <span>Draw Digit</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('image')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-slate-200 text-slate-800 text-sm font-medium hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-indigo-600"
            >
              <FileImage className="h-4 w-4 text-slate-500" aria-hidden="true" />
              <span>Upload Image</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('passbook')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-slate-200 text-slate-800 text-sm font-medium hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-indigo-600"
            >
              <BookOpen className="h-4 w-4 text-slate-500" aria-hidden="true" />
              <span>Scan Passbook</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 bg-slate-100 border-t lg:border-t-0 lg:border-l border-slate-200 min-h-[240px] flex items-stretch">
          {!imgError ? (
            <img
              src={HERO_ILLUSTRATION_PATH}
              alt="Technical illustration of handwritten digits 0 to 9 inside optical bounding boxes"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-slate-50 to-indigo-50">
              <ScanLine className="h-10 w-10 text-indigo-600" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-slate-800">
                AI Handwriting Recognition Engine
              </p>
              <p className="mt-1 text-xs text-slate-500">
                28x28 segmentation and multi-column ledger OCR
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Dashboard Metric Cards */}
      <section aria-label="Recognition Metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Images Processed</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {totalImagesProcessed}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Canvases, images, and passbook pages
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Digits Recognized</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {totalDigitsRecognized}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Individual digits and numeric tokens extracted
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">Recognition Accuracy</p>
            <button
              type="button"
              onClick={handleRunLiveEvaluation}
              disabled={runningBenchmark}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700 disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-indigo-600"
            >
              {runningBenchmark ? (
                <span className="inline-flex items-center gap-1">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Testing
                </span>
              ) : (
                'Run Evaluation'
              )}
            </button>
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {accuracyDisplay}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {evaluation.totalUnits > 0
              ? `Measured across ${evaluation.totalUnits} verified units`
              : 'Verify outputs or run evaluation to measure'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Recent Recognition Activity</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {history.length}
          </p>
          <p className="mt-2 text-xs text-slate-500 truncate">
            {latestActivity
              ? `Latest: ${latestActivity.summary} · ${latestActivity.confidence}%`
              : 'No session runs recorded yet'}
          </p>
        </div>
      </section>

      {benchmarkNote && (
        <div className="flex items-center gap-2.5 px-4 py-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
          <span>{benchmarkNote}</span>
        </div>
      )}

      {benchmarkError && (
        <div className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
          {benchmarkError}
        </div>
      )}

      {/* Recent Recognition Results */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Recent Recognition Results
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Latest extractions from drawing canvas, uploaded images, and passbook scans
            </p>
          </div>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-indigo-600"
            >
              <span>View All</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-800">
              No recognition results in this session yet
            </p>
            <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
              Draw digits on the live canvas, upload a handwritten sheet, or scan a bank
              passbook page to inspect extracted numbers here.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('draw')}
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 transition-colors whitespace-nowrap"
              >
                Open Drawing Canvas
              </button>
              <button
                type="button"
                onClick={() => onNavigate('passbook')}
                className="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                Open Passbook Scanner
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-6">Time</th>
                  <th className="py-3 px-4">Module</th>
                  <th className="py-3 px-4">Extracted Output</th>
                  <th className="py-3 px-4 text-right">Tokens</th>
                  <th className="py-3 px-6 text-right">Confidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {history.slice(0, 6).map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-6 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(item.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-slate-700 capitalize whitespace-nowrap">
                      {item.mode === 'canvas'
                        ? 'Draw & Recognize'
                        : item.mode === 'passbook'
                        ? 'Bank Passbook'
                        : item.mode === 'document'
                        ? 'Document OCR'
                        : 'Image Upload'}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-900 max-w-xs truncate">
                      {item.summary}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-right text-slate-700">
                      {item.digitsExtractedCount}
                    </td>
                    <td className="py-3 px-6 font-mono text-xs tabular-nums text-right text-slate-900">
                      {item.confidence}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
