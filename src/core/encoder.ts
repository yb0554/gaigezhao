import {
  inspectImageBytes,
  setJpegDpi,
  setPngDpi,
  stripJpegExif,
} from './binary';
import type {
  ActualImageMeta,
  ConflictInfo,
  SupportedFormat,
  TargetSpec,
} from './types';

export type DimensionChoice =
  | { width: number; height: number }
  | { conflict: ConflictInfo };

export interface TargetByteRange {
  minBytes?: number;
  maxBytes?: number;
}

export interface EncodeResult {
  bytes: Uint8Array;
  quality?: number;
  conflicts: ConflictInfo[];
  actual: ActualImageMeta;
}

const ADAPTIVE_SHORT_SIDE_PX = 480;
const ADAPTIVE_MAX_SIDE_PX = 1200;
const QUALITY_MIN = 0.05;
const QUALITY_MAX = 0.99;
const QUALITY_DEFAULT = 0.95;
const QUALITY_BINARY_SEARCH_STEPS = 9;

function extensionForFormat(format: SupportedFormat): string {
  switch (format) {
    case 'jpeg':
      return '.jpg';
    case 'png':
      return '.png';
    case 'webp':
      return '.webp';
  }
}

function mimeForFormat(format: SupportedFormat): string {
  switch (format) {
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
  }
}

function capAspectPreserving(
  srcW: number,
  srcH: number,
  maxW: number,
  maxH: number,
): { width: number; height: number } {
  if (srcW <= maxW && srcH <= maxH) {
    return {
      width: Math.max(1, Math.round(srcW)),
      height: Math.max(1, Math.round(srcH)),
    };
  }
  const scale = Math.min(maxW / srcW, maxH / srcH);
  return {
    width: Math.min(maxW, Math.max(1, Math.round(srcW * scale))),
    height: Math.min(maxH, Math.max(1, Math.round(srcH * scale))),
  };
}

/**
 * Resolves output pixel dimensions against `spec`, rejecting forbidden upscales
 * or inputs smaller than minimum pixel requirements.
 */
export function chooseOutputDimensions(
  srcW: number,
  srcH: number,
  spec: TargetSpec,
): DimensionChoice {
  if (!Number.isFinite(srcW) || !Number.isFinite(srcH) || srcW <= 0 || srcH <= 0) {
    return {
      conflict: {
        code: 'below_min_pixels',
        message: '原图尺寸无效，无法计算输出分辨率。',
        srcDims: [Math.max(0, Math.round(srcW)), Math.max(0, Math.round(srcH))],
      },
    };
  }

  if (spec.exact) {
    const [targetW, targetH] = spec.exact;
    if (spec.noUpscale && (srcW < targetW || srcH < targetH)) {
      return {
        conflict: {
          code: 'upscale_forbidden',
          message: `原图尺寸 (${Math.round(srcW)}×${Math.round(srcH)}) 小于目标规格 (${targetW}×${targetH})，禁止低像素放大，请更换更高分辨率的原图。`,
          srcDims: [Math.round(srcW), Math.round(srcH)],
          requiredDims: [targetW, targetH],
        },
      };
    }
    return { width: targetW, height: targetH };
  }

  if (spec.min) {
    const [minW, minH] = spec.min;
    if (srcW < minW || srcH < minH) {
      return {
        conflict: {
          code: 'below_min_pixels',
          message: `原图尺寸 (${Math.round(srcW)}×${Math.round(srcH)}) 低于最小像素要求 (${minW}×${minH})，请更换更高分辨率的原图。`,
          srcDims: [Math.round(srcW), Math.round(srcH)],
          requiredDims: [minW, minH],
        },
      };
    }

    if (spec.max) {
      const capped = capAspectPreserving(srcW, srcH, spec.max[0], spec.max[1]);
      if (capped.width < minW || capped.height < minH) {
        return {
          conflict: {
            code: 'below_min_pixels',
            message: `按比例限制在最大尺寸 (${spec.max[0]}×${spec.max[1]}) 后 (${capped.width}×${capped.height}) 低于最小像素要求 (${minW}×${minH})，请先调整裁剪比例。`,
            srcDims: [capped.width, capped.height],
            requiredDims: [minW, minH],
          },
        };
      }
      return capped;
    }

    return {
      width: Math.round(srcW),
      height: Math.round(srcH),
    };
  }

  if (spec.max) {
    return capAspectPreserving(srcW, srcH, spec.max[0], spec.max[1]);
  }

  return {
    width: Math.max(1, Math.round(srcW)),
    height: Math.max(1, Math.round(srcH)),
  };
}

