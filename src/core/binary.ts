import type { ActualImageMeta, ImageFormat } from './types';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function byteAt(u8: Uint8Array, index: number): number {
  return u8[index] ?? 0;
}

function readU16BE(u8: Uint8Array, offset: number): number {
  return ((byteAt(u8, offset) << 8) | byteAt(u8, offset + 1)) >>> 0;
}

function readU16LE(u8: Uint8Array, offset: number): number {
  return (byteAt(u8, offset) | (byteAt(u8, offset + 1) << 8)) >>> 0;
}

function readU24LE(u8: Uint8Array, offset: number): number {
  return (
    (byteAt(u8, offset) |
      (byteAt(u8, offset + 1) << 8) |
      (byteAt(u8, offset + 2) << 16)) >>>
    0
  );
}

function readU32BE(u8: Uint8Array, offset: number): number {
  return (
    ((byteAt(u8, offset) << 24) |
      (byteAt(u8, offset + 1) << 16) |
      (byteAt(u8, offset + 2) << 8) |
      byteAt(u8, offset + 3)) >>>
    0
  );
}

function readU32LE(u8: Uint8Array, offset: number): number {
  return (
    (byteAt(u8, offset) |
      (byteAt(u8, offset + 1) << 8) |
      (byteAt(u8, offset + 2) << 16) |
      (byteAt(u8, offset + 3) << 24)) >>>
    0
  );
}

function readAscii(u8: Uint8Array, offset: number, length: number): string {
  if (offset < 0 || offset + length > u8.length) return '';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += String.fromCharCode(byteAt(u8, offset + i));
  }
  return out;
}

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    const tableVal = CRC_TABLE[(c ^ byteAt(bytes, i)) & 0xff] ?? 0;
    c = tableVal ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function concatBytes(chunks: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const chunk of chunks) total += chunk.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function isStandaloneJpegMarker(marker: number): boolean {
  return (
    marker === 0x00 ||
    marker === 0x01 ||
    (marker >= 0xd0 && marker <= 0xd8)
  );
}

function invalidMeta(format: ImageFormat, bytes: number): ActualImageMeta {
  return {
    valid: false,
    format,
    width: null,
    height: null,
    bytes,
    dpiX: null,
    dpiY: null,
    hasAlpha: false,
    hasExif: false,
  };
}

/**
 * Sniffs the true container format from leading magic bytes rather than file extension.
 */
export function sniffFormat(u8: Uint8Array): ImageFormat {
  if (
    u8.length >= 3 &&
    u8[0] === 0xff &&
    u8[1] === 0xd8 &&
    u8[2] === 0xff
  ) {
    return 'jpeg';
  }
  if (
    u8.length >= 8 &&
    PNG_SIGNATURE.every((sigByte, idx) => u8[idx] === sigByte)
  ) {
    return 'png';
  }
  if (
    u8.length >= 12 &&
    readAscii(u8, 0, 4) === 'RIFF' &&
    readAscii(u8, 8, 4) === 'WEBP'
  ) {
    return 'webp';
  }
  return 'unknown';
}

/**
 * Parses JPEG markers (SOF0-SOF3 dimensions, APP0 JFIF DPI, APP1 Exif) safely.
 */
