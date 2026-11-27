import { BookOpen, Cpu, Lock, ScanLine } from 'lucide-react';

export function AboutView() {
  return (
    <div className="space-y-6 max-w-4xl">
      <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-4">
        <p className="text-xs font-medium text-indigo-600">System Architecture</p>
        <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
          Handwritten Digit Recognition System
        </h2>
        <p className="text-sm leading-relaxed text-slate-600">
          This application combines client-side computer vision preprocessing with a
          server-side multimodal vision inference backend to recognize single digits (0–9),
          multi-digit sequences, scanned document numbers, and structured bank passbook
          ledgers.
        </p>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
          <div className="flex items-center gap-2.5 text-slate-900">
            <Cpu className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            <h3 className="font-display text-sm font-semibold">
              01. Preprocessing & Segmentation Pipeline
            </h3>
          </div>
          <p className="text-xs leading-relaxed text-slate-600">
            Drawn strokes and uploaded images pass through luminance grayscale conversion,
            dynamic Otsu histogram thresholding, 3×3 median noise removal, rotation and
            cropping, and connected-component bounding-box segmentation into centered 28×28
            MNIST-format normalized patches.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
          <div className="flex items-center gap-2.5 text-slate-900">
            <ScanLine className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            <h3 className="font-display text-sm font-semibold">
              02. Multi-Digit & Document Number Extraction
            </h3>
          </div>
          <p className="text-xs leading-relaxed text-slate-600">
            Structured server endpoints (<code className="font-mono">/api/recognize/digits</code>{' '}
            and <code className="font-mono">/api/recognize/document</code>) extract single
            digits with 0–9 probability distributions as well as multi-location numerical
            fields from forms, receipts, and ledgers in top-to-bottom reading order.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
          <div className="flex items-center gap-2.5 text-slate-900">
            <BookOpen className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            <h3 className="font-display text-sm font-semibold">
              03. Layout-Aware Bank Passbook Scanning
            </h3>
          </div>
          <p className="text-xs leading-relaxed text-slate-600">
            The passbook scanner (<code className="font-mono">/api/recognize/passbook</code>)
            identifies table columns and row boundaries so dates, descriptions, debits,
            credits, balances, and reference numbers are classified by visual position—never
            blindly treating every number as an account number. Users can edit any cell
            inline and export directly to CSV or Excel (.xlsx).
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
          <div className="flex items-center gap-2.5 text-slate-900">
            <Lock className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            <h3 className="font-display text-sm font-semibold">
              04. Financial Document Privacy & Setup
            </h3>
          </div>
          <p className="text-xs leading-relaxed text-slate-600">
            Uploaded passbook pages and images are validated for MIME type and size,
            processed strictly in server RAM during the request lifecycle, and immediately
            discarded without disk writes or persistent image storage. All AI calls use the
            server-side <code className="font-mono">GEMINI_API_KEY</code> environment secret.
          </p>
        </div>
      </section>
    </div>
  );
}