/**
 * Generates up to 3 candidate `[width, height]` scales for specs that define
 * minimum pixel dimensions alongside a minimum file byte size (e.g. NCRE),
 * starting near 480px short side (or spec.min) up to source size capped at 1200px.
 */
export function getAdaptiveCandidateSizes(
  srcW: number,
  srcH: number,
  spec: TargetSpec,
): Array<[number, number]> {
  if (srcW <= 0 || srcH <= 0) return [];

  const minW = spec.min?.[0] ?? 1;
  const minH = spec.min?.[1] ?? 1;
  if (srcW < minW || srcH < minH) return [];

  const maxW = spec.max?.[0] ?? Number.POSITIVE_INFINITY;
  const maxH = spec.max?.[1] ?? Number.POSITIVE_INFINITY;

  const minScale = Math.max(minW / srcW, minH / srcH);
  let topScale = Math.min(1, maxW / srcW, maxH / srcH);
  const srcMaxSide = Math.max(srcW, srcH);
  if (srcMaxSide > ADAPTIVE_MAX_SIDE_PX) {
    topScale = Math.min(topScale, ADAPTIVE_MAX_SIDE_PX / srcMaxSide);
  }
  if (topScale < minScale) {
    topScale = Math.min(1, maxW / srcW, maxH / srcH);
    if (topScale < minScale) return [];
  }

  const srcShortSide = Math.min(srcW, srcH);
  const preferredStartScale = ADAPTIVE_SHORT_SIDE_PX / srcShortSide;
  const startScale = Math.min(topScale, Math.max(minScale, preferredStartScale));
  const midScale = (startScale + topScale) / 2;

  const candidateScales = [startScale, midScale, topScale];
  const seen = new Set<string>();
  const sizes: Array<[number, number]> = [];

  for (const scale of candidateScales) {
    let w = Math.max(minW, Math.round(srcW * scale));
    let h = Math.max(minH, Math.round(srcH * scale));
    w = Math.min(w, Math.floor(srcW), Number.isFinite(maxW) ? maxW : w);
    h = Math.min(h, Math.floor(srcH), Number.isFinite(maxH) ? maxH : h);
    if (w < minW || h < minH) continue;

    const key = `${w}x${h}`;
    if (!seen.has(key)) {
      seen.add(key);
      sizes.push([w, h]);
    }
  }

  return sizes;
}

function unitMultiplier(unit: string, isUpperBound: boolean): number {
  const normalized = unit.toUpperCase();
  if (normalized === 'M' || normalized === 'MB') {
    return isUpperBound ? 1000 * 1000 : 1024 * 1024;
  }
  if (normalized === 'K' || normalized === 'KB') {
    return isUpperBound ? 1000 : 1024;
  }
  return 1;
}

/**
 * Resolves byte bounds from `spec.minBytes` / `spec.maxBytes`, falling back to
 * conservative parsing of `spec.bytesRaw` (`min * 1024`, `max * 1000` for KB).
 */
export function resolveTargetBytes(spec: TargetSpec): TargetByteRange {
  const result: TargetByteRange = {};

  if (spec.minBytes !== undefined && Number.isFinite(spec.minBytes) && spec.minBytes > 0) {
    result.minBytes = Math.round(spec.minBytes);
  }
  if (spec.maxBytes !== undefined && Number.isFinite(spec.maxBytes) && spec.maxBytes > 0) {
    result.maxBytes = Math.round(spec.maxBytes);
  }
  if (result.minBytes !== undefined || result.maxBytes !== undefined) {
    return result;
  }

  const raw = spec.bytesRaw?.trim();
  if (!raw) return result;

  const rangeMatch = raw.match(
    /(\d+(?:\.\d+)?)\s*(KB|MB|K|M|B)?\s*[-–~至到]\s*(\d+(?:\.\d+)?)\s*(KB|MB|K|M|B)?/i,
  );
  if (rangeMatch) {
    const minNum = Number(rangeMatch[1]);
    const maxNum = Number(rangeMatch[3]);
    const maxUnit = rangeMatch[4] ?? rangeMatch[2] ?? 'KB';
    const minUnit = rangeMatch[2] ?? maxUnit;
    if (Number.isFinite(minNum) && minNum > 0) {
      result.minBytes = Math.round(minNum * unitMultiplier(minUnit, false));
    }
    if (Number.isFinite(maxNum) && maxNum > 0) {
      result.maxBytes = Math.round(maxNum * unitMultiplier(maxUnit, true));
    }
    return result;
  }

  const upperMatch = raw.match(
    /(?:<=|≤|<|不超过|小于|以内)\s*(\d+(?:\.\d+)?)\s*(KB|MB|K|M|B)?/i,
  );
  if (upperMatch) {
    const val = Number(upperMatch[1]);
    const unit = upperMatch[2] ?? 'KB';
    if (Number.isFinite(val) && val > 0) {
      result.maxBytes = Math.round(val * unitMultiplier(unit, true));
    }
    return result;
  }

  const lowerMatch = raw.match(
    /(?:>=|≥|>|不少于|不小于|大于|以上)\s*(\d+(?:\.\d+)?)\s*(KB|MB|K|M|B)?/i,
  );
  if (lowerMatch) {
    const val = Number(lowerMatch[1]);
    const unit = lowerMatch[2] ?? 'KB';
    if (Number.isFinite(val) && val > 0) {
      result.minBytes = Math.round(val * unitMultiplier(unit, false));
    }
    return result;
  }

  return result;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error(`浏览器无法将画布导出为 ${mimeType} 格式。`));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality,
    );
  });
}

