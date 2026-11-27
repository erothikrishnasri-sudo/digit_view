import type { SegmentedDigitPatch } from '../types/recognition';

export interface CropRect {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  width: number; // normalized 0..1
  height: number; // normalized 0..1
}

export interface PreprocessOptions {
  rotation: number; // degrees: 0, 90, 180, 270
  crop?: CropRect | null;
  grayscale?: boolean;
  binarize?: boolean;
  denoise?: boolean;
  enhanceContrast?: boolean;
}

/**
 * Checks whether an HTML5 canvas has any non-white / drawn pixels.
 */
export function isCanvasBlank(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext('2d');
  if (!ctx) return true;
  const { width, height } = canvas;
  if (width === 0 || height === 0) return true;
  const data = ctx.getImageData(0, 0, width, height).data;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];
    // Treat non-white visible ink pixels as non-blank
    if (a > 20 && (r < 240 || g < 240 || b < 240)) {
      return false;
    }
  }
  return true;
}

/**
 * Computes Otsu's optimal global binarization threshold from grayscale luminance values.
 */
export function computeOtsuThreshold(grayValues: Uint8ClampedArray): number {
  const histogram = new Int32Array(256);
  for (let i = 0; i < grayValues.length; i++) {
    histogram[grayValues[i]]++;
  }

  const total = grayValues.length;
  let sum = 0;
  for (let t = 0; t < 256; t++) {
    sum += t * histogram[t];
  }

  let sumB = 0;
  let wB = 0;
  let maxVariance = 0;
  let threshold = 128;

  for (let t = 0; t < 256; t++) {
    wB += histogram[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;

    sumB += t * histogram[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const betweenVariance = wB * wF * (mB - mF) * (mB - mF);

    if (betweenVariance > maxVariance) {
      maxVariance = betweenVariance;
      threshold = t;
    }
  }

  return threshold;
}

/**
 * Applies 3x3 median filter for salt-and-pepper noise removal on a single-channel buffer.
 */
function applyMedianFilter3x3(
  src: Uint8ClampedArray,
  width: number,
  height: number
): Uint8ClampedArray {
  const dst = new Uint8ClampedArray(src.length);
  const windowVals = new Uint8Array(9);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
        dst[y * width + x] = src[y * width + x];
        continue;
      }
      let k = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          windowVals[k++] = src[(y + dy) * width + (x + dx)];
        }
      }
      // Simple insertion sort on 9 elements
      for (let i = 1; i < 9; i++) {
        const key = windowVals[i];
        let j = i - 1;
        while (j >= 0 && windowVals[j] > key) {
          windowVals[j + 1] = windowVals[j];
          j--;
        }
        windowVals[j + 1] = key;
      }
      dst[y * width + x] = windowVals[4];
    }
  }
  return dst;
}

/**
 * Segments individual handwritten digit components from a white-background canvas
 * and normalizes each into a 28x28 MNIST-style centered patch.
 */
