import { describe, expect, it } from 'vitest';
import {
  inspectImageBytes,
  inspectJpeg,
  inspectPng,
  setJpegDpi,
  setPngDpi,
  sniffFormat,
  stripJpegExif,
} from '../src/core/binary';

function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function makeApp0Jfif(units: number, xDensity: number, yDensity: number): Uint8Array {
  return new Uint8Array([
    0xff,
    0xe0,
    0x00,
    0x10,
    0x4a,
    0x46,
    0x49,
    0x46,
    0x00,
    0x01,
    0x01,
    units & 0xff,
    (xDensity >> 8) & 0xff,
    xDensity & 0xff,
    (yDensity >> 8) & 0xff,
    yDensity & 0xff,
    0x00,
    0x00,
  ]);
}

function makeApp1Exif(): Uint8Array {
  // Minimal APP1 segment carrying 'Exif\0\0' header + dummy TIFF bytes
  return new Uint8Array([
    0xff, 0xe1, 0x00, 0x0e,
    0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00,
  ]);
}

function makeApp13Iptc(): Uint8Array {
  return new Uint8Array([
    0xff, 0xed, 0x00, 0x08,
    0x50, 0x68, 0x6f, 0x74, 0x6f, 0x73,
  ]);
}

function makeSof0(width: number, height: number): Uint8Array {
  return new Uint8Array([
    0xff,
    0xc0,
    0x00,
    0x0b,
    0x08,
    (height >> 8) & 0xff,
    height & 0xff,
    (width >> 8) & 0xff,
    width & 0xff,
    0x01,
    0x01,
    0x11,
    0x00,
  ]);
}

function makeMinimalJpeg(options: {
  width: number;
  height: number;
  app0?: Uint8Array;
  app1?: Uint8Array;
  app13?: Uint8Array;
}): Uint8Array {
  const soi = new Uint8Array([0xff, 0xd8]);
  const sof0 = makeSof0(options.width, options.height);
  const sosAndEoi = new Uint8Array([
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00,
    0x00,
    0xff, 0xd9,
  ]);
  const parts: Uint8Array[] = [soi];
  if (options.app0) parts.push(options.app0);
  if (options.app1) parts.push(options.app1);
  if (options.app13) parts.push(options.app13);
  parts.push(sof0, sosAndEoi);
  return concat(...parts);
}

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

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = (CRC_TABLE[(c ^ (bytes[i] ?? 0)) & 0xff] ?? 0) ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);
  dv.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
  return chunk;
}

function makeMinimalPng(options: {
  width: number;
  height: number;
  colorType: number;
  physDpi?: number;
}): Uint8Array {
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdrData = new Uint8Array(13);
  const dv = new DataView(ihdrData.buffer);
  dv.setUint32(0, options.width);
  dv.setUint32(4, options.height);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = options.colorType;
  const ihdr = makePngChunk('IHDR', ihdrData);

  const parts: Uint8Array[] = [sig, ihdr];
  if (options.physDpi !== undefined) {
    const ppm = Math.round(options.physDpi / 0.0254);
    const physData = new Uint8Array(9);
    const pdv = new DataView(physData.buffer);
    pdv.setUint32(0, ppm);
    pdv.setUint32(4, ppm);
    physData[8] = 1;
    parts.push(makePngChunk('pHYs', physData));
  }

  parts.push(makePngChunk('IDAT', new Uint8Array([0x78, 0x9c, 0x03, 0x00, 0x00, 0x00, 0x00, 0x01])));
  parts.push(makePngChunk('IEND', new Uint8Array(0)));
  return concat(...parts);
}

function makeMinimalWebpVp8x(width: number, height: number, hasAlpha = false): Uint8Array {
  const buf = new Uint8Array(30);
  const dv = new DataView(buf.buffer);
  buf.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  dv.setUint32(4, 22, true);
  buf.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  buf.set([0x56, 0x50, 0x38, 0x58], 12); // VP8X
  dv.setUint32(16, 10, true);
  buf[20] = hasAlpha ? 0x10 : 0x00;
  const w = width - 1;
  const h = height - 1;
  buf[24] = w & 0xff;
  buf[25] = (w >> 8) & 0xff;
  buf[26] = (w >> 16) & 0xff;
  buf[27] = h & 0xff;
  buf[28] = (h >> 8) & 0xff;
  buf[29] = (h >> 16) & 0xff;
  return buf;
}