async function encodeSinglePass(
  canvas: HTMLCanvasElement,
  format: SupportedFormat,
  targetDpi: number | undefined,
  quality?: number,
): Promise<Uint8Array> {
  const blob = await canvasToBlob(canvas, mimeForFormat(format), quality);
  let u8: Uint8Array = new Uint8Array(await blob.arrayBuffer());

  if (format === 'jpeg') {
    u8 = stripJpegExif(u8);
    if (targetDpi !== undefined && targetDpi > 0) {
      u8 = setJpegDpi(u8, targetDpi);
    }
  } else if (format === 'png') {
    if (targetDpi !== undefined && targetDpi > 0) {
      u8 = setPngDpi(u8, targetDpi);
    }
  }

  return u8;
}

/**
 * Encodes a rendered canvas into the target format, injecting DPI headers,
 * stripping EXIF metadata, binary-searching quality for JPEG/WebP byte bounds,
 * and re-reading final exported bytes with `inspectImageBytes`.
 */
export async function encodeCanvasToSpec(
  canvas: HTMLCanvasElement,
  spec: TargetSpec,
): Promise<EncodeResult> {
  const targetDpi = spec.dpi ?? spec.minDpi;
  const { minBytes, maxBytes } = resolveTargetBytes(spec);
  const conflicts: ConflictInfo[] = [];

  if (spec.format === 'png') {
    const bytes = await encodeSinglePass(canvas, 'png', targetDpi);
    const actual = inspectImageBytes(bytes);

    if (minBytes !== undefined && actual.bytes < minBytes) {
      conflicts.push({
        code: 'png_below_min_bytes',
        message: `PNG 导出体积 (${actual.bytes} B) 低于最小要求 (${minBytes} B)。`,
        closestBytes: actual.bytes,
        requiredMinBytes: minBytes,
        requiredMaxBytes: maxBytes,
      });
    }
    if (maxBytes !== undefined && actual.bytes > maxBytes) {
      conflicts.push({
        code: 'png_above_max_bytes',
        message: `PNG 导出体积 (${actual.bytes} B) 超过最大限制 (${maxBytes} B)。`,
        closestBytes: actual.bytes,
        requiredMinBytes: minBytes,
        requiredMaxBytes: maxBytes,
      });
    }

    return {
      bytes,
      quality: undefined,
      conflicts,
      actual,
    };
  }

  // Lossy path: JPEG / WebP
  if (minBytes === undefined && maxBytes === undefined) {
    const bytes = await encodeSinglePass(
      canvas,
      spec.format,
      targetDpi,
      QUALITY_DEFAULT,
    );
    const inspected = inspectImageBytes(bytes);
    return {
      bytes,
      quality: QUALITY_DEFAULT,
      conflicts,
      actual: { ...inspected, quality: QUALITY_DEFAULT },
    };
  }

  if (minBytes !== undefined && maxBytes !== undefined && minBytes > maxBytes) {
    const bytes = await encodeSinglePass(
      canvas,
      spec.format,
      targetDpi,
      QUALITY_DEFAULT,
    );
    const inspected = inspectImageBytes(bytes);
    conflicts.push({
      code: 'invalid_byte_range',
      message: `规则字节下限 (${minBytes} B) 大于上限 (${maxBytes} B)，无法满足。`,
      closestBytes: inspected.bytes,
      requiredMinBytes: minBytes,
      requiredMaxBytes: maxBytes,
    });
    return {
      bytes,
      quality: QUALITY_DEFAULT,
      conflicts,
      actual: { ...inspected, quality: QUALITY_DEFAULT },
    };
  }

  const highBytes = await encodeSinglePass(
    canvas,
    spec.format,
    targetDpi,
    QUALITY_MAX,
  );
  if (minBytes !== undefined && highBytes.length < minBytes) {
    const inspected = inspectImageBytes(highBytes);
    conflicts.push({
      code: 'below_min_even_at_q99',
      message: `即使在最高画质 (q=${QUALITY_MAX}) 下，文件体积 (${highBytes.length} B) 仍低于最小要求 (${minBytes} B)。`,
      closestBytes: highBytes.length,
      requiredMinBytes: minBytes,
      requiredMaxBytes: maxBytes,
    });
    return {
      bytes: highBytes,
      quality: QUALITY_MAX,
      conflicts,
      actual: { ...inspected, quality: QUALITY_MAX },
    };
  }

  if (maxBytes === undefined || highBytes.length <= maxBytes) {
    const inspected = inspectImageBytes(highBytes);
    return {
      bytes: highBytes,
      quality: QUALITY_MAX,
      conflicts,
      actual: { ...inspected, quality: QUALITY_MAX },
    };
  }

  const lowBytes = await encodeSinglePass(
    canvas,
    spec.format,
    targetDpi,
    QUALITY_MIN,
  );
  if (lowBytes.length > maxBytes) {
    const inspected = inspectImageBytes(lowBytes);
    conflicts.push({
      code: 'above_max_even_at_q05',
      message: `即使在最低画质 (q=${QUALITY_MIN}) 下，文件体积 (${lowBytes.length} B) 仍超过最大限制 (${maxBytes} B)。`,
      closestBytes: lowBytes.length,
      requiredMinBytes: minBytes,
      requiredMaxBytes: maxBytes,
    });
    return {
      bytes: lowBytes,
      quality: QUALITY_MIN,
      conflicts,
      actual: { ...inspected, quality: QUALITY_MIN },
    };
  }

  let lo = QUALITY_MIN;
  let hi = QUALITY_MAX;
  let bestBytes = lowBytes;
  let bestQuality = QUALITY_MIN;

  for (let step = 0; step < QUALITY_BINARY_SEARCH_STEPS; step++) {
    const mid = (lo + hi) / 2;
    const midBytes = await encodeSinglePass(canvas, spec.format, targetDpi, mid);
    if (midBytes.length <= maxBytes) {
      bestBytes = midBytes;
      bestQuality = mid;
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const roundedQuality = Number(bestQuality.toFixed(3));
  const inspected = inspectImageBytes(bestBytes);

  if (minBytes !== undefined && inspected.bytes < minBytes) {
    conflicts.push({
      code: 'bytes_range_missed',
      message: `未能找到同时满足 [${minBytes} B, ${maxBytes} B] 的压缩质量，最接近体积为 ${inspected.bytes} B。`,
      closestBytes: inspected.bytes,
      requiredMinBytes: minBytes,
      requiredMaxBytes: maxBytes,
    });
  }

  return {
    bytes: bestBytes,
    quality: roundedQuality,
    conflicts,
    actual: { ...inspected, quality: roundedQuality },
  };
}

function sanitizeFilenameSegment(value: string): string {
  return value.replace(/[\/\\:*?"<>|\x00-\x1f]/g, '').trim();
}

/**
 * Renders an export filename from a `{key}` template, stripping unsafe path
 * characters and enforcing the extension matching `format`.
 */
export function renderFilename(
  pattern: string | undefined,
  vars: Record<string, string> | undefined,
  format: SupportedFormat,
  fallbackBase = 'gaigezhao',
): string {
  const ext = extensionForFormat(format);
  const safeFallback = sanitizeFilenameSegment(fallbackBase).replace(
    /\.(jpe?g|png|webp)$/i,
    '',
  ) || 'gaigezhao';

  if (!pattern || !pattern.trim()) {
    return `${safeFallback}${ext}`;
  }

  const replaced = pattern.replace(/\{([^{}]+)\}/g, (_match, rawKey: string) => {
    const key = rawKey.trim();
    const rawVal = vars?.[key] ?? '';
    return sanitizeFilenameSegment(rawVal);
  });

  const withoutExt = replaced.trim().replace(/\.(jpe?g|png|webp)$/i, '');
  const sanitizedBase = sanitizeFilenameSegment(withoutExt);

  if (!sanitizedBase || sanitizedBase.replace(/[-_.\s]+/g, '') === '') {
    return `${safeFallback}${ext}`;
  }

  return `${sanitizedBase}${ext}`;
}
