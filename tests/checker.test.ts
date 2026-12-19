import { describe, expect, it } from 'vitest';
import { checkResultAgainstSpec } from '../src/core/checker';
import type { ActualImageMeta, BgReport, TargetSpec } from '../src/core/types';

const CPA_SPEC: TargetSpec = {
  exact: [178, 220],
  noUpscale: true,
  minBytes: 2048,
  maxBytes: 20000,
  bytesRaw: '2-20K',
  format: 'jpeg',
  minDpi: 96,
  flow: 'direct_upload',
  backgroundOptions: ['white'],
  backgroundNote: '白色背景',
  compositionNotes: ['近期正面免冠彩色证件照'],
  recencyMonths: 12,
  noRetouch: true,
};

function makeActual(overrides: Partial<ActualImageMeta> = {}): ActualImageMeta {
  return {
    valid: true,
    format: 'jpeg',
    width: 178,
    height: 220,
    bytes: 9752,
    dpiX: 96,
    dpiY: 96,
    hasAlpha: false,
    hasExif: false,
    quality: 0.99,
    ...overrides,
  };
}

describe('checkResultAgainstSpec', () => {
  it('passes all H checks and includes V/A manual checks for a valid CPA output', () => {
    const checks = checkResultAgainstSpec(makeActual(), CPA_SPEC, []);

    const hChecks = checks.filter((c) => c.level === 'H');
    expect(hChecks.length).toBeGreaterThanOrEqual(5);
    expect(hChecks.every((c) => c.status === 'pass')).toBe(true);

    const vQuality = checks.find((c) => c.id === 'v_quality');
    expect(vQuality?.status).toBe('pass');

    const vBg = checks.find((c) => c.id === 'v_background');
    expect(vBg?.status).toBe('manual');

    const aChecks = checks.filter((c) => c.level === 'A');
    expect(aChecks.map((c) => c.id)).toEqual(['a_recency', 'a_no_retouch']);
    expect(aChecks.every((c) => c.status === 'manual')).toBe(true);
    expect(aChecks[0]?.requiredText).toContain('12 个月');
    expect(aChecks[1]?.requiredText).toContain('未美化');
  });

  it('fails byte size H check when actual.bytes falls outside target range', () => {
    const checks = checkResultAgainstSpec(
      makeActual({ bytes: 25000 }),
      CPA_SPEC,
      [],
    );
    const bytesCheck = checks.find((c) => c.id === 'h_bytes');
    expect(bytesCheck?.level).toBe('H');
    expect(bytesCheck?.status).toBe('fail');
  });

  it('fails format H check when actual format mismatches spec', () => {
    const checks = checkResultAgainstSpec(
      makeActual({ format: 'png' }),
      CPA_SPEC,
      [],
    );
    const formatCheck = checks.find((c) => c.id === 'h_format');
    expect(formatCheck?.level).toBe('H');
    expect(formatCheck?.status).toBe('fail');
  });

  it('emits V-level warn for low-quality JPEG (q=0.123)', () => {
    const checks = checkResultAgainstSpec(
      makeActual({ quality: 0.123 }),
      CPA_SPEC,
      [],
    );
    const qualityCheck = checks.find((c) => c.id === 'v_quality');
    expect(qualityCheck?.level).toBe('V');
    expect(qualityCheck?.status).toBe('warn');
    expect(qualityCheck?.actualText).toContain('0.123');
  });

  it('emits V-level warn when background uniformity check reports non-uniform', () => {
    const bgReport: BgReport = {
      isUniform: false,
      borderMaxDev: 50.1,
      detectedBgRgb: [220, 225, 230],
      replacedRatio: 0.18,
    };
    const checks = checkResultAgainstSpec(makeActual(), CPA_SPEC, [], bgReport);
    const bgUniform = checks.find((c) => c.id === 'v_bg_uniform');
    expect(bgUniform?.level).toBe('V');
    expect(bgUniform?.status).toBe('warn');
    expect(bgUniform?.actualText).toContain('50.1');
  });

  it('emits P-level manual check with Windows platform & URL for B-class official_tool', () => {
    const gwySpec: TargetSpec = {
      exact: [295, 413],
      format: 'jpeg',
      dpi: 300,
      flow: 'official_tool',
      officialTool: {
        name: '照片处理工具',
        platform: 'Windows',
        url: 'https://example.gov.cn/photo-tool',
        output: '处理后的加密报名照片',
      },
      processNotes: ['请先使用官方工具处理后再上传报名系统'],
    };

    const checks = checkResultAgainstSpec(
      makeActual({ width: 295, height: 413, dpiX: 300, dpiY: 300 }),
      gwySpec,
      [],
    );

    const pTool = checks.find((c) => c.id === 'p_official_tool');
    expect(pTool?.level).toBe('P');
    expect(pTool?.status).toBe('manual');
    expect(pTool?.requiredText).toContain('Windows');
    expect(pTool?.detail).toContain('Windows');
    expect(pTool?.detail).toContain('https://example.gov.cn/photo-tool');

    const pNotes = checks.find((c) => c.id === 'p_process_notes');
    expect(pNotes?.level).toBe('P');
    expect(pNotes?.status).toBe('manual');
  });

  it('emits H-level fail item when conflicts are present without actual bytes', () => {
    const checks = checkResultAgainstSpec(undefined, CPA_SPEC, [
      {
        code: 'upscale_forbidden',
        message: '原图像素不足',
        srcDims: [100, 120],
        requiredDims: [178, 220],
      },
    ]);
    expect(checks.some((c) => c.level === 'H' && c.status === 'fail')).toBe(true);
  });
});