export function segmentDigitsFromCanvas(
  sourceCanvas: HTMLCanvasElement,
  maxSegments = 12
): SegmentedDigitPatch[] {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  if (w === 0 || h === 0) return [];

  const ctx = sourceCanvas.getContext('2d');
  if (!ctx) return [];

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const gray = new Uint8ClampedArray(w * h);

  for (let i = 0; i < w * h; i++) {
    const idx = i * 4;
    const a = data[idx + 3] / 255;
    const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
    gray[i] = Math.round(lum * a + 255 * (1 - a));
  }

  const threshold = Math.min(220, Math.max(80, computeOtsuThreshold(gray)));
  // Ink mask: 1 = foreground ink, 0 = background
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < gray.length; i++) {
    mask[i] = gray[i] < threshold ? 1 : 0;
  }

  // Connected-component labeling (BFS) to find candidate digit bounding boxes
  const visited = new Uint8Array(w * h);
  interface Box {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    area: number;
  }
  const boxes: Box[] = [];
  const queue = new Int32Array(w * h);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const start = y * w + x;
      if (mask[start] === 1 && visited[start] === 0) {
        let head = 0;
        let tail = 0;
        queue[tail++] = start;
        visited[start] = 1;

        let minX = x;
        let maxX = x;
        let minY = y;
        let maxY = y;
        let area = 0;

        while (head < tail) {
          const cur = queue[head++];
          const cx = cur % w;
          const cy = (cur - cx) / w;
          area++;

          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;

          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              const nx = cx + dx;
              const ny = cy + dy;
              if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
                const nIdx = ny * w + nx;
                if (mask[nIdx] === 1 && visited[nIdx] === 0) {
                  visited[nIdx] = 1;
                  queue[tail++] = nIdx;
                }
              }
            }
          }
        }

        if (area >= 12 && maxX - minX >= 2 && maxY - minY >= 4) {
          boxes.push({ minX, minY, maxX, maxY, area });
        }
      }
    }
  }

  if (boxes.length === 0) return [];

  // Merge vertically overlapping components (e.g. broken strokes or dotted i/4/5)
  boxes.sort((a, b) => a.minX - b.minX);
  const merged: Box[] = [];
  for (const box of boxes) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      box.minX <= prev.maxX + 4 &&
      Math.max(prev.minY, box.minY) <= Math.min(prev.maxY, box.maxY) + 14
    ) {
      prev.minX = Math.min(prev.minX, box.minX);
      prev.minY = Math.min(prev.minY, box.minY);
      prev.maxX = Math.max(prev.maxX, box.maxX);
      prev.maxY = Math.max(prev.maxY, box.maxY);
      prev.area += box.area;
    } else {
      merged.push({ ...box });
    }
  }

  // Convert each box to a centered 28x28 normalized grayscale MNIST-style image
  const patches: SegmentedDigitPatch[] = [];
  const patchCanvas = document.createElement('canvas');
  patchCanvas.width = 28;
  patchCanvas.height = 28;
  const patchCtx = patchCanvas.getContext('2d');
  if (!patchCtx) return [];

  merged.slice(0, maxSegments).forEach((box, idx) => {
    const bw = box.maxX - box.minX + 1;
    const bh = box.maxY - box.minY + 1;

    // Fit within 20x20 box inside 28x28 canvas (MNIST normalization standard)
    const scale = Math.min(20 / bw, 20 / bh);
    const targetW = Math.max(1, Math.round(bw * scale));
    const targetH = Math.max(1, Math.round(bh * scale));
    const offsetX = Math.round((28 - targetW) / 2);
    const offsetY = Math.round((28 - targetH) / 2);

    patchCtx.fillStyle = '#0f172a'; // Dark ink background for MNIST polarity preview
    patchCtx.fillRect(0, 0, 28, 28);

    // Draw inverted grayscale crop onto 28x28
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = bw;
    tempCanvas.height = bh;
    const tempCtx = tempCanvas.getContext('2d');
    if (tempCtx) {
      const subImg = tempCtx.createImageData(bw, bh);
      for (let py = 0; py < bh; py++) {
        for (let px = 0; px < bw; px++) {
          const gVal = gray[(box.minY + py) * w + (box.minX + px)];
          const inv = 255 - gVal;
          const outIdx = (py * bw + px) * 4;
          subImg.data[outIdx] = inv;
          subImg.data[outIdx + 1] = inv;
          subImg.data[outIdx + 2] = inv;
          subImg.data[outIdx + 3] = 255;
        }
      }
      tempCtx.putImageData(subImg, 0, 0);
      patchCtx.imageSmoothingEnabled = true;
      patchCtx.imageSmoothingQuality = 'high';
      patchCtx.drawImage(tempCanvas, 0, 0, bw, bh, offsetX, offsetY, targetW, targetH);
    }

    patches.push({
      index: idx,
      dataUrl: patchCanvas.toDataURL('image/png'),
      width: bw,
      height: bh,
    });
  });

  return patches;
}

/**
 * Loads an image from a URL or File data URL into an HTMLImageElement.
 */
export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image file. Please verify the file is not corrupted.'));
    img.src = src;
  });
}

/**
 * Processes an image with rotation, crop, grayscale conversion, contrast enhancement,
 * noise removal, and optional Otsu binarization, returning a clean dataUrl & base64 payload.
 */
