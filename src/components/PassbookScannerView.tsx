import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Download,
  FileSpreadsheet,
  Loader2,
  Plus,
  RotateCcw,
  RotateCw,
  ScanLine,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  PassbookRecognitionResult,
  PassbookRow,
} from '../types/recognition';
import {
  fetchUrlAsDataUrl,
  readFileAsDataUrl,
  recognizePassbook,
  validateImageFile,
} from '../utils/apiClient';
import {
  exportPassbookToCsv,
  exportPassbookToExcel,
} from '../utils/exportUtils';
import { processImageWithPipeline } from '../utils/imagePreprocessing';

const SAMPLE_PASSBOOK_PATH =
  '/src/assets/images/sample_bank_passbook_1795791426847.jpg';

interface PassbookScannerViewProps {
  onSuccess: (summary: string, digitsCount: number, confidence: number) => void;
  onRecordEvaluation: (accurateUnits: number, totalUnits: number) => void;
}

export function PassbookScannerView({
  onSuccess,
  onRecordEvaluation,
}: PassbookScannerViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [sourceDataUrl, setSourceDataUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rotation, setRotation] = useState<number>(0);
  const [enhanceScan, setEnhanceScan] = useState<boolean>(false);

  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [exportingExcel, setExportingExcel] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [scanResult, setScanResult] = useState<PassbookRecognitionResult | null>(null);
  const [rows, setRows] = useState<PassbookRow[]>([]);
  const [accuracyLogged, setAccuracyLogged] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    if (!sourceDataUrl) {
      setPreviewUrl(null);
      return;
    }

    processImageWithPipeline(sourceDataUrl, {
      rotation,
      grayscale: enhanceScan,
      enhanceContrast: enhanceScan,
    })
      .then((res) => {
        if (active) setPreviewUrl(res.dataUrl);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Preview processing failed.');
        }
      });

    return () => {
      active = false;
    };
  }, [sourceDataUrl, rotation, enhanceScan]);

  async function handleFileSelected(file: File) {
    const validationErr = validateImageFile(file);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    try {
      setError(null);
      const dataUrl = await readFileAsDataUrl(file);
      setSourceDataUrl(dataUrl);
      setFileName(file.name);
      setRotation(0);
      setScanResult(null);
      setRows([]);
      setAccuracyLogged(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read passbook image.');
    }
  }

  async function handleLoadSamplePassbook() {
    try {
      setError(null);
      const dataUrl = await fetchUrlAsDataUrl(SAMPLE_PASSBOOK_PATH);
      setSourceDataUrl(dataUrl);
      setFileName('sample_bank_passbook.jpg');
      setRotation(0);
      setScanResult(null);
      setRows([]);
      setAccuracyLogged(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sample passbook.');
    }
  }

  async function handleScanPassbook() {
    if (!sourceDataUrl) {
      setError('Please upload a bank passbook image first.');
      return;
    }

    setLoading(true);
    setError(null);
    setAccuracyLogged(false);

    try {
      const processed = await processImageWithPipeline(sourceDataUrl, {
        rotation,
        grayscale: enhanceScan,
        enhanceContrast: enhanceScan,
      });

      const res = await recognizePassbook({
        imageBase64: processed.base64,
        mimeType: processed.mimeType,
      });

      const safeRows = Array.isArray(res?.rows)
        ? res.rows.map((r, idx) => ({
            id: r.id || `row-${Date.now()}-${idx}`,
            rowNumber: typeof r.rowNumber === 'number' ? r.rowNumber : idx + 1,
            date: String(r.date ?? ''),
            description: String(r.description ?? ''),
            debit: String(r.debit ?? ''),
            credit: String(r.credit ?? ''),
            balance: String(r.balance ?? ''),
            otherNumbers: String(r.otherNumbers ?? ''),
            confidence: typeof r.confidence === 'number' ? r.confidence : 0,
            containsHandwriting: Boolean(r.containsHandwriting),
          }))
        : [];

      setScanResult(res);
      setRows(safeRows);

      if (!res?.isPassbookDetected || safeRows.length === 0) {
        setError(
          res?.notes ||
            'Could not detect structured transaction rows in this image. Ensure the table is clearly framed and upright.'
        );
        return;
      }

      const numericFieldCount = safeRows.reduce((acc, r) => {
        let count = 0;
        if (r.debit) count++;
        if (r.credit) count++;
        if (r.balance) count++;
        if (r.otherNumbers) count++;
        return acc + count;
      }, 0);

      onSuccess(
        `${safeRows.length} passbook rows (${numericFieldCount} numeric fields)`,
        numericFieldCount,
        typeof res.overallConfidence === 'number' ? res.overallConfidence : 0
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to scan bank passbook image.'
      );
    } finally {
      setLoading(false);
    }
  }

  function updateCell(
    rowId: string,
    field: keyof Omit<PassbookRow, 'id' | 'rowNumber' | 'confidence' | 'containsHandwriting' | 'wasEdited'>,
    value: string
  ) {
    setRows((prev) =>
      prev.map((row) =>
        row.id === rowId ? { ...row, [field]: value, wasEdited: true } : row
      )
    );
  }

  function addBlankRow() {
    setRows((prev) => [
      ...prev,
      {
        id: `manual-${Date.now()}`,
        rowNumber: prev.length + 1,
        date: '',
        description: '',
        debit: '',
        credit: '',
        balance: '',
        otherNumbers: '',
        confidence: 100,
        containsHandwriting: false,
        wasEdited: true,
      },
    ]);
  }

  function removeRow(rowId: string) {
    setRows((prev) =>
      prev
        .filter((r) => r.id !== rowId)
        .map((r, idx) => ({ ...r, rowNumber: idx + 1 }))
    );
  }

  function handleConfirmTableVerification() {
    if (rows.length === 0 || accuracyLogged) return;
    const uneditedRows = rows.filter((r) => !r.wasEdited).length;
    onRecordEvaluation(uneditedRows, rows.length);
    setAccuracyLogged(true);
  }

  async function handleExportExcel() {
    if (rows.length === 0) return;
    setExportingExcel(true);
    try {
      await exportPassbookToExcel(rows, scanResult?.metadata);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Excel export failed.');
    } finally {
      setExportingExcel(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Upload & Privacy Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Bank Passbook Scanner
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Detect transaction rows, dates, handwritten debits, credits, balances, and reference numbers.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
            <ShieldCheck className="h-4 w-4 text-indigo-600 shrink-0" aria-hidden="true" />
            <span>In-memory processing only · Passbook images are never stored</span>
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) handleFileSelected(file);
          }}
          className={`rounded-xl border-2 border-dashed p-6 sm:p-8 text-center transition-colors ${
            isDragging
              ? 'border-indigo-500 bg-indigo-50/60'
              : 'border-slate-300 bg-slate-50/50 hover:border-slate-400'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".jpg,.jpeg,.png,.bmp,.webp,image/jpeg,image/png,image/bmp,image/webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFileSelected(file);
              e.target.value = '';
            }}
          />

          <div className="flex flex-col items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-indigo-600">
              <BookOpen className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-medium text-slate-900">
                Drop a scanned bank passbook page or photo here
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Supports JPG, JPEG, PNG, BMP · Layout-aware column & row extraction
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 transition-colors whitespace-nowrap"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>Upload Passbook Image</span>
              </button>
              <button
                type="button"
                onClick={handleLoadSamplePassbook}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <span>Load Sample Passbook</span>
              </button>
            </div>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-xs sm:text-sm text-red-800"
          >
            {error}
          </div>
        )}
      </div>

      {/* Preview & Scan Action */}
      {previewUrl && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 truncate">
                {fileName || 'Passbook Page Preview'}
              </p>
              <p className="text-xs text-slate-500">
                Verify orientation is upright before scanning rows and columns
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 270) % 360)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>-90°</span>
              </button>
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span>+90°</span>
              </button>

              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enhanceScan}
                  onChange={(e) => setEnhanceScan(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Contrast Grayscale</span>
              </label>

              <button
                type="button"
                onClick={handleScanPassbook}
                disabled={loading}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs sm:text-sm font-medium hover:bg-indigo-700 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Scanning Passbook...</span>
                  </>
                ) : (
                  <>
                    <ScanLine className="h-4 w-4" aria-hidden="true" />
                    <span>Scan & Extract Numbers</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-100 p-3 flex justify-center">
            <img
              src={previewUrl}
              alt="Scanned bank passbook page preview"
              className="max-h-[420px] w-auto rounded-lg object-contain"
            />
          </div>
        </div>
      )}

      {/* Editable Extracted Passbook Table */}
      {(loading || rows.length > 0) && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-slate-200">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Extracted Transaction Ledger
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {loading
                  ? 'Analyzing passbook table columns and handwritten amounts...'
                  : `${rows.length} row(s) extracted · Click any cell to review or correct recognized digits`}
              </p>
            </div>

            {!loading && rows.length > 0 && (
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={addBlankRow}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Row</span>
                </button>
                <button
                  type="button"
                  onClick={handleConfirmTableVerification}
                  disabled={accuracyLogged}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                >
                  <span>{accuracyLogged ? 'Verified' : 'Confirm Table Accuracy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportPassbookToCsv(rows, scanResult?.metadata)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportExcel}
                  disabled={exportingExcel}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-60 whitespace-nowrap"
                >
                  {exportingExcel ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                  )}
                  <span>Download Excel</span>
                </button>
              </div>
            )}
          </div>

          {/* Detected Page Metadata Strip */}
          {!loading && scanResult?.metadata && (
            <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-slate-600">
              <span>
                Overall Confidence:{' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {scanResult.overallConfidence}%
                </strong>
              </span>
              {scanResult.metadata.bankName && (
                <span>
                  Bank: <strong className="text-slate-900">{scanResult.metadata.bankName}</strong>
                </span>
              )}
              {scanResult.metadata.accountNumber && (
                <span>
                  Account Ref:{' '}
                  <strong className="font-mono text-slate-900">
                    {scanResult.metadata.accountNumber}
                  </strong>
                </span>
              )}
              {scanResult.metadata.currency && (
                <span>
                  Currency:{' '}
                  <strong className="text-slate-900">{scanResult.metadata.currency}</strong>
                </span>
              )}
              {scanResult.metadata.pagePeriod && (
                <span>
                  Period:{' '}
                  <strong className="text-slate-900">{scanResult.metadata.pagePeriod}</strong>
                </span>
              )}
            </div>
          )}

          {loading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-10 rounded-lg bg-slate-100 animate-pulse"
                />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[860px]">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4 w-16 text-center">Row #</th>
                    <th className="py-3 px-3 w-32">Date</th>
                    <th className="py-3 px-3">Description</th>
                    <th className="py-3 px-3 w-32 text-right">Debit</th>
                    <th className="py-3 px-3 w-32 text-right">Credit</th>
                    <th className="py-3 px-3 w-36 text-right">Balance</th>
                    <th className="py-3 px-3 w-40">Other Numbers</th>
                    <th className="py-3 px-3 w-20 text-right">Conf.</th>
                    <th className="py-3 px-3 w-12" aria-label="Row Actions" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                  {rows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/60">
                      <td className="py-2 px-4 text-center font-mono text-xs tabular-nums text-slate-500">
                        {row.rowNumber}
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          value={row.date}
                          onChange={(e) => updateCell(row.id, 'date', e.target.value)}
                          placeholder="—"
                          aria-label={`Row ${row.rowNumber} Date`}
                          className="w-full px-2 py-1.5 rounded border border-transparent hover:border-slate-200 focus:border-indigo-500 focus:bg-white focus:outline-none font-mono text-xs text-slate-900 bg-transparent"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          value={row.description}
                          onChange={(e) =>
                            updateCell(row.id, 'description', e.target.value)
                          }
                          placeholder="—"
                          aria-label={`Row ${row.rowNumber} Description`}
                          className="w-full px-2 py-1.5 rounded border border-transparent hover:border-slate-200 focus:border-indigo-500 focus:bg-white focus:outline-none text-xs text-slate-800 bg-transparent"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          value={row.debit}
                          onChange={(e) => updateCell(row.id, 'debit', e.target.value)}
                          placeholder="—"
                          aria-label={`Row ${row.rowNumber} Debit`}
                          className="w-full px-2 py-1.5 rounded border border-transparent hover:border-slate-200 focus:border-indigo-500 focus:bg-white focus:outline-none font-mono text-xs tabular-nums text-right text-slate-900 bg-transparent"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          value={row.credit}
                          onChange={(e) => updateCell(row.id, 'credit', e.target.value)}
                          placeholder="—"
                          aria-label={`Row ${row.rowNumber} Credit`}
                          className="w-full px-2 py-1.5 rounded border border-transparent hover:border-slate-200 focus:border-indigo-500 focus:bg-white focus:outline-none font-mono text-xs tabular-nums text-right text-slate-900 bg-transparent"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          value={row.balance}
                          onChange={(e) => updateCell(row.id, 'balance', e.target.value)}
                          placeholder="—"
                          aria-label={`Row ${row.rowNumber} Balance`}
                          className="w-full px-2 py-1.5 rounded border border-transparent hover:border-slate-200 focus:border-indigo-500 focus:bg-white focus:outline-none font-mono text-xs font-semibold tabular-nums text-right text-slate-900 bg-transparent"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          value={row.otherNumbers}
                          onChange={(e) =>
                            updateCell(row.id, 'otherNumbers', e.target.value)
                          }
                          placeholder="—"
                          aria-label={`Row ${row.rowNumber} Other Numbers`}
                          className="w-full px-2 py-1.5 rounded border border-transparent hover:border-slate-200 focus:border-indigo-500 focus:bg-white focus:outline-none font-mono text-xs tabular-nums text-slate-700 bg-transparent"
                        />
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-xs tabular-nums text-slate-500">
                        {row.wasEdited ? 'Edited' : `${row.confidence}%`}
                      </td>
                      <td className="py-2 px-2 text-center">
                        <button
                          type="button"
                          onClick={() => removeRow(row.id)}
                          className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                          aria-label={`Delete row ${row.rowNumber}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