function countChunkOccurrences(u8: Uint8Array, targetType: string): number {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let i = 8;
  let count = 0;
  while (i + 12 <= u8.length) {
    const len = dv.getUint32(i);
    const type = String.fromCharCode(
      u8[i + 4] ?? 0,
      u8[i + 5] ?? 0,
      u8[i + 6] ?? 0,
      u8[i + 7] ?? 0,
    );
    if (type === targetType) count++;
    i += 12 + len;
    if (type === 'IEND') break;
  }
  return count;
}

describe('binary.ts - magic-byte sniffing', () => {
  it('identifies JPEG, PNG, and WebP correctly', () => {
    const jpeg = makeMinimalJpeg({ width: 295, height: 413 });
    const png = makeMinimalPng({ width: 295, height: 413, colorType: 2 });
    const webp = makeMinimalWebpVp8x(295, 413, true);

    expect(sniffFormat(jpeg)).toBe('jpeg');
    expect(sniffFormat(png)).toBe('png');
    expect(sniffFormat(webp)).toBe('webp');
  });

  it('detects real PNG magic bytes even if filename claims .jpg (extension spoofing)', () => {
    const fakeJpgBytes = makeMinimalPng({ width: 358, height: 441, colorType: 6 });
    expect(sniffFormat(fakeJpgBytes)).toBe('png');
    expect(inspectJpeg(fakeJpgBytes).valid).toBe(false);
    expect(inspectImageBytes(fakeJpgBytes)).toMatchObject({
      valid: true,
      format: 'png',
      width: 358,
      height: 441,
      hasAlpha: true,
    });
  });

  it('returns unknown for empty or truncated headers', () => {
    expect(sniffFormat(new Uint8Array(0))).toBe('unknown');
    expect(sniffFormat(new Uint8Array([0xff, 0xd8]))).toBe('unknown');
    expect(sniffFormat(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe('unknown');
    expect(sniffFormat(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0]))).toBe(
      'unknown',
    );
  });
});

describe('binary.ts - JPEG DPI & EXIF handling', () => {
  it.each([96, 300, 350])(
    'roundtrips %i DPI when JPEG has no initial APP0',
    (dpi) => {
      const src = makeMinimalJpeg({ width: 295, height: 413 });
      expect(inspectJpeg(src).dpiX).toBeNull();

      const updated = setJpegDpi(src, dpi);
      const meta = inspectJpeg(updated);
      expect(meta).toMatchObject({
        valid: true,
        format: 'jpeg',
        width: 295,
        height: 413,
        dpiX: dpi,
        dpiY: dpi,
        hasAlpha: false,
        hasExif: false,
      });
    },
  );

  it.each([96, 300, 350])(
    'roundtrips %i DPI when JPEG already has an APP0 JFIF segment',
    (dpi) => {
      const src = makeMinimalJpeg({
        width: 413,
        height: 579,
        app0: makeApp0Jfif(1, 72, 72),
      });
      expect(inspectJpeg(src).dpiX).toBe(72);

      const updated = setJpegDpi(src, dpi);
      const meta = inspectJpeg(updated);
      expect(meta).toMatchObject({
        valid: true,
        format: 'jpeg',
        width: 413,
        height: 579,
        dpiX: dpi,
        dpiY: dpi,
      });
    },
  );

  it('converts APP0 JFIF units=2 (pixels/cm) to DPI accurately', () => {
    const src = makeMinimalJpeg({
      width: 200,
      height: 300,
      app0: makeApp0Jfif(2, 118, 118),
    });
    const meta = inspectJpeg(src);
    expect(meta.valid).toBe(true);
    expect(meta.dpiX).toBe(300);
    expect(meta.dpiY).toBe(300);
  });

  it('strips APP1 Exif and APP13 segments while keeping dimensions and DPI intact', () => {
    const src = makeMinimalJpeg({
      width: 358,
      height: 441,
      app0: makeApp0Jfif(1, 300, 300),
      app1: makeApp1Exif(),
      app13: makeApp13Iptc(),
    });
    expect(inspectJpeg(src).hasExif).toBe(true);

    const stripped = stripJpegExif(src);
    const meta = inspectJpeg(stripped);
    expect(meta).toMatchObject({
      valid: true,
      format: 'jpeg',
      width: 358,
      height: 441,
      dpiX: 300,
      dpiY: 300,
      hasExif: false,
    });
    expect(stripped.length).toBeLessThan(src.length);
  });
});

