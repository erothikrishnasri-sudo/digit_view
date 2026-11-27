export type AppSection =
  | 'dashboard'
  | 'draw'
  | 'image'
  | 'passbook'
  | 'history'
  | 'about';

export interface DigitProbability {
  digit: string;
  probability: number;
}

export interface DigitSegmentPrediction {
  digit: string;
  confidence: number;
  position: number;
}

export interface DigitRecognitionResult {
  hasDigits: boolean;
  predictedNumber: string;
  isMultiDigit: boolean;
  confidence: number;
  digitProbabilities: DigitProbability[];
  segments: DigitSegmentPrediction[];
  notes: string;
}

export interface ExtractedDocumentNumber {
  id: string;
  value: string;
  label: string;
  sourceType: 'handwritten' | 'printed' | 'mixed' | string;
  confidence: number;
  box: [number, number, number, number]; // [ymin, xmin, ymax, xmax] normalized 0..1000
}

export interface DocumentRecognitionResult {
  hasNumbers: boolean;
  documentSummary: string;
  overallConfidence: number;
  extractedNumbers: ExtractedDocumentNumber[];
}

export interface PassbookMetadata {
  bankName: string;
  accountNumber: string;
  currency: string;
  pagePeriod: string;
}

export interface PassbookRow {
  id: string;
  rowNumber: number;
  date: string;
  description: string;
  debit: string;
  credit: string;
  balance: string;
  otherNumbers: string;
  confidence: number;
  containsHandwriting: boolean;
  wasEdited?: boolean;
}

export interface PassbookRecognitionResult {
  isPassbookDetected: boolean;
  metadata: PassbookMetadata;
  detectedColumns: string[];
  rows: PassbookRow[];
  overallConfidence: number;
  notes: string;
}

export interface SegmentedDigitPatch {
  index: number;
  dataUrl: string; // 28x28 normalized MNIST-style preview
  width: number;
  height: number;
}

export interface RecognitionHistoryItem {
  id: string;
  timestamp: string;
  mode: 'canvas' | 'image' | 'document' | 'passbook';
  summary: string;
  digitsExtractedCount: number;
  confidence: number;
  verifiedStatus: 'unverified' | 'accurate' | 'corrected';
  accuracyScore?: number; // 0..100 when evaluated or corrected
  detailsPreview: string;
}

export interface EvaluationState {
  evaluatedCount: number;
  accurateUnits: number;
  totalUnits: number;
  lastBenchmarkAt: string | null;
}
