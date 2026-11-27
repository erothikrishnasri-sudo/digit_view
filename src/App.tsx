import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Menu, PenTool } from 'lucide-react';
import { AboutView } from './components/AboutView';
import { DashboardView } from './components/DashboardView';
import { DrawRecognizeView } from './components/DrawRecognizeView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HistoryView } from './components/HistoryView';
import { ImageRecognitionView } from './components/ImageRecognitionView';
import { PassbookScannerView } from './components/PassbookScannerView';
import { Sidebar } from './components/Sidebar';
import type {
  AppSection,
  EvaluationState,
  RecognitionHistoryItem,
} from './types/recognition';
import { type BackendHealthStatus, checkBackendHealth } from './utils/apiClient';

const SECTION_TITLES: Record<AppSection, string> = {
  dashboard: 'Dashboard',
  draw: 'Draw & Recognize',
  image: 'Image Recognition',
  passbook: 'Bank Passbook Scanner',
  history: 'Recognition History',
  about: 'About the Project',
};

export default function App() {
  const [activeSection, setActiveSection] = useState<AppSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const [totalImagesProcessed, setTotalImagesProcessed] = useState<number>(0);
  const [totalDigitsRecognized, setTotalDigitsRecognized] = useState<number>(0);
  const [history, setHistory] = useState<RecognitionHistoryItem[]>([]);
  const [evaluation, setEvaluation] = useState<EvaluationState>({
    evaluatedCount: 0,
    accurateUnits: 0,
    totalUnits: 0,
    lastBenchmarkAt: null,
  });

  // Non-blocking background backend health check so UI always renders immediately
  const [backendStatus, setBackendStatus] = useState<BackendHealthStatus | null>(null);

  useEffect(() => {
    let mounted = true;
    checkBackendHealth().then((status) => {
      if (mounted) {
        setBackendStatus(status);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const recordRecognition = useCallback(
    (
      mode: RecognitionHistoryItem['mode'],
      summary: string,
      digitsCount: number,
      confidence: number
    ) => {
      setTotalImagesProcessed((c) => c + 1);
      setTotalDigitsRecognized((c) => c + Math.max(0, digitsCount));
      setHistory((prev) => [
        {
          id: `rec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp: new Date().toISOString(),
          mode,
          summary,
          digitsExtractedCount: digitsCount,
          confidence,
          verifiedStatus: 'unverified',
          detailsPreview: summary,
        },
        ...prev,
      ]);
    },
    []
  );

  const recordEvaluation = useCallback(
    (accurateUnits: number, totalUnits: number) => {
      if (totalUnits <= 0) return;
      setEvaluation((prev) => ({
        evaluatedCount: prev.evaluatedCount + 1,
        accurateUnits: prev.accurateUnits + accurateUnits,
        totalUnits: prev.totalUnits + totalUnits,
        lastBenchmarkAt: new Date().toISOString(),
      }));
    },
    []
  );

  const handleCanvasVerify = useCallback(
    (isAccurate: boolean) => {
      recordEvaluation(isAccurate ? 1 : 0, 1);
    },
    [recordEvaluation]
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <Sidebar
        activeSection={activeSection}
        onNavigate={setActiveSection}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        historyCount={history.length}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Contextual Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 whitespace-nowrap">
                Handwritten Digit Recognition
              </span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">
                /
              </span>
              <span className="font-display font-semibold text-slate-900 truncate">
                {SECTION_TITLES[activeSection] || 'Dashboard'}
              </span>
            </div>
          </div>

          <div className="shrink-0">
            {activeSection !== 'draw' ? (
              <button
                type="button"
                onClick={() => setActiveSection('draw')}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-indigo-600"
              >
                <PenTool className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Draw & Recognize</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveSection('passbook')}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-indigo-600"
              >
                <span>Scan Passbook</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1320px] w-full mx-auto space-y-6">
          {backendStatus && (!backendStatus.reachable || !backendStatus.apiConfigured) && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-900"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
                <span>
                  {backendStatus.message ||
                    'Recognition backend is temporarily unavailable. Dashboard and local tools remain active.'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  checkBackendHealth().then(setBackendStatus);
                }}
                className="px-3 py-1 rounded-md bg-white border border-amber-300 text-xs font-medium text-amber-900 hover:bg-amber-100 transition-colors whitespace-nowrap"
              >
                Retry Connection
              </button>
            </div>
          )}

          <ErrorBoundary
            key={activeSection}
            fallbackTitle={`Error loading ${SECTION_TITLES[activeSection] || 'section'}`}
            resetLabel="Return to Dashboard"
            onReset={() => setActiveSection('dashboard')}
          >
            {activeSection === 'dashboard' && (
              <DashboardView
                totalImagesProcessed={totalImagesProcessed}
                totalDigitsRecognized={totalDigitsRecognized}
                evaluation={evaluation}
                history={history}
                onNavigate={setActiveSection}
                onRecordEvaluation={recordEvaluation}
              />
            )}

            {activeSection === 'draw' && (
              <DrawRecognizeView
                onSuccess={(summary, count, confidence) =>
                  recordRecognition('canvas', summary, count, confidence)
                }
                onVerifyAccuracy={handleCanvasVerify}
              />
            )}

            {activeSection === 'image' && (
              <ImageRecognitionView
                onSuccess={(mode, summary, count, confidence) =>
                  recordRecognition(mode, summary, count, confidence)
                }
              />
            )}

            {activeSection === 'passbook' && (
              <PassbookScannerView
                onSuccess={(summary, count, confidence) =>
                  recordRecognition('passbook', summary, count, confidence)
                }
                onRecordEvaluation={recordEvaluation}
              />
            )}

            {activeSection === 'history' && (
              <HistoryView
                history={history}
                onClearHistory={() => setHistory([])}
                onNavigate={setActiveSection}
              />
            )}

            {activeSection === 'about' && <AboutView />}
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