export function inspectJpeg(u8: Uint8Array): ActualImageMeta {
  const format = sniffFormat(u8);
  if (format !== 'jpeg') {
    return invalidMeta(format, u8.length);
  }

  let i = 2;
  let hasExif = false;
  let dpiX: number | null = null;
  let dpiY: number | null = null;
  let width: number | null = null;
  let height: number | null = null;
  let corrupt = false;

  while (i < u8.length) {
    if (u8[i] !== 0xff) {
      corrupt = true;
      break;
    }
    while (i + 1 < u8.length && u8[i + 1] === 0xff) {
      i++;
    }
    if (i + 1 >= u8.length) {
      corrupt = true;
      break;
    }

    const marker = byteAt(u8, i + 1);
    if (marker === 0xda || marker === 0xd9) {
      break;
    }
    if (isStandaloneJpegMarker(marker)) {
      i += 2;
      continue;
    }
    if (i + 4 > u8.length) {
      corrupt = true;
      break;
    }

    const len = readU16BE(u8, i + 2);
    const segEnd = i + 2 + len;
    if (len < 2 || segEnd > u8.length) {
      corrupt = true;
      break;
    }

    if (marker === 0xe1 && len >= 6) {
      if (readAscii(u8, i + 4, 4) === 'Exif') {
        hasExif = true;
      }
    } else if (marker === 0xe0 && len >= 16) {
      if (readAscii(u8, i + 4, 5) === 'JFIF\0') {
        const units = byteAt(u8, i + 11);
        const xd = readU16BE(u8, i + 12);
        const yd = readU16BE(u8, i + 14);
        if (units === 1) {
          dpiX = xd > 0 ? xd : null;
          dpiY = yd > 0 ? yd : null;
        } else if (units === 2) {
          dpiX = xd > 0 ? Math.round(xd * 2.54) : null;
          dpiY = yd > 0 ? Math.round(yd * 2.54) : null;
        }
      }
    } else if (marker >= 0xc0 && marker <= 0xc3 && len >= 7) {
      const h = readU16BE(u8, i + 5);
      const w = readU16BE(u8, i + 7);
      if (w > 0 && h > 0) {
        height = h;
        width = w;
      }
    }

    i = segEnd;
  }

  const valid =
    !corrupt && width !== null && height !== null && width > 0 && height > 0;

  return {
    valid,
    format: 'jpeg',
    width: valid ? width : null,
    height: valid ? height : null,
    bytes: u8.length,
    dpiX,
    dpiY,
    hasAlpha: false,
    hasExif,
  };
}

/**
 * Writes an APP0 JFIF segment (units=1, dpiX=dpiY=dpi) immediately after SOI,
 * replacing any existing APP0 JFIF segment.
 */
export function setJpegDpi(u8: Uint8Array, dpi: number): Uint8Array {
  if (sniffFormat(u8) !== 'jpeg') {
    throw new Error('无效的 JPEG 数据，无法写入 DPI。');
  }
  const clampedDpi = Math.max(1, Math.min(65535, Math.round(dpi)));
  const app0 = new Uint8Array([
    0xff,
    0xe0,
    0x00,
    0x10,
    0x4a,
    0x46,
    0x49,
    0x46,
    0x00, // JFIF\0
    0x01,
    0x01, // version 1.1
    0x01, // units = DPI
    (clampedDpi >> 8) & 0xff,
    clampedDpi & 0xff,
    (clampedDpi >> 8) & 0xff,
    clampedDpi & 0xff,
    0x00,
    0x00, // no thumbnail
  ]);

  const chunks: Uint8Array[] = [u8.subarray(0, 2), app0];
  let i = 2;

  while (i < u8.length) {
    if (u8[i] !== 0xff) {
      chunks.push(u8.subarray(i));
      break;
    }
    while (i + 1 < u8.length && u8[i + 1] === 0xff) {
      i++;
    }
    if (i + 1 >= u8.length) {
      chunks.push(u8.subarray(i));
      break;
    }

    const marker = byteAt(u8, i + 1);
    if (marker === 0xda || marker === 0xd9) {
      chunks.push(u8.subarray(i));
      break;
    }
    if (isStandaloneJpegMarker(marker)) {
      chunks.push(u8.subarray(i, i + 2));
      i += 2;
      continue;
    }
    if (i + 4 > u8.length) {
      chunks.push(u8.subarray(i));
      break;
    }

    const len = readU16BE(u8, i + 2);
    const segEnd = i + 2 + len;
    if (len < 2 || segEnd > u8.length) {
      chunks.push(u8.subarray(i));
      break;
    }

    const isApp0Jfif =
      marker === 0xe0 &&
      (len >= 9 ? readAscii(u8, i + 4, 5) === 'JFIF\0' : i === 2);

    if (!isApp0Jfif) {
      chunks.push(u8.subarray(i, segEnd));
    }
    i = segEnd;
  }

  return concatBytes(chunks);
}

/**
 * Strips APP1 (Exif/XMP) and APP13 (IPTC/Photoshop) metadata segments
 * while preserving SOF, SOS, EOI, JFIF, and color profiles.
 */
