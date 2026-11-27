import type {
  DigitRecognitionResult,
  DocumentRecognitionResult,
  PassbookRecognitionResult,
} from '../types/recognition';

const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'bmp', 'webp']);

export function validateImageFile(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const validMime =
    file.type === 'image/jpeg' ||
    file.type === 'image/jpg' ||
    file.type === 'image/png' ||
    file.type === 'image/bmp' ||
    file.type === 'image/webp';

  if (!validMime && !ALLOWED_EXTENSIONS.has(ext)) {
    return `Unsupported file format "${file.name}". Please upload a JPG, JPEG, PNG, or BMP image.`;
  }

  if (file.size > 15 * 1024 * 1024) {
    return 'File size exceeds 15 MB. Please upload a smaller or compressed image.';
  }

  if (file.size === 0) {
    return 'The selected file is empty.';
  }

  return null;
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read file as image data.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read the selected file.'));
    reader.readAsDataURL(file);
  });
}

export async function fetchUrlAsDataUrl(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error('Failed to load sample image asset.');
  }
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to encode sample image.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read sample image.'));
    reader.readAsDataURL(blob);
  });
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      typeof payload?.error === 'string'
        ? payload.error
        : `Recognition request failed (HTTP ${response.status}).`
    );
  }

  return payload as T;
}

export function recognizeDigits(params: {
  imageBase64: string;
  mimeType: string;
  segmentedCount: number;
  mode: 'canvas' | 'image';
}): Promise<DigitRecognitionResult> {
  return postJson<DigitRecognitionResult>('/api/recognize/digits', params);
}

export function recognizeDocument(params: {
  imageBase64: string;
  mimeType: string;
  scanMode: 'image' | 'document';
}): Promise<DocumentRecognitionResult> {
  return postJson<DocumentRecognitionResult>('/api/recognize/document', params);
}

export function recognizePassbook(params: {
  imageBase64: string;
  mimeType: string;
}): Promise<PassbookRecognitionResult> {
  return postJson<PassbookRecognitionResult>('/api/recognize/passbook', params);
}
