import { sniffFormat } from './binary';
import type { ImageFormat } from './types';

export interface DecodedImageResult {
  bitmap: ImageBitmap;
  realFormat: ImageFormat;
  originalWidth: number;
  originalHeight: number;
  width: number;
  height: number;
  downscaled: boolean;
  fileBytes: Uint8Array;
}

function mimeFromFormat(format: Exclude<ImageFormat, 'unknown'>): string {
  switch (format) {
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
  }
}

/**
 * Safely decodes an image File/Blob:
 * 1. Verifies real container format via magic bytes (ignores spoofed file extensions).
 * 2. Applies EXIF orientation during decode (`imageOrientation: 'from-image'`).
 * 3. Proportionally downscales oversized images (> maxDimension) and closes the
 *    original ImageBitmap immediately to prevent mobile Safari GPU memory exhaustion.
 */
export async function decodeImageSafe(
  file: File | Blob,
  maxDimension = 3000,
): Promise<DecodedImageResult> {
  const ab = await file.arrayBuffer();
  const fileBytes = new Uint8Array(ab);
  const realFormat = sniffFormat(fileBytes);

  if (realFormat === 'unknown') {
    throw new Error(
      '不支持的图片格式或文件已损坏（仅支持 JPG、PNG、WebP 真实图像，请勿直接修改文件后缀名）。',
    );
  }

  const normalizedBlob = new Blob([ab], {
    type: mimeFromFormat(realFormat),
  });

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(normalizedBlob, {
      imageOrientation: 'from-image',
    });
  } catch {
    throw new Error(
      '图片解码失败，文件可能已损坏或包含浏览器无法解析的数据，请更换或重新导出图片后重试。',
    );
  }

  const originalWidth = bitmap.width;
  const originalHeight = bitmap.height;

  if (originalWidth <= 0 || originalHeight <= 0) {
    bitmap.close();
    throw new Error('图片尺寸无效，无法读取有效图像内容。');
  }

  const maxSide = Math.max(originalWidth, originalHeight);
  if (maxSide > maxDimension && maxDimension > 0) {
    const scale = maxDimension / maxSide;
    const resizeWidth = Math.max(1, Math.round(originalWidth * scale));
    const resizeHeight = Math.max(1, Math.round(originalHeight * scale));

    let resized: ImageBitmap;
    try {
      resized = await createImageBitmap(bitmap, {
        resizeWidth,
        resizeHeight,
        resizeQuality: 'high',
      });
    } catch {
      throw new Error('超大图安全缩放失败，请尝试先在相册中裁剪或缩小图片后重试。');
    } finally {
      bitmap.close();
    }

    return {
      bitmap: resized,
      realFormat,
      originalWidth,
      originalHeight,
      width: resized.width,
      height: resized.height,
      downscaled: true,
      fileBytes,
    };
  }

  return {
    bitmap,
    realFormat,
    originalWidth,
    originalHeight,
    width: originalWidth,
    height: originalHeight,
    downscaled: false,
    fileBytes,
  };
}
