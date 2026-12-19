import { describe, expect, it } from 'vitest';
import {
  analyzeBackgroundUniformity,
  BG_PRESET_RGB,
  replaceSolidBackground,
  type PixelBuffer,
} from '../src/core/bg-replace';

type Rgb = [number, number, number];

const SKIN_RGB: Rgb = [225, 185, 155];
const SUIT_RGB: Rgb = [28, 32, 42];
const COLLAR_RGB: Rgb = [255, 255, 255];

function setPixel(buf: PixelBuffer, x: number, y: number, rgb: Rgb, alpha = 255): void {
  const i = (y * buf.width + x) * 4;
  buf.data[i] = rgb[0];
  buf.data[i + 1] = rgb[1];
  buf.data[i + 2] = rgb[2];
  buf.data[i + 3] = alpha;
}

function getPixel(buf: PixelBuffer, x: number, y: number): [number, number, number, number] {
  const i = (y * buf.width + x) * 4;
  return [
    buf.data[i] ?? 0,
    buf.data[i + 1] ?? 0,
    buf.data[i + 2] ?? 0,
    buf.data[i + 3] ?? 0,
  ];
}

/**
 * Builds a synthetic 120x160 ID photo with:
 * - Solid background
 * - Circular face centered at (60, 52)
 * - Dark suit torso touching bottom edge (x: 30..90, y: 84..159)
 * - Interior white shirt collar completely enclosed inside dark suit (x: 48..72, y: 96..118)
 */
function createSyntheticPortrait(bgRgb: Rgb): PixelBuffer {
  const width = 120;
  const height = 160;
  const data = new Uint8ClampedArray(width * height * 4);
  const buf: PixelBuffer = { data, width, height };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      setPixel(buf, x, y, bgRgb);
    }
  }

  // Face circle
  const cx = 60;
  const cy = 52;
  const r = 24;
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) {
        setPixel(buf, x, y, SKIN_RGB);
      }
    }
  }

  // Dark suit torso
  for (let y = 84; y < height; y++) {
    for (let x = 30; x <= 90; x++) {
      setPixel(buf, x, y, SUIT_RGB);
    }
  }

  // Interior white collar completely surrounded by dark suit
  for (let y = 96; y <= 118; y++) {
    for (let x = 48; x <= 72; x++) {
      setPixel(buf, x, y, COLLAR_RGB);
    }
  }

  return buf;
}

function expectRegionUnchanged(
  before: PixelBuffer,
  after: PixelBuffer,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): void {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      expect(getPixel(after, x, y)).toEqual(getPixel(before, x, y));
    }
  }
}