export function stripJpegExif(u8: Uint8Array): Uint8Array {
  if (sniffFormat(u8) !== 'jpeg') {
    throw new Error('无效的 JPEG 数据，无法清除元数据。');
  }

  const chunks: Uint8Array[] = [u8.subarray(0, 2)];
  let i = 2;

  while (i < u8.length) {
    if (u8[i] !== 0xff) {
      chunks.push(u8.subarray(i));
      break;
    }
    while (i + 1 < u8.length && u8[i + 1] === 0xff) {
      i++;
    }
    if (i + 1 >= u8.length) {
      chunks.push(u8.subarray(i));
      break;
    }

    const marker = byteAt(u8, i + 1);
    if (marker === 0xda || marker === 0xd9) {
      chunks.push(u8.subarray(i));
      break;
    }
    if (isStandaloneJpegMarker(marker)) {
      chunks.push(u8.subarray(i, i + 2));
      i += 2;
      continue;
    }
    if (i + 4 > u8.length) {
      chunks.push(u8.subarray(i));
      break;
    }

    const len = readU16BE(u8, i + 2);
    const segEnd = i + 2 + len;
    if (len < 2 || segEnd > u8.length) {
      chunks.push(u8.subarray(i));
      break;
    }

    if (marker !== 0xe1 && marker !== 0xed) {
      chunks.push(u8.subarray(i, segEnd));
    }
    i = segEnd;
  }

  return concatBytes(chunks);
}

/**
 * Parses PNG IHDR (dimensions, alpha capability) and pHYs (DPI) chunks safely.
 */
export function inspectPng(u8: Uint8Array): ActualImageMeta {
  const format = sniffFormat(u8);
  if (format !== 'png' || u8.length < 33) {
    return invalidMeta(format, u8.length);
  }

  const ihdrLen = readU32BE(u8, 8);
  if (ihdrLen !== 13 || readAscii(u8, 12, 4) !== 'IHDR') {
    return invalidMeta('png', u8.length);
  }

  const width = readU32BE(u8, 16);
  const height = readU32BE(u8, 20);
  const colorType = byteAt(u8, 25);
  const hasAlpha = colorType === 6 || colorType === 4;

  let i = 8;
  let dpiX: number | null = null;
  let dpiY: number | null = null;
  let hasExif = false;
  let truncated = false;

  while (i < u8.length) {
    if (i + 12 > u8.length) {
      truncated = true;
      break;
    }
    const len = readU32BE(u8, i);
    const chunkEnd = i + 12 + len;
    if (len > 0x7fffffff || chunkEnd > u8.length) {
      truncated = true;
      break;
    }

    const type = readAscii(u8, i + 4, 4);
    if (type === 'pHYs' && len === 9 && byteAt(u8, i + 16) === 1) {
      const ppmX = readU32BE(u8, i + 8);
      const ppmY = readU32BE(u8, i + 12);
      dpiX = ppmX > 0 ? Math.round(ppmX * 0.0254) : null;
      dpiY = ppmY > 0 ? Math.round(ppmY * 0.0254) : null;
    } else if (type === 'eXIf') {
      hasExif = true;
    }

    i = chunkEnd;
    if (type === 'IEND') {
      break;
    }
  }

  const valid = !truncated && width > 0 && height > 0;
  return {
    valid,
    format: 'png',
    width: valid ? width : null,
    height: valid ? height : null,
    bytes: u8.length,
    dpiX,
    dpiY,
    hasAlpha,
    hasExif,
  };
}

/**
 * Inserts or replaces a PNG `pHYs` chunk (meters unit, valid CRC32) right after IHDR.
 */