export async function processImageWithPipeline(
  imageSrc: string,
  options: PreprocessOptions
): Promise<{ dataUrl: string; base64: string; mimeType: string; width: number; height: number }> {
  const img = await loadImageElement(imageSrc);

  const normalizedRotation = ((options.rotation % 360) + 360) % 360;
  const swapDims = normalizedRotation === 90 || normalizedRotation === 270;
  const rotW = swapDims ? img.naturalHeight : img.naturalWidth;
  const rotH = swapDims ? img.naturalWidth : img.naturalHeight;

  // Cap max dimension to 2048px for optimal API speed & clarity
  const maxDim = 2048;
  const scale = Math.min(1, maxDim / Math.max(rotW, rotH));
  const fullW = Math.max(1, Math.round(rotW * scale));
  const fullH = Math.max(1, Math.round(rotH * scale));

  const rotCanvas = document.createElement('canvas');
  rotCanvas.width = fullW;
  rotCanvas.height = fullH;
  const rotCtx = rotCanvas.getContext('2d');
  if (!rotCtx) {
    throw new Error('Browser canvas context unavailable.');
  }

  rotCtx.fillStyle = '#ffffff';
  rotCtx.fillRect(0, 0, fullW, fullH);
  rotCtx.save();
  rotCtx.translate(fullW / 2, fullH / 2);
  rotCtx.rotate((normalizedRotation * Math.PI) / 180);
  const drawW = swapDims ? fullH : fullW;
  const drawH = swapDims ? fullW : fullH;
  rotCtx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  rotCtx.restore();

  // Apply crop if defined
  let finalCanvas = rotCanvas;
  if (
    options.crop &&
    options.crop.width > 0.02 &&
    options.crop.height > 0.02
  ) {
    const sx = Math.max(0, Math.round(options.crop.x * fullW));
    const sy = Math.max(0, Math.round(options.crop.y * fullH));
    const sw = Math.max(8, Math.min(fullW - sx, Math.round(options.crop.width * fullW)));
    const sh = Math.max(8, Math.min(fullH - sy, Math.round(options.crop.height * fullH)));

    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = sw;
    cropCanvas.height = sh;
    const cropCtx = cropCanvas.getContext('2d');
    if (cropCtx) {
      cropCtx.drawImage(rotCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
      finalCanvas = cropCanvas;
    }
  }

  const w = finalCanvas.width;
  const h = finalCanvas.height;

  if (options.grayscale || options.binarize || options.denoise || options.enhanceContrast) {
    const ctx = finalCanvas.getContext('2d');
    if (ctx) {
      const imageData = ctx.getImageData(0, 0, w, h);
      const px = imageData.data;
      let gray: Uint8ClampedArray = new Uint8ClampedArray(w * h);

      let minG = 255;
      let maxG = 0;
      for (let i = 0; i < w * h; i++) {
        const idx = i * 4;
        const lum = Math.round(0.299 * px[idx] + 0.587 * px[idx + 1] + 0.114 * px[idx + 2]);
        gray[i] = lum;
        if (lum < minG) minG = lum;
        if (lum > maxG) maxG = lum;
      }

      if (options.enhanceContrast && maxG > minG) {
        const range = maxG - minG;
        for (let i = 0; i < gray.length; i++) {
          gray[i] = Math.round(((gray[i] - minG) / range) * 255);
        }
      }

      if (options.denoise) {
        gray = applyMedianFilter3x3(gray, w, h);
      }

      if (options.binarize) {
        const threshold = computeOtsuThreshold(gray);
        for (let i = 0; i < gray.length; i++) {
          gray[i] = gray[i] >= threshold ? 255 : 0;
        }
      }

      for (let i = 0; i < w * h; i++) {
        const idx = i * 4;
        const v = gray[i];
        px[idx] = v;
        px[idx + 1] = v;
        px[idx + 2] = v;
        px[idx + 3] = 255;
      }
      ctx.putImageData(imageData, 0, 0);
    }
  }

  const mimeType = 'image/png';
  const dataUrl = finalCanvas.toDataURL(mimeType);
  const base64 = dataUrl.split(',')[1] || '';

  return { dataUrl, base64, mimeType, width: w, height: h };
}