describe('bg-replace', () => {
  it('replaces Blue -> White cleanly without touching face or suit', () => {
    const src = createSyntheticPortrait(BG_PRESET_RGB.blue);
    const result = replaceSolidBackground(src, BG_PRESET_RGB.white);

    expect(result.width).toBe(src.width);
    expect(result.height).toBe(src.height);
    expect(result.report.isUniform).toBe(true);
    expect(result.report.borderMaxDev).toBe(0);
    expect(result.report.detectedBgRgb).toEqual(BG_PRESET_RGB.blue);
    expect(result.report.replacedRatio).toBeGreaterThan(0.5);

    expect(getPixel(result, 0, 0)).toEqual([255, 255, 255, 255]);
    expect(getPixel(result, 119, 0)).toEqual([255, 255, 255, 255]);
    expect(getPixel(result, 10, 140)).toEqual([255, 255, 255, 255]);
    expect(getPixel(result, 60, 52)).toEqual([...SKIN_RGB, 255]);
    expect(getPixel(result, 35, 130)).toEqual([...SUIT_RGB, 255]);
  });

  it('replaces White -> Blue while keeping interior white collar 100% untouched', () => {
    const src = createSyntheticPortrait(BG_PRESET_RGB.white);
    const result = replaceSolidBackground(src, BG_PRESET_RGB.blue);

    expect(result.report.isUniform).toBe(true);
    expect(result.report.detectedBgRgb).toEqual(BG_PRESET_RGB.white);
    expect(getPixel(result, 5, 5)).toEqual([...BG_PRESET_RGB.blue, 255]);
    expect(getPixel(result, 110, 100)).toEqual([...BG_PRESET_RGB.blue, 255]);

    // Interior white collar (same RGB as original background!) must have 0 diff
    expectRegionUnchanged(src, result, 48, 96, 72, 118);
    // Face must remain untouched
    expect(getPixel(result, 60, 52)).toEqual([...SKIN_RGB, 255]);
  });

  it('replaces White -> Red while keeping interior white collar 100% untouched', () => {
    const src = createSyntheticPortrait(BG_PRESET_RGB.white);
    const result = replaceSolidBackground(src, BG_PRESET_RGB.red);

    expect(result.report.isUniform).toBe(true);
    expect(result.report.detectedBgRgb).toEqual(BG_PRESET_RGB.white);
    expect(getPixel(result, 4, 4)).toEqual([...BG_PRESET_RGB.red, 255]);
    expect(getPixel(result, 115, 150)).toEqual([...BG_PRESET_RGB.red, 255]);

    expectRegionUnchanged(src, result, 48, 96, 72, 118);
    expect(getPixel(result, 60, 52)).toEqual([...SKIN_RGB, 255]);
  });

  it('detects non-uniform / noisy background and reports isUniform: false', () => {
    const width = 100;
    const height = 100;
    const data = new Uint8ClampedArray(width * height * 4);
    const noisy: PixelBuffer = { data, width, height };

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        // Strong checkerboard / gradient noise across the border
        const delta = ((x + y) % 2 === 0 ? 1 : -1) * 60;
        const base = x < width / 2 ? 80 : 180;
        setPixel(noisy, x, y, [
          Math.max(0, Math.min(255, base + delta)),
          Math.max(0, Math.min(255, 120 - delta)),
          Math.max(0, Math.min(255, 200 + delta)),
        ]);
      }
    }

    const uniformity = analyzeBackgroundUniformity(noisy);
    expect(uniformity.isUniform).toBe(false);
    expect(uniformity.borderMaxDev).toBeGreaterThanOrEqual(35);

    const replaced = replaceSolidBackground(noisy, BG_PRESET_RGB.white);
    expect(replaced.report.isUniform).toBe(false);
    expect(replaced.report.borderMaxDev).toBeGreaterThanOrEqual(35);
  });

  it('applies soft feathered blending on edge pixels within [tolerance, tolerance + 26]', () => {
    const width = 20;
    const height = 20;
    const data = new Uint8ClampedArray(width * height * 4);
    const buf: PixelBuffer = { data, width, height };

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        setPixel(buf, x, y, [255, 255, 255]);
      }
    }

    // Center block (8..11, 8..11) is foreground black, with a border pixel at (8, 8)
    // having distance = 49 from white (between tolHard=36 and tolSoft=62 -> m = 0.5).
    for (let y = 8; y <= 11; y++) {
      for (let x = 8; x <= 11; x++) {
        setPixel(buf, x, y, [0, 0, 0]);
      }
    }
    // Distance from [255, 255, 255] for [227, 227, 227] is sqrt(3 * 28^2) ≈ 48.5
    setPixel(buf, 8, 8, [227, 227, 227]);

    const result = replaceSolidBackground(buf, [0, 0, 255], 36);
    const [r, g, b] = getPixel(result, 8, 8);
    // Should be partially blended toward [0, 0, 255], neither pure [227, 227, 227] nor pure [0, 0, 255]
    expect(r).toBeGreaterThan(0);
    expect(r).toBeLessThan(227);
    expect(g).toBe(r);
    expect(b).toBeGreaterThan(227);
    // Adjacent black interior pixel remains untouched because feather pixel does not propagate BFS
    expect(getPixel(result, 9, 8)).toEqual([0, 0, 0, 255]);
  });

  it('does not mutate the original input PixelBuffer', () => {
    const src = createSyntheticPortrait(BG_PRESET_RGB.blue);
    const snapshot = new Uint8ClampedArray(src.data);

    const result = replaceSolidBackground(src, BG_PRESET_RGB.white);

    expect(result.data).not.toBe(src.data);
    expect(src.data).toEqual(snapshot);
  });
});
