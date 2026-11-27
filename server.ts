import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '20mb' }));

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/bmp',
  'image/webp',
]);

const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === '' || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      'GEMINI_API_KEY is not configured on the server. Add your API key in Settings > Secrets.'
    ) as Error & { status?: number };
    err.status = 500;
    throw err;
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function validateImagePayload(
  imageBase64: unknown,
  mimeType: unknown
): { cleanBase64: string; cleanMimeType: string } {
  if (typeof imageBase64 !== 'string' || imageBase64.trim().length < 16) {
    const err = new Error('No valid image data provided.') as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  let detectedMime = typeof mimeType === 'string' ? mimeType.toLowerCase().trim() : 'image/png';
  let rawBase64 = imageBase64.trim();

  const dataUrlMatch = rawBase64.match(/^data:([^;]+);base64,(.+)$/i);
  if (dataUrlMatch) {
    detectedMime = dataUrlMatch[1].toLowerCase().trim();
    rawBase64 = dataUrlMatch[2].trim();
  }

  if (!ALLOWED_MIME_TYPES.has(detectedMime)) {
    const err = new Error(
      `Unsupported image format (${detectedMime}). Supported formats: PNG, JPG, JPEG, BMP, WEBP.`
    ) as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  const normalizedMime = detectedMime === 'image/jpg' ? 'image/jpeg' : detectedMime;
  const cleanBase64 = rawBase64.replace(/\s+/g, '');

  if (!/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
    const err = new Error('Corrupted base64 image payload.') as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  const estimatedBytes = Math.floor((cleanBase64.length * 3) / 4);
  if (estimatedBytes > MAX_IMAGE_BYTES) {
    const err = new Error('Image exceeds the 15 MB processing limit.') as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  return { cleanBase64, cleanMimeType: normalizedMime };
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error: unknown) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      const isTransient =
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('429') ||
        msg.includes('RESOURCE_EXHAUSTED');
      if (!isTransient || attempt === maxRetries) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 400 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

function handleApiError(res: Response, error: unknown): void {
  const errObj = error as { status?: number; message?: string };
  const message = errObj?.message || 'Recognition request failed.';
  let status = errObj?.status || 500;

  if (message.includes('API_KEY_INVALID') || message.includes('400')) {
    status = 400;
  } else if (message.includes('PERMISSION_DENIED') || message.includes('403')) {
    status = 403;
  } else if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
    status = 429;
  }

  res.status(status).json({
    error: message,
  });
}

function safeParseJson<T>(raw: string | undefined, fallbackError: string): T {
  try {
    return JSON.parse((raw ?? '{}').trim()) as T;
  } catch {
    const err = new Error(fallbackError) as Error & { status?: number };
    err.status = 502;
    throw err;
  }
}

app.get('/api/health', (_req: Request, res: Response) => {
  const apiKey = process.env.GEMINI_API_KEY;
  const apiConfigured = Boolean(
    apiKey && apiKey.trim() !== '' && apiKey !== 'MY_GEMINI_API_KEY'
  );
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, apiConfigured });
});

// 1. Live Drawing & Single/Multi-Digit Recognition
app.post('/api/recognize/digits', async (req: Request, res: Response) => {
  try {
    const { imageBase64, mimeType, segmentedCount, mode } = req.body ?? {};
    const { cleanBase64, cleanMimeType } = validateImagePayload(imageBase64, mimeType);
    const ai = getGeminiClient();

    const prompt = [
      'Analyze this image for handwritten digits (0-9) or multi-digit numeric sequences.',
      mode === 'canvas'
        ? 'The image is from a digital handwriting drawing canvas on a white background.'
        : 'The image is a cropped or uploaded photo containing handwritten numbers.',
      typeof segmentedCount === 'number' && segmentedCount > 0
        ? `Local connected-component preprocessing detected approximately ${segmentedCount} candidate character region(s); verify carefully.`
        : '',
      'Rules:',
      '- Only recognize actual digits/numbers visibly present. If the image is blank or unreadable, set hasDigits=false.',
      '- Return predictedNumber as the exact digit sequence (no spaces unless separate numbers).',
      '- Provide a calibrated probability distribution across all 10 digit classes ("0" through "9") for the primary/leading digit so percentages sum to 100.',
      '- Provide per-digit breakdown in segments in left-to-right order.',
    ]
      .filter(Boolean)
      .join('\n');

    const result = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            { inlineData: { mimeType: cleanMimeType, data: cleanBase64 } },
            { text: prompt },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              hasDigits: { type: Type.BOOLEAN },
              predictedNumber: { type: Type.STRING },
              isMultiDigit: { type: Type.BOOLEAN },
              confidence: { type: Type.INTEGER },
              digitProbabilities: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    digit: { type: Type.STRING },
                    probability: { type: Type.NUMBER },
                  },
                  required: ['digit', 'probability'],
                },
              },
              segments: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    digit: { type: Type.STRING },
                    confidence: { type: Type.INTEGER },
                    position: { type: Type.INTEGER },
                  },
                  required: ['digit', 'confidence', 'position'],
                },
              },
              notes: { type: Type.STRING },
            },
            required: [
              'hasDigits',
              'predictedNumber',
              'isMultiDigit',
              'confidence',
              'digitProbabilities',
              'segments',
              'notes',
            ],
          },
        },
      })
    );

    const parsed = safeParseJson<Record<string, unknown>>(
      result.text,
      'Recognition engine returned an invalid JSON response.'
    );
    res.json(parsed);
  } catch (error) {
    handleApiError(res, error);
  }
});

