import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Crop,
  Download,
  FileImage,
  Loader2,
  RotateCcw,
  RotateCw,
  ScanSearch,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import type {
  DocumentRecognitionResult,
  ExtractedDocumentNumber,
} from '../types/recognition';
import {
  fetchUrlAsDataUrl,
  readFileAsDataUrl,
  recognizeDocument,
  validateImageFile,
} from '../utils/apiClient';
import { exportDocumentNumbersToCsv } from '../utils/exportUtils';
import {
  type CropRect,
  processImageWithPipeline,
} from '../utils/imagePreprocessing';

const SAMPLE_DIGITS_PATH =
  '/src/assets/images/sample_handwritten_digits_1795791426683.jpg';

interface ImageRecognitionViewProps {
  onSuccess: (
    mode: 'image' | 'document',
    summary: string,
    digitsCount: number,
    confidence: number
  ) => void;
}

export function ImageRecognitionView({ onSuccess }: ImageRecognitionViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);

  const [scanMode, setScanMode] = useState<'image' | 'document'>('image');
  const [sourceDataUrl, setSourceDataUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [processedPreviewUrl, setProcessedPreviewUrl] = useState<string | null>(null);
  const [rotation, setRotation] = useState<number>(0);
  const [grayscale, setGrayscale] = useState<boolean>(false);
  const [binarize, setBinarize] = useState<boolean>(false);
  const [denoise, setDenoise] = useState<boolean>(false);

  // Interactive crop state
  const [cropMode, setCropMode] = useState<boolean>(false);
  const [appliedCrop, setAppliedCrop] = useState<CropRect | null>(null);
  const [draftCrop, setDraftCrop] = useState<CropRect | null>(null);
  const cropOriginRef = useRef<{ x: number; y: number } | null>(null);

  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DocumentRecognitionResult | null>(null);
  const [items, setItems] = useState<ExtractedDocumentNumber[]>([]);
  const [hoveredItemId, setHoveredItemId] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState<boolean>(false);

  // Re-render processed preview whenever rotation, crop, or preprocessing toggles change
  useEffect(() => {
    let active = true;
    if (!sourceDataUrl) {
      setProcessedPreviewUrl(null);
      return;
    }

    processImageWithPipeline(sourceDataUrl, {
      rotation,
      crop: appliedCrop,
      grayscale,
      binarize,
      denoise,
      enhanceContrast: grayscale || binarize,
    })
      .then((res) => {
        if (active) setProcessedPreviewUrl(res.dataUrl);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Image preprocessing failed.');
        }
      });

    return () => {
      active = false;
    };
  }, [sourceDataUrl, rotation, appliedCrop, grayscale, binarize, denoise]);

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
      setAppliedCrop(null);
      setDraftCrop(null);
      setCropMode(false);
      setResult(null);
      setItems([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load image file.');
    }
  }

  async function handleLoadSample() {
    try {
      setError(null);
      const dataUrl = await fetchUrlAsDataUrl(SAMPLE_DIGITS_PATH);
      setSourceDataUrl(dataUrl);
      setFileName('sample_handwritten_digits.jpg');
      setRotation(0);
      setAppliedCrop(null);
      setDraftCrop(null);
      setCropMode(false);
      setResult(null);
      setItems([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load sample image.');
    }
  }

  async function handleRecognize() {
    if (!sourceDataUrl) {
      setError('Please upload or select an image first.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const processed = await processImageWithPipeline(sourceDataUrl, {
        rotation,
        crop: appliedCrop,
        grayscale,
        binarize,
        denoise,
        enhanceContrast: grayscale || binarize,
      });

      const res = await recognizeDocument({
        imageBase64: processed.base64,
        mimeType: processed.mimeType,
        scanMode,
      });

      const extracted = Array.isArray(res?.extractedNumbers)
        ? res.extractedNumbers.map((item, idx) => ({
            ...item,
            id: item.id || `num-${Date.now()}-${idx}`,
            value: String(item.value ?? ''),
            label: item.label || `Number #${idx + 1}`,
            sourceType: item.sourceType || 'mixed',
            confidence: typeof item.confidence === 'number' ? item.confidence : 0,
            box: Array.isArray(item.box) && item.box.length === 4 ? item.box : ([0, 0, 0, 0] as [number, number, number, number]),
          }))
        : [];

      if (!res?.hasNumbers || extracted.length === 0) {
        setResult(res);
        setItems([]);
        setError('No readable numbers were found in the image. Try adjusting rotation, crop, or contrast.');
        return;
      }

      setResult(res);
      setItems(extracted);

      const summaryValues = extracted
        .slice(0, 4)
        .map((n) => n.value)
        .join(', ');
      onSuccess(
        scanMode,
        summaryValues || 'Extracted numbers',
        extracted.length,
        typeof res.overallConfidence === 'number' ? res.overallConfidence : 0
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to extract numbers from image.'
      );
    } finally {
      setLoading(false);
    }
  }

  // Crop pointer handlers
  const handleCropStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!cropMode || !previewContainerRef.current) return;
    const rect = previewContainerRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    cropOriginRef.current = { x, y };
    setDraftCrop({ x, y, width: 0, height: 0 });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleCropMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!cropMode || !cropOriginRef.current || !previewContainerRef.current) return;
    const rect = previewContainerRef.current.getBoundingClientRect();
    const cx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const cy = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const ox = cropOriginRef.current.x;
    const oy = cropOriginRef.current.y;
    setDraftCrop({
      x: Math.min(ox, cx),
      y: Math.min(oy, cy),
      width: Math.abs(cx - ox),
      height: Math.abs(cy - oy),
    });
  };

  const handleCropEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!cropOriginRef.current) return;
    cropOriginRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleApplyCrop = () => {
    if (draftCrop && draftCrop.width > 0.04 && draftCrop.height > 0.04) {
      // Combine relative to current applied crop if any, or apply directly when uncropped
      if (appliedCrop) {
        setAppliedCrop({
          x: appliedCrop.x + draftCrop.x * appliedCrop.width,
          y: appliedCrop.y + draftCrop.y * appliedCrop.height,
          width: draftCrop.width * appliedCrop.width,
          height: draftCrop.height * appliedCrop.height,
        });
      } else {
        setAppliedCrop(draftCrop);
      }
      setResult(null);
      setItems([]);
    }
    setDraftCrop(null);
    setCropMode(false);
  };

  const handleCopyAll = async () => {
    const text = items.map((i) => `${i.label}: ${i.value}`).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  return (
    <div className="space-y-6">
      {/* Mode & Upload Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Image & Document Number Extraction
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload handwritten digit images, forms, receipts, or ledgers in JPG, JPEG, PNG, or BMP format.
            </p>
          </div>

          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setScanMode('image')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                scanMode === 'image'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Handwritten Digits
            </button>
            <button
              type="button"
              onClick={() => setScanMode('document')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                scanMode === 'document'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Document & Ledger OCR
            </button>
          </div>
        </div>

        {/* Drag & Drop Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingFile(true);
          }}
          onDragLeave={() => setIsDraggingFile(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingFile(false);
            const file = e.dataTransfer.files?.[0];
            if (file) handleFileSelected(file);
          }}
          className={`rounded-xl border-2 border-dashed p-6 sm:p-8 text-center transition-colors ${
            isDraggingFile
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
              <Upload className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-medium text-slate-900">
                Drag and drop an image here, or browse from your device
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Supports JPG, JPEG, PNG, BMP up to 15 MB
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 transition-colors whitespace-nowrap"
              >
                <FileImage className="h-4 w-4" aria-hidden="true" />
                <span>Select Image File</span>
              </button>
              <button
                type="button"
                onClick={handleLoadSample}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <span>Load Sample Handwritten Sheet</span>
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

      {/* Preview + Extracted Numbers Grid */}
      {processedPreviewUrl && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: Image Workbench */}
          <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 truncate">
                  {fileName || 'Uploaded Image'}
                </p>
                <p className="text-xs text-slate-500">
                  Rotation: {rotation}° · {appliedCrop ? 'Cropped' : 'Full Frame'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 270) % 360)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  title="Rotate 90° left"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>-90°</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  title="Rotate 90° right"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  <span>+90°</span>
                </button>

                {!cropMode ? (
                  <button
                    type="button"
                    onClick={() => {
                      setCropMode(true);
                      setDraftCrop(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Crop className="h-3.5 w-3.5" />
                    <span>Crop</span>
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleApplyCrop}
                      className="px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 whitespace-nowrap"
                    >
                      Apply Crop
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCropMode(false);
                        setDraftCrop(null);
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                {appliedCrop && !cropMode && (
                  <button
                    type="button"
                    onClick={() => {
                      setAppliedCrop(null);
                      setResult(null);
                      setItems([]);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap"
                  >
                    Reset Crop
                  </button>
                )}
              </div>
            </div>

            {/* Preprocessing Toggles */}
            <div className="flex flex-wrap items-center gap-4 px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                <SlidersHorizontal className="h-3.5 w-3.5 text-slate-500" />
                Preprocessing:
              </span>
              <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={grayscale}
                  onChange={(e) => setGrayscale(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Grayscale</span>
              </label>
              <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={binarize}
                  onChange={(e) => setBinarize(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Otsu Threshold</span>
              </label>
              <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={denoise}
                  onChange={(e) => setDenoise(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Noise Removal</span>
              </label>
            </div>

            {/* Image Preview with Bounding Boxes or Crop Overlay */}
            <div className="rounded-xl border border-slate-200 bg-slate-100 overflow-hidden flex items-center justify-center p-2">
              <div
                ref={previewContainerRef}
                onPointerDown={handleCropStart}
                onPointerMove={handleCropMove}
                onPointerUp={handleCropEnd}
                style={{ touchAction: cropMode ? 'none' : 'auto' }}
                className={`relative inline-block max-w-full ${
                  cropMode ? 'cursor-crosshair select-none' : ''
                }`}
              >
                <img
                  src={processedPreviewUrl}
                  alt="Uploaded document preview"
                  className="max-h-[480px] w-auto block rounded-lg select-none"
                  draggable={false}
                />

                {/* Bounding-box overlays for detected numeric fields */}
                {!cropMode &&
                  items.map((item) => {
                    if (!Array.isArray(item.box) || item.box.length !== 4) return null;
                    const [ymin, xmin, ymax, xmax] = item.box;
                    const isHovered = hoveredItemId === item.id;
                    return (
                      <div
                        key={item.id}
                        style={{
                          top: `${ymin / 10}%`,
                          left: `${xmin / 10}%`,
                          height: `${Math.max(2, (ymax - ymin) / 10)}%`,
                          width: `${Math.max(2, (xmax - xmin) / 10)}%`,
                        }}
                        className={`absolute border-2 rounded-xs pointer-events-none transition-colors ${
                          isHovered
                            ? 'border-indigo-600 bg-indigo-500/15'
                            : 'border-indigo-500/70 bg-indigo-500/5'
                        }`}
                      />
                    );
                  })}

                {/* Crop selection rectangle */}
                {cropMode && draftCrop && (
                  <div
                    style={{
                      left: `${draftCrop.x * 100}%`,
                      top: `${draftCrop.y * 100}%`,
                      width: `${draftCrop.width * 100}%`,
                      height: `${draftCrop.height * 100}%`,
                    }}
                    className="absolute border-2 border-indigo-600 bg-indigo-600/15 pointer-events-none"
                  />
                )}
              </div>
            </div>

            {cropMode && (
              <p className="text-xs text-indigo-700 font-medium">
                Click and drag across the image to select the region containing numbers, then click Apply Crop.
              </p>
            )}

            <div className="pt-1 flex items-center justify-end">
              <button
                type="button"
                onClick={handleRecognize}
                disabled={loading}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Extracting Numbers...</span>
                  </>
                ) : (
                  <>
                    <ScanSearch className="h-4 w-4" aria-hidden="true" />
                    <span>Recognize Numbers</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Right: Structured Results */}
          <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Extracted Numbers
                </h3>
                {result && (
                  <p className="text-xs text-slate-500 mt-0.5">
                    {items.length} region(s) · Avg. confidence {result.overallConfidence}%
                  </p>
                )}
              </div>

              {items.length > 0 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyAll}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    {copiedAll ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedAll ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => exportDocumentNumbersToCsv(items)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>CSV</span>
                  </button>
                </div>
              )}
            </div>

            {loading && (
              <div className="py-12 flex flex-col items-center justify-center gap-3 border border-slate-100 rounded-xl bg-slate-50">
                <Loader2 className="h-6 w-6 text-indigo-600 animate-spin" />
                <p className="text-xs font-medium text-slate-600">
                  Detecting numeric regions in reading order...
                </p>
              </div>
            )}

            {!loading && items.length === 0 && (
              <div className="py-10 text-center border border-dashed border-slate-200 rounded-xl px-4">
                <p className="text-sm font-medium text-slate-700">
                  No results extracted yet
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Adjust rotation, crop, or preprocessing if needed, then click Recognize Numbers.
                </p>
              </div>
            )}

            {!loading && items.length > 0 && (
              <div className="space-y-3">
                {result?.documentSummary && (
                  <p className="text-xs leading-relaxed text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
                    {result.documentSummary}
                  </p>
                )}

                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {items.map((item, index) => (
                    <div
                      key={item.id}
                      onMouseEnter={() => setHoveredItemId(item.id)}
                      onMouseLeave={() => setHoveredItemId(null)}
                      className="p-3.5 hover:bg-slate-50/80 transition-colors space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span>
                          #{index + 1} · {item.label} ·{' '}
                          <span className="capitalize">{item.sourceType}</span>
                        </span>
                        <span className="font-mono tabular-nums font-medium text-slate-700">
                          {item.confidence}%
                        </span>
                      </div>
                      <input
                        type="text"
                        value={item.value}
                        onChange={(e) => {
                          const val = e.target.value;
                          setItems((prev) =>
                            prev.map((row) =>
                              row.id === item.id ? { ...row, value: val } : row
                            )
                          );
                        }}
                        aria-label={`Extracted value ${index + 1}: ${item.label}`}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-mono text-base font-semibold tabular-nums text-slate-900 focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