describe('binary.ts - PNG DPI & alpha handling', () => {
  it.each([300, 350])(
    'inserts pHYs chunk for %i DPI with valid CRC32 and reads it back',
    (dpi) => {
      const src = makeMinimalPng({ width: 295, height: 413, colorType: 2 });
      expect(inspectPng(src).dpiX).toBeNull();

      const updated = setPngDpi(src, dpi);
      const meta = inspectPng(updated);
      expect(meta).toMatchObject({
        valid: true,
        format: 'png',
        width: 295,
        height: 413,
        dpiX: dpi,
        dpiY: dpi,
        hasAlpha: false,
      });
      expect(countChunkOccurrences(updated, 'pHYs')).toBe(1);
    },
  );

  it.each([300, 350])(
    'replaces existing pHYs chunk for %i DPI without creating duplicate chunks',
    (dpi) => {
      const src = makeMinimalPng({
        width: 295,
        height: 413,
        colorType: 6,
        physDpi: 72,
      });
      expect(inspectPng(src).dpiX).toBe(72);

      const updated = setPngDpi(src, dpi);
      const meta = inspectPng(updated);
      expect(meta).toMatchObject({
        valid: true,
        format: 'png',
        width: 295,
        height: 413,
        dpiX: dpi,
        dpiY: dpi,
        hasAlpha: true,
      });
      expect(countChunkOccurrences(updated, 'pHYs')).toBe(1);
    },
  );

  it('detects alpha capability by PNG colorType (4 and 6 vs 2 and 0)', () => {
    expect(inspectPng(makeMinimalPng({ width: 100, height: 100, colorType: 6 })).hasAlpha).toBe(
      true,
    );
    expect(inspectPng(makeMinimalPng({ width: 100, height: 100, colorType: 4 })).hasAlpha).toBe(
      true,
    );
    expect(inspectPng(makeMinimalPng({ width: 100, height: 100, colorType: 2 })).hasAlpha).toBe(
      false,
    );
    expect(inspectPng(makeMinimalPng({ width: 100, height: 100, colorType: 0 })).hasAlpha).toBe(
      false,
    );
  });
});

describe('binary.ts - truncated and corrupted inputs', () => {
  it('returns valid: false without throwing on empty, garbage, or truncated buffers', () => {
    const validJpeg = makeMinimalJpeg({
      width: 295,
      height: 413,
      app0: makeApp0Jfif(1, 300, 300),
      app1: makeApp1Exif(),
    });
    const validPng = makeMinimalPng({
      width: 295,
      height: 413,
      colorType: 6,
      physDpi: 300,
    });
    const validWebp = makeMinimalWebpVp8x(295, 413, true);

    const badInputs: Uint8Array[] = [
      new Uint8Array(0),
      new Uint8Array([0x00, 0x01, 0x02, 0x03, 0x04]),
      new Uint8Array([0xff, 0xd8, 0xff]), // JPEG prefix only
      validJpeg.subarray(0, 12), // truncated inside APP0
      validJpeg.subarray(0, validJpeg.length - 16), // truncated before SOF0/SOS
      new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00]), // truncated SOF0
      validPng.subarray(0, 20), // truncated IHDR
      validPng.subarray(0, validPng.length - 10), // truncated IDAT/IEND
      validWebp.subarray(0, 16), // truncated VP8X
    ];

    for (const bad of badInputs) {
      const meta = inspectImageBytes(bad);
      expect(meta.valid).toBe(false);
      expect(meta.bytes).toBe(bad.length);
    }
  });
});