// 2. Uploaded Image & Scanned Document Multi-Number Extraction
app.post('/api/recognize/document', async (req: Request, res: Response) => {
  try {
    const { imageBase64, mimeType, scanMode } = req.body ?? {};
    const { cleanBase64, cleanMimeType } = validateImagePayload(imageBase64, mimeType);
    const ai = getGeminiClient();

    const prompt = [
      `Analyze this ${scanMode === 'document' ? 'scanned document, form, ledger, or receipt' : 'uploaded handwritten digit image'}.`,
      'Extract all handwritten and printed numerical values (integers, decimals, dates, codes, amounts) visible in the image.',
      'Rules:',
      '- Maintain strict visual reading order: top-to-bottom, then left-to-right.',
      '- Do NOT fabricate or guess unreadable numbers. If no numbers are readable, set hasNumbers=false.',
      '- For each extracted number, assign a concise semantic label based on nearby headings/context (e.g. "Handwritten Number", "Total Amount", "Invoice Date", "Reference ID").',
      '- Classify sourceType accurately as "handwritten", "printed", or "mixed".',
      '- Provide a normalized bounding box [ymin, xmin, ymax, xmax] scaled 0 to 1000 locating the number in the image.',
    ].join('\n');

    const result = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            { inlineData: { mimeType: cleanMimeType, data: cleanBase64 } },
            { text: prompt },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              hasNumbers: { type: Type.BOOLEAN },
              documentSummary: { type: Type.STRING },
              overallConfidence: { type: Type.INTEGER },
              extractedNumbers: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    value: { type: Type.STRING },
                    label: { type: Type.STRING },
                    sourceType: { type: Type.STRING },
                    confidence: { type: Type.INTEGER },
                    box: {
                      type: Type.ARRAY,
                      items: { type: Type.INTEGER },
                    },
                  },
                  required: ['id', 'value', 'label', 'sourceType', 'confidence', 'box'],
                },
              },
            },
            required: ['hasNumbers', 'documentSummary', 'overallConfidence', 'extractedNumbers'],
          },
        },
      })
    );

    const parsed = safeParseJson<Record<string, unknown>>(
      result.text,
      'Document recognition engine returned an invalid JSON response.'
    );
    res.json(parsed);
  } catch (error) {
    handleApiError(res, error);
  }
});

// 3. Specialized Bank Passbook Table & Numerical Extraction
app.post('/api/recognize/passbook', async (req: Request, res: Response) => {
  try {
    const { imageBase64, mimeType } = req.body ?? {};
    const { cleanBase64, cleanMimeType } = validateImagePayload(imageBase64, mimeType);
    const ai = getGeminiClient();

    const prompt = [
      'You are analyzing a bank passbook page or financial transaction ledger image containing printed and/or handwritten entries.',
      'Perform layout-aware OCR and table row/column extraction.',
      'Strict Rules:',
      '- Distinguish numerical fields strictly by their visual column header and spatial position (Date, Description/Particulars, Debit/Withdrawal, Credit/Deposit, Balance, Reference/Cheque No).',
      '- NEVER assume every number is an account number or balance.',
      '- Extract ONLY visible transaction rows in exact top-to-bottom row order. Skip empty blank ruled lines.',
      '- For blank cells in a row (e.g. a deposit row has no Debit), return an empty string "".',
      '- For metadata (bankName, accountNumber, currency, pagePeriod), return ONLY values explicitly visible on the page, or "" if absent.',
      '- Preserve exact numerical precision (e.g. "3,180.50" or "250.00"). Note whether amounts in the row are handwritten via containsHandwriting.',
      '- If the image is not a passbook/ledger or contains no readable table entries, set isPassbookDetected=false and explain in notes.',
    ].join('\n');

    const result = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            { inlineData: { mimeType: cleanMimeType, data: cleanBase64 } },
            { text: prompt },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              isPassbookDetected: { type: Type.BOOLEAN },
              metadata: {
                type: Type.OBJECT,
                properties: {
                  bankName: { type: Type.STRING },
                  accountNumber: { type: Type.STRING },
                  currency: { type: Type.STRING },
                  pagePeriod: { type: Type.STRING },
                },
                required: ['bankName', 'accountNumber', 'currency', 'pagePeriod'],
              },
              detectedColumns: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              rows: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    rowNumber: { type: Type.INTEGER },
                    date: { type: Type.STRING },
                    description: { type: Type.STRING },
                    debit: { type: Type.STRING },
                    credit: { type: Type.STRING },
                    balance: { type: Type.STRING },
                    otherNumbers: { type: Type.STRING },
                    confidence: { type: Type.INTEGER },
                    containsHandwriting: { type: Type.BOOLEAN },
                  },
                  required: [
                    'rowNumber',
                    'date',
                    'description',
                    'debit',
                    'credit',
                    'balance',
                    'otherNumbers',
                    'confidence',
                    'containsHandwriting',
                  ],
                },
              },
              overallConfidence: { type: Type.INTEGER },
              notes: { type: Type.STRING },
            },
            required: [
              'isPassbookDetected',
              'metadata',
              'detectedColumns',
              'rows',
              'overallConfidence',
              'notes',
            ],
          },
        },
      })
    );

    const parsed = safeParseJson<Record<string, unknown>>(
      result.text,
      'Passbook recognition engine returned an invalid JSON response.'
    );
    if (Array.isArray(parsed.rows)) {
      parsed.rows = parsed.rows.map((r: Record<string, unknown>, idx: number) => ({
        ...r,
        id: `row-${Date.now()}-${idx}`,
        rowNumber: typeof r.rowNumber === 'number' ? r.rowNumber : idx + 1,
      }));
    }
    res.json(parsed);
  } catch (error) {
    handleApiError(res, error);
  }
});

app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