export function setPngDpi(u8: Uint8Array, dpi: number): Uint8Array {
  if (
    sniffFormat(u8) !== 'png' ||
    u8.length < 33 ||
    readU32BE(u8, 8) !== 13 ||
    readAscii(u8, 12, 4) !== 'IHDR'
  ) {
    throw new Error('无效的 PNG 数据，无法写入 DPI。');
  }

  const ppm = Math.max(1, Math.round(dpi / 0.0254));
  const physChunk = new Uint8Array(4 + 4 + 9 + 4);
  const dv = new DataView(physChunk.buffer);
  dv.setUint32(0, 9);
  physChunk.set([0x70, 0x48, 0x59, 0x73], 4); // pHYs
  dv.setUint32(8, ppm);
  dv.setUint32(12, ppm);
  physChunk[16] = 1; // meter
  dv.setUint32(17, crc32(physChunk.subarray(4, 17)));

  const ihdrEnd = 33;
  const chunks: Uint8Array[] = [u8.subarray(0, ihdrEnd), physChunk];

  let i = ihdrEnd;
  while (i < u8.length) {
    if (i + 12 > u8.length) {
      chunks.push(u8.subarray(i));
      break;
    }
    const len = readU32BE(u8, i);
    const chunkEnd = i + 12 + len;
    if (len > 0x7fffffff || chunkEnd > u8.length) {
      chunks.push(u8.subarray(i));
      break;
    }
    const type = readAscii(u8, i + 4, 4);
    if (type !== 'pHYs') {
      chunks.push(u8.subarray(i, chunkEnd));
    }
    i = chunkEnd;
    if (type === 'IEND') {
      if (i < u8.length) {
        chunks.push(u8.subarray(i));
      }
      break;
    }
  }

  return concatBytes(chunks);
}

function inspectWebp(u8: Uint8Array): ActualImageMeta {
  const format = sniffFormat(u8);
  if (format !== 'webp' || u8.length < 20) {
    return invalidMeta(format, u8.length);
  }

  const riffSize = readU32LE(u8, 4);
  if (riffSize < 12 || u8.length < 12 + 8) {
    return invalidMeta('webp', u8.length);
  }

  let width: number | null = null;
  let height: number | null = null;
  let hasAlpha = false;
  let hasExif = false;

  let i = 12;
  while (i + 8 <= u8.length) {
    const fourcc = readAscii(u8, i, 4);
    const chunkSize = readU32LE(u8, i + 4);
    const dataStart = i + 8;
    const paddedEnd = dataStart + chunkSize + (chunkSize & 1);
    if (dataStart + chunkSize > u8.length) {
      return invalidMeta('webp', u8.length);
    }

    if (fourcc === 'VP8X' && chunkSize >= 10 && width === null) {
      const flags = byteAt(u8, dataStart);
      hasAlpha = (flags & 0x10) !== 0;
      hasExif = (flags & 0x08) !== 0;
      width = readU24LE(u8, dataStart + 4) + 1;
      height = readU24LE(u8, dataStart + 7) + 1;
    } else if (fourcc === 'VP8 ' && chunkSize >= 10 && width === null) {
      if (
        byteAt(u8, dataStart + 3) === 0x9d &&
        byteAt(u8, dataStart + 4) === 0x01 &&
        byteAt(u8, dataStart + 5) === 0x2a
      ) {
        width = readU16LE(u8, dataStart + 6) & 0x3fff;
        height = readU16LE(u8, dataStart + 8) & 0x3fff;
      }
    } else if (fourcc === 'VP8L' && chunkSize >= 5 && width === null) {
      if (byteAt(u8, dataStart) === 0x2f) {
        const b1 = byteAt(u8, dataStart + 1);
        const b2 = byteAt(u8, dataStart + 2);
        const b3 = byteAt(u8, dataStart + 3);
        const b4 = byteAt(u8, dataStart + 4);
        width = (b1 | ((b2 & 0x3f) << 8)) + 1;
        height = (((b2 & 0xc0) >> 6) | (b3 << 2) | ((b4 & 0x0f) << 10)) + 1;
        hasAlpha = (b4 & 0x10) !== 0;
      }
    } else if (fourcc === 'EXIF') {
      hasExif = true;
    }

    i = paddedEnd;
  }

  const valid = width !== null && height !== null && width > 0 && height > 0;
  return {
    valid,
    format: 'webp',
    width: valid ? width : null,
    height: valid ? height : null,
    bytes: u8.length,
    dpiX: null,
    dpiY: null,
    hasAlpha,
    hasExif,
  };
}

/**
 * Sniffs format from magic bytes and dispatches to the format-specific binary inspector.
 */
export function inspectImageBytes(u8: Uint8Array): ActualImageMeta {
  const format = sniffFormat(u8);
  switch (format) {
    case 'jpeg':
      return inspectJpeg(u8);
    case 'png':
      return inspectPng(u8);
    case 'webp':
      return inspectWebp(u8);
    default:
      return invalidMeta('unknown', u8.length);
  }
}
