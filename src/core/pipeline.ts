import { replaceSolidBackground } from './bg-replace';
import { checkResultAgainstSpec } from './checker';
import { decodeImageSafe } from './decode';
import {
  chooseOutputDimensions,
  encodeCanvasToSpec,
  getAdaptiveCandidateSizes,
  renderFilename,
  resolveTargetBytes,
  type EncodeResult,
} from './encoder';
import type {
  BgReplaceOption,
  BgReport,
  CropRect,
  ProcessResult,
  SupportedFormat,
  TargetSpec,
} from './types';

export interface ProcessPhotoOptions {
  file: File | Blob;
  spec: TargetSpec;
  crop?: CropRect;
  bgOption?: BgReplaceOption;
  filenameVars?: Record<string, string>;
  maxDimension?: number;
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

function resolveTargetAspect(
  srcW: number,
  srcH: number,
  spec: TargetSpec,
): number {
  if (spec.exact) {
    return spec.exact[0] / spec.exact[1];
  }
  if (spec.min) {
    return spec.min[0] / spec.min[1];
  }
  if (spec.max) {
    return spec.max[0] / spec.max[1];
  }
  return srcW / srcH;
}

function computeCenteredCrop(
  srcW: number,
  srcH: number,
  targetAspect: number,
): CropRect {
  const srcAspect = srcW / srcH;
  if (Math.abs(srcAspect - targetAspect) < 1e-6) {
    return { x: 0, y: 0, width: srcW, height: srcH };
  }

  if (srcAspect > targetAspect) {
    const width = Math.max(1, Math.min(srcW, Math.round(srcH * targetAspect)));
    const x = Math.max(0, Math.floor((srcW - width) / 2));
    return { x, y: 0, width, height: srcH };
  }

  const height = Math.max(1, Math.min(srcH, Math.round(srcW / targetAspect)));
  const y = Math.max(0, Math.floor((srcH - height) / 2));
  return { x: 0, y, width: srcW, height };
}

function clampCropRect(crop: CropRect, maxW: number, maxH: number): CropRect {
  const x = Math.max(0, Math.min(maxW - 1, Math.round(crop.x)));
  const y = Math.max(0, Math.min(maxH - 1, Math.round(crop.y)));
  const width = Math.max(1, Math.min(maxW - x, Math.round(crop.width)));
  const height = Math.max(1, Math.min(maxH - y, Math.round(crop.height)));
  return { x, y, width, height };
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
  if (typeof document === 'undefined') {
    throw new Error('当前运行环境缺少浏览器 Canvas DOM 支持，无法渲染图像。');
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function renderToCanvas(
  bitmap: ImageBitmap,
  crop: CropRect,
  outW: number,
  outH: number,
  spec: TargetSpec,
  bgOption?: BgReplaceOption,
): { canvas: HTMLCanvasElement; bgReport?: BgReport } {
  const canvas = createCanvas(outW, outH);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('无法初始化 2D Canvas 绘图上下文。');
  }

  if (spec.format === 'jpeg') {
    ctx.fillStyle = spec.flattenBg || '#FFFFFF';
    ctx.fillRect(0, 0, outW, outH);
  } else if (spec.flattenBg && !spec.requireAlpha) {
    ctx.fillStyle = spec.flattenBg;
    ctx.fillRect(0, 0, outW, outH);
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    bitmap,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    0,
    0,
    outW,
    outH,
  );

  let bgReport: BgReport | undefined;
  if (bgOption?.enabled) {
    const imgData = ctx.getImageData(0, 0, outW, outH);
    const replaced = replaceSolidBackground(
      { data: imgData.data, width: outW, height: outH },
      bgOption.targetRgb,
      bgOption.tolerance,
    );
    imgData.data.set(replaced.data);
    ctx.putImageData(imgData, 0, 0);
    bgReport = replaced.report;
  }

  return { canvas, bgReport };
}

/**
 * End-to-end local photo processing pipeline:
 * decode safely -> resolve crop & dimensions -> render & optional solid bg replacement ->
 * encode with DPI/EXIF stripping & binary byte-range search -> re-read & verify checks.
 */
export async function processPhotoFile(
  options: ProcessPhotoOptions,
): Promise<ProcessResult> {
  const { file, spec, crop, bgOption, filenameVars, maxDimension } = options;
  const baseFromFile =
    'name' in file && typeof file.name === 'string' && file.name.trim()
      ? file.name.replace(/\.[^.]+$/, '')
      : 'photo';
  const dimSuffix = spec.exact
    ? `${spec.exact[0]}x${spec.exact[1]}`
    : spec.min
      ? `${spec.min[0]}x${spec.min[1]}`
      : '';
  const fallbackBase = dimSuffix ? `${baseFromFile}_${dimSuffix}` : baseFromFile;
  const filename = renderFilename(
    spec.filenamePattern,
    filenameVars,
    spec.format,
    fallbackBase,
  );

  const decoded = await decodeImageSafe(file, maxDimension);

  try {
    const activeCrop = crop
      ? clampCropRect(crop, decoded.width, decoded.height)
      : computeCenteredCrop(
          decoded.width,
          decoded.height,
          resolveTargetAspect(decoded.width, decoded.height, spec),
        );

    const dimChoice = chooseOutputDimensions(
      activeCrop.width,
      activeCrop.height,
      spec,
    );

    if ('conflict' in dimChoice) {
      const conflicts = [dimChoice.conflict];
      const checks = checkResultAgainstSpec(undefined, spec, conflicts);
      return {
        ok: false,
        filename,
        checks,
        conflicts,
      };
    }

    const { minBytes } = resolveTargetBytes(spec);
    let candidateSizes: Array<[number, number]> = [
      [dimChoice.width, dimChoice.height],
    ];
    if (!spec.exact && spec.min && minBytes !== undefined) {
      const adaptive = getAdaptiveCandidateSizes(
        activeCrop.width,
        activeCrop.height,
        spec,
      );
      if (adaptive.length > 0) {
        candidateSizes = adaptive;
      }
    }

    let chosenEncode: EncodeResult | undefined;
    let chosenBgReport: BgReport | undefined;

    for (const [outW, outH] of candidateSizes) {
      const { canvas, bgReport } = renderToCanvas(
        decoded.bitmap,
        activeCrop,
        outW,
        outH,
        spec,
        bgOption,
      );
      const encoded = await encodeCanvasToSpec(canvas, spec);
      chosenEncode = encoded;
      chosenBgReport = bgReport;

      if (encoded.conflicts.length === 0) {
        break;
      }

      const exceededUpperBound = encoded.conflicts.some(
        (c) =>
          c.code === 'above_max_even_at_q05' ||
          c.code === 'png_above_max_bytes',
      );
      if (exceededUpperBound) {
        break;
      }
    }

    if (!chosenEncode) {
      throw new Error('未能生成有效的导出图像。');
    }

    const checks = checkResultAgainstSpec(
      chosenEncode.actual,
      spec,
      chosenEncode.conflicts,
      chosenBgReport,
    );
    const ok =
      chosenEncode.conflicts.length === 0 &&
      checks
        .filter((c) => c.level === 'H')
        .every((c) => c.status === 'pass');

    const blob = new Blob([new Uint8Array(chosenEncode.bytes)], {
      type: mimeForFormat(spec.format),
    });

    return {
      ok,
      blob,
      bytes: chosenEncode.bytes,
      filename,
      actual: chosenEncode.actual,
      checks,
      conflicts: chosenEncode.conflicts,
      bgReport: chosenBgReport,
    };
  } finally {
    decoded.bitmap.close();
  }
}
