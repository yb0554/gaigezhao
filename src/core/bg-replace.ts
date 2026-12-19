import type { BgPreset, BgReport } from './types';

export interface PixelBuffer {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export const BG_PRESET_RGB: Record<BgPreset, [number, number, number]> = {
  white: [255, 255, 255],
  blue: [67, 142, 219],
  red: [255, 0, 0],
};

export interface BgUniformityResult {
  isUniform: boolean;
  borderMaxDev: number;
  detectedBgRgb: [number, number, number];
}

interface InternalBorderStats extends BgUniformityResult {
  meanRgb: [number, number, number];
}

const UNIFORM_MAX_DEV_THRESHOLD = 35;
const DEFAULT_TOLERANCE = 36;
const FEATHER_RANGE = 26;

function assertValidBuffer(img: PixelBuffer): void {
  const expectedLength = img.width * img.height * 4;
  if (img.data.length < expectedLength) {
    throw new Error(
      `Invalid PixelBuffer: expected at least ${expectedLength} bytes, got ${img.data.length}.`,
    );
  }
}

function sampleBorderStats(img: PixelBuffer): InternalBorderStats {
  const { width, height, data } = img;
  if (width <= 0 || height <= 0) {
    return {
      isUniform: false,
      borderMaxDev: 0,
      detectedBgRgb: [0, 0, 0],
      meanRgb: [0, 0, 0],
    };
  }

  assertValidBuffer(img);

  const samples: Array<[number, number, number]> = [];
  const pushSample = (x: number, y: number): void => {
    const i = (y * width + x) * 4;
    samples.push([data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0]);
  };

  // Sample top edge and upper-left / upper-right edges (avoid bottom edge shoulders).
  const topY = height > 4 ? 2 : 0;
  const xStart = width > 4 ? 2 : 0;
  const xEnd = width > 4 ? width - 2 : width;
  const xStep = Math.max(1, Math.floor(width / 20));
  for (let x = xStart; x < xEnd; x += xStep) {
    pushSample(x, topY);
  }

  const yStart = height > 4 ? 2 : 0;
  const yEnd = Math.max(yStart + 1, Math.floor(height * 0.5));
  const yStep = Math.max(1, Math.floor(height / 20));
  const leftX = width > 4 ? 2 : 0;
  const rightX = width > 4 ? width - 3 : width - 1;
  for (let y = yStart; y < yEnd; y += yStep) {
    pushSample(leftX, y);
    if (rightX !== leftX) {
      pushSample(rightX, y);
    }
  }

  if (samples.length === 0) {
    pushSample(0, 0);
  }

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  for (const [r, g, b] of samples) {
    sumR += r;
    sumG += g;
    sumB += b;
  }

  const count = samples.length;
  const meanR = sumR / count;
  const meanG = sumG / count;
  const meanB = sumB / count;

  let maxDev = 0;
  for (const [r, g, b] of samples) {
    const dist = Math.hypot(r - meanR, g - meanG, b - meanB);
    if (dist > maxDev) {
      maxDev = dist;
    }
  }

  return {
    isUniform: maxDev < UNIFORM_MAX_DEV_THRESHOLD,
    borderMaxDev: Number(maxDev.toFixed(1)),
    detectedBgRgb: [Math.round(meanR), Math.round(meanG), Math.round(meanB)],
    meanRgb: [meanR, meanG, meanB],
  };
}

/**
 * Samples top and upper-side border pixels to estimate background color and uniformity.
 */
export function analyzeBackgroundUniformity(img: PixelBuffer): BgUniformityResult {
  const { isUniform, borderMaxDev, detectedBgRgb } = sampleBorderStats(img);
  return { isUniform, borderMaxDev, detectedBgRgb };
}

/**
 * Replaces a solid-color background using 4-neighbor BFS flood-fill from image borders
 * with soft edge feathering. Returns a new buffer without mutating the input.
 */
export function replaceSolidBackground(
  img: PixelBuffer,
  targetRgb: [number, number, number],
  tolerance = DEFAULT_TOLERANCE,
): { data: Uint8ClampedArray; width: number; height: number; report: BgReport } {
  const { width, height, data } = img;
  if (width <= 0 || height <= 0) {
    return {
      data: new Uint8ClampedArray(data),
      width,
      height,
      report: {
        isUniform: false,
        borderMaxDev: 0,
        detectedBgRgb: [0, 0, 0],
        replacedRatio: 0,
      },
    };
  }

  assertValidBuffer(img);

  const stats = sampleBorderStats(img);
  const [meanR, meanG, meanB] = stats.meanRgb;
  const tolHard = Number.isFinite(tolerance) ? Math.max(0, tolerance) : DEFAULT_TOLERANCE;
  const tolSoft = tolHard + FEATHER_RANGE;

  const pixelCount = width * height;
  const visited = new Uint8Array(pixelCount);
  const bgMask = new Float32Array(pixelCount);
  const queue = new Int32Array(pixelCount);
  let head = 0;
  let tail = 0;

  const tryPush = (x: number, y: number): void => {
    const p = y * width + x;
    if ((visited[p] ?? 0) !== 0) return;

    const i = p * 4;
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    const dist = Math.hypot(r - meanR, g - meanG, b - meanB);

    if (dist <= tolSoft) {
      visited[p] = 1;
      if (dist <= tolHard) {
        bgMask[p] = 1.0;
        queue[tail++] = p;
      } else {
        bgMask[p] = (tolSoft - dist) / FEATHER_RANGE;
      }
    }
  };

  for (let x = 0; x < width; x++) {
    tryPush(x, 0);
    if (height > 1) {
      tryPush(x, height - 1);
    }
  }
  for (let y = 1; y < height - 1; y++) {
    tryPush(0, y);
    if (width > 1) {
      tryPush(width - 1, y);
    }
  }

  while (head < tail) {
    const p = queue[head++] ?? 0;
    const x = p % width;
    const y = (p - x) / width;
    if (x > 0) tryPush(x - 1, y);
    if (x + 1 < width) tryPush(x + 1, y);
    if (y > 0) tryPush(x, y - 1);
    if (y + 1 < height) tryPush(x, y + 1);
  }

  const out = new Uint8ClampedArray(data);
  const [tr, tg, tb] = targetRgb;
  let replaced = 0;

  for (let p = 0; p < pixelCount; p++) {
    const m = bgMask[p] ?? 0;
    if (m > 0) {
      replaced++;
      const i = p * 4;
      const r = out[i] ?? 0;
      const g = out[i + 1] ?? 0;
      const b = out[i + 2] ?? 0;
      out[i] = Math.round(r * (1 - m) + tr * m);
      out[i + 1] = Math.round(g * (1 - m) + tg * m);
      out[i + 2] = Math.round(b * (1 - m) + tb * m);
    }
  }

  return {
    data: out,
    width,
    height,
    report: {
      isUniform: stats.isUniform,
      borderMaxDev: stats.borderMaxDev,
      detectedBgRgb: stats.detectedBgRgb,
      replacedRatio: Number((replaced / pixelCount).toFixed(3)),
    },
  };
}
