import { describe, expect, it } from 'vitest';
import {
  chooseOutputDimensions,
  getAdaptiveCandidateSizes,
  renderFilename,
  resolveTargetBytes,
} from '../src/core/encoder';
import type { TargetSpec } from '../src/core/types';

describe('chooseOutputDimensions', () => {
  it('returns exact dimensions when source is large enough or noUpscale is false', () => {
    const spec: TargetSpec = {
      exact: [295, 413],
      noUpscale: true,
      format: 'jpeg',
    };
    expect(chooseOutputDimensions(600, 900, spec)).toEqual({
      width: 295,
      height: 413,
    });
    expect(chooseOutputDimensions(295, 413, spec)).toEqual({
      width: 295,
      height: 413,
    });

    const allowUpscaleSpec: TargetSpec = {
      exact: [295, 413],
      noUpscale: false,
      format: 'jpeg',
    };
    expect(chooseOutputDimensions(200, 260, allowUpscaleSpec)).toEqual({
      width: 295,
      height: 413,
    });
  });

  it('blocks upscaling with upscale_forbidden conflict when noUpscale is true', () => {
    const spec: TargetSpec = {
      exact: [295, 413],
      noUpscale: true,
      format: 'jpeg',
    };
    const res = chooseOutputDimensions(200, 260, spec);
    expect('conflict' in res).toBe(true);
    if ('conflict' in res) {
      expect(res.conflict.code).toBe('upscale_forbidden');
      expect(res.conflict.srcDims).toEqual([200, 260]);
      expect(res.conflict.requiredDims).toEqual([295, 413]);
    }
  });

  it('blocks inputs below spec.min with below_min_pixels conflict', () => {
    const spec: TargetSpec = {
      min: [144, 192],
      max: [600, 800],
      format: 'jpeg',
    };
    const res = chooseOutputDimensions(120, 160, spec);
    expect('conflict' in res).toBe(true);
    if ('conflict' in res) {
      expect(res.conflict.code).toBe('below_min_pixels');
      expect(res.conflict.srcDims).toEqual([120, 160]);
      expect(res.conflict.requiredDims).toEqual([144, 192]);
    }
  });

  it('preserves aspect ratio and caps within spec.max for min+max rules', () => {
    const spec: TargetSpec = {
      min: [144, 192],
      max: [600, 800],
      format: 'jpeg',
    };
    expect(chooseOutputDimensions(360, 480, spec)).toEqual({
      width: 360,
      height: 480,
    });
    expect(chooseOutputDimensions(1200, 1600, spec)).toEqual({
      width: 600,
      height: 800,
    });
    expect(chooseOutputDimensions(1000, 1000, spec)).toEqual({
      width: 600,
      height: 600,
    });
  });
});

describe('getAdaptiveCandidateSizes', () => {
  it('generates up to 3 candidate sizes from ~480px short side up to 1200px cap', () => {
    const ncreSpec: TargetSpec = {
      min: [144, 192],
      minBytes: 20480,
      maxBytes: 200000,
      format: 'jpeg',
    };

    const candidates = getAdaptiveCandidateSizes(1200, 1600, ncreSpec);
    expect(candidates.length).toBeGreaterThanOrEqual(2);
    expect(candidates.length).toBeLessThanOrEqual(3);
    expect(candidates[0]).toEqual([480, 640]);
    expect(candidates[candidates.length - 1]).toEqual([900, 1200]);

    for (const [w, h] of candidates) {
      expect(w).toBeGreaterThanOrEqual(144);
      expect(h).toBeGreaterThanOrEqual(192);
      expect(Math.max(w, h)).toBeLessThanOrEqual(1200);
    }
  });

  it('respects spec.max and avoids upscaling small inputs', () => {
    const boundedSpec: TargetSpec = {
      min: [144, 192],
      max: [600, 800],
      minBytes: 20480,
      format: 'jpeg',
    };

    const candidates = getAdaptiveCandidateSizes(1200, 1600, boundedSpec);
    expect(candidates[0]).toEqual([480, 640]);
    expect(candidates[candidates.length - 1]).toEqual([600, 800]);

    const smallCandidates = getAdaptiveCandidateSizes(300, 400, boundedSpec);
    expect(smallCandidates).toEqual([[300, 400]]);

    expect(getAdaptiveCandidateSizes(100, 150, boundedSpec)).toEqual([]);
  });
});

describe('resolveTargetBytes', () => {
  it('returns explicit minBytes/maxBytes when provided and parses bytesRaw conservatively', () => {
    expect(
      resolveTargetBytes({
        format: 'jpeg',
        minBytes: 2048,
        maxBytes: 20000,
        bytesRaw: '2-20K',
      }),
    ).toEqual({ minBytes: 2048, maxBytes: 20000 });

    expect(
      resolveTargetBytes({
        format: 'jpeg',
        bytesRaw: '2-20K',
      }),
    ).toEqual({ minBytes: 2048, maxBytes: 20000 });

    expect(
      resolveTargetBytes({
        format: 'jpeg',
        bytesRaw: '<=200KB',
      }),
    ).toEqual({ maxBytes: 200000 });
  });
});

describe('renderFilename', () => {
  it('substitutes {key} template placeholders, strips unsafe path chars, and normalizes extension', () => {
    expect(
      renderFilename(
        '{id_card}_{name}.jpg',
        { id_card: '110101/1990*01', name: '张?三<>"|' },
        'jpeg',
      ),
    ).toBe('110101199001_张三.jpg');

    expect(
      renderFilename('{name}.jpeg', { name: '李四' }, 'jpeg'),
    ).toBe('李四.jpg');

    expect(
      renderFilename('{name}.jpg', { name: '王五' }, 'png'),
    ).toBe('王五.png');

    expect(
      renderFilename('driver_photo', undefined, 'webp'),
    ).toBe('driver_photo.webp');
  });

  it('falls back cleanly when pattern is missing or resolves to empty', () => {
    expect(renderFilename(undefined, undefined, 'jpeg')).toBe('gaigezhao.jpg');
    expect(renderFilename('{missing}', {}, 'png', 'id_photo')).toBe(
      'id_photo.png',
    );
  });
});
