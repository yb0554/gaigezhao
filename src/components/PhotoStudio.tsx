import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  FileImage,
  Loader2,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { BG_PRESET_RGB } from '../core/bg-replace';
import { decodeImageSafe } from '../core/decode';
import { resolveTargetBytes } from '../core/encoder';
import { processPhotoFile } from '../core/pipeline';
import type {
  BgPreset,
  BgReplaceOption,
  CropRect,
  ImageFormat,
  ProcessResult,
  TargetSpec,
} from '../core/types';
import { isRuleExpired, type PhotoRule } from '../rules/index';
import { parseSpecFromSearchParams, ruleToTargetSpec } from '../rules/toSpec';
import BgControl from './BgControl';
import CheckReport from './CheckReport';
import CropViewport from './CropViewport';
import ExportPanel from './ExportPanel';
import SpecForm from './SpecForm';

export interface PhotoStudioProps {
  rule?: PhotoRule;
  initialSpec?: TargetSpec;
}

interface SourceImageMeta {
  file: File;
  realFormat: ImageFormat;
  originalWidth: number;
  originalHeight: number;
  decodedWidth: number;
  decodedHeight: number;
  downscaled: boolean;
  bytes: number;
}

const DEFAULT_GENERAL_SPEC: TargetSpec = {
  exact: [295, 413],
  format: 'jpeg',
  dpi: 300,
  noUpscale: true,
  flow: 'direct_upload',
};

function getInitialBgRgb(rule?: PhotoRule): [number, number, number] {
  const preferred = rule?.requirements.background?.preferred;
  if (preferred === 'white' || preferred === 'blue' || preferred === 'red') {
    return [...BG_PRESET_RGB[preferred]] as [number, number, number];
  }
  const firstOpt = rule?.requirements.background?.any_of[0];
  if (firstOpt === 'white' || firstOpt === 'blue' || firstOpt === 'red') {
    return [...BG_PRESET_RGB[firstOpt as BgPreset]] as [number, number, number];
  }
  return [...BG_PRESET_RGB.white] as [number, number, number];
}

function resolveSpecAspect(
  spec: TargetSpec,
  sourceMeta: SourceImageMeta | null,
): number {
  if (spec.exact && spec.exact[1] > 0) {
    return spec.exact[0] / spec.exact[1];
  }
  if (spec.min && spec.min[1] > 0) {
    return spec.min[0] / spec.min[1];
  }
  if (spec.max && spec.max[1] > 0) {
    return spec.max[0] / spec.max[1];
  }
  if (sourceMeta && sourceMeta.decodedHeight > 0) {
    return sourceMeta.decodedWidth / sourceMeta.decodedHeight;
  }
  return 295 / 413;
}

function formatSpecBadges(spec: TargetSpec): string[] {
  const badges: string[] = [];
  if (spec.exact) {
    badges.push(`精确 ${spec.exact[0]}×${spec.exact[1]} px`);
  } else if (spec.min && spec.max) {
    badges.push(
      `${spec.min[0]}×${spec.min[1]} ~ ${spec.max[0]}×${spec.max[1]} px`,
    );
  } else if (spec.min) {
    badges.push(`≥ ${spec.min[0]}×${spec.min[1]} px`);
  } else if (spec.max) {
    badges.push(`≤ ${spec.max[0]}×${spec.max[1]} px`);
  } else {
    badges.push('未限像素');
  }

  const { minBytes, maxBytes } = resolveTargetBytes(spec);
  if (spec.bytesRaw) {
    badges.push(`大小 ${spec.bytesRaw}`);
  } else if (minBytes !== undefined && maxBytes !== undefined) {
    badges.push(
      `${Math.round(minBytes / 1024)}–${Math.round(maxBytes / 1000)} KB`,
    );
  } else if (maxBytes !== undefined) {
    badges.push(`≤ ${Math.round(maxBytes / 1000)} KB`);
  } else if (minBytes !== undefined) {
    badges.push(`≥ ${Math.round(minBytes / 1024)} KB`);
  }

  badges.push((spec.allowedFormats ?? [spec.format]).map((f) => f.toUpperCase()).join('/'));

  if (spec.dpi !== undefined) {
    badges.push(`${spec.dpi} DPI`);
  } else if (spec.minDpi !== undefined) {
    badges.push(`≥ ${spec.minDpi} DPI`);
  }

  if (spec.requireAlpha) {
    badges.push('透明通道 Alpha');
  }

  return badges;
}

function formatBytesCompact(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function StepHeader({
  step,
  title,
  subtitle,
}: {
  step: number;
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-gray-100 pb-3">
      <div className="flex items-center gap-2.5">
        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-white">
          {step}
        </span>
        <h3 className="text-base font-semibold text-gray-900">{title}</h3>
      </div>
      {subtitle && <span className="text-xs text-gray-500">{subtitle}</span>}
    </div>
  );
}

export default function PhotoStudio({ rule, initialSpec }: PhotoStudioProps) {
  const lockedSpec = useMemo(
    () => (rule ? ruleToTargetSpec(rule) : undefined),
    [rule],
  );

  const [generalSpec, setGeneralSpec] = useState<TargetSpec>(
    () => initialSpec ?? DEFAULT_GENERAL_SPEC,
  );

  const activeSpec = lockedSpec ?? generalSpec;

  // Read URL query params on mount in general mode to support shared spec links (F9).
  useEffect(() => {
    if (rule || typeof window === 'undefined') return;
    const parsed = parseSpecFromSearchParams(
      new URLSearchParams(window.location.search),
    );
    if (parsed) {
      setGeneralSpec(parsed);
    }
  }, [rule]);

  const [sourceMeta, setSourceMeta] = useState<SourceImageMeta | null>(null);
  const [decodeError, setDecodeError] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);

  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string | null>(null);
  const [exportPreviewUrl, setExportPreviewUrl] = useState<string | null>(null);

  const [crop, setCrop] = useState<CropRect | undefined>(undefined);
  const [bgOption, setBgOption] = useState<BgReplaceOption>(() => ({
    enabled: false,
    targetRgb: getInitialBgRgb(rule),
    tolerance: 36,
  }));
  const [filenameVars, setFilenameVars] = useState<Record<string, string>>({});

  const [processing, setProcessing] = useState<boolean>(false);
  const [processError, setProcessError] = useState<string | null>(null);
  const [result, setResult] = useState<ProcessResult | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const runIdRef = useRef<number>(0);

  // Sync Blob URL for source preview and strictly revoke on replacement/unmount.
  useEffect(() => {
    const file = sourceMeta?.file;
    if (!file) {
      setSourcePreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setSourcePreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [sourceMeta?.file]);

  // Sync Blob URL for processed export preview and strictly revoke on replacement/unmount.
  useEffect(() => {
    const blob = result?.blob;
    if (!blob) {
      setExportPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(blob);
    setExportPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [result?.blob]);

  const handleFileSelected = useCallback(async (file: File | null | undefined) => {
    if (!file) return;

    setDecodeError(null);
    setProcessError(null);

    try {
      const decoded = await decodeImageSafe(file);
      try {
        setSourceMeta({
          file,
          realFormat: decoded.realFormat,
          originalWidth: decoded.originalWidth,
          originalHeight: decoded.originalHeight,
          decodedWidth: decoded.width,
          decodedHeight: decoded.height,
          downscaled: decoded.downscaled,
          bytes: file.size,
        });
        setCrop(undefined);
        setResult(null);
      } finally {
        decoded.bitmap.close();
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : '无法读取该图片，请确认文件未损坏且为 JPG、PNG 或 WebP 格式。';
      setDecodeError(message);
      setSourceMeta(null);
      setCrop(undefined);
      setResult(null);
    }
  }, []);

  // Debounced reactive pipeline execution (~200ms).
  useEffect(() => {
    if (!sourceMeta) return;

    const currentRunId = ++runIdRef.current;
    setProcessing(true);
    setProcessError(null);

    const timerId = window.setTimeout(async () => {
      try {
        const nextResult = await processPhotoFile({
          file: sourceMeta.file,
          spec: activeSpec,
          crop,
          bgOption: bgOption.enabled ? bgOption : undefined,
          filenameVars,
        });
        if (runIdRef.current !== currentRunId) return;
        setResult(nextResult);
      } catch (err) {
        if (runIdRef.current !== currentRunId) return;
        const message =
          err instanceof Error
            ? err.message
            : '本地处理照片时发生异常，请更换图片或重试。';
        setProcessError(message);
        setResult(null);
      } finally {
        if (runIdRef.current === currentRunId) {
          setProcessing(false);
        }
      }
    }, 200);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [sourceMeta, activeSpec, crop, bgOption, filenameVars]);

  const ruleExpired = rule ? isRuleExpired(rule) : false;
  const specBadges = formatSpecBadges(activeSpec);
  const targetAspect = resolveSpecAspect(activeSpec, sourceMeta);

  return (
    <div className="space-y-6">
      {/* Step 1: Rule summary or General SpecForm */}
      <section className="rounded-xl border border-gray-200 bg-surface p-4 sm:p-6">
        <StepHeader
          step={1}
          title={rule ? '当前考试/政务规格' : '设置目标证件照规格'}
          subtitle={
            rule ? `${rule.authority} · ${rule.scope.region_label ?? rule.scope.region}` : '通用自由调整模式'
          }
        />

        <div className="mt-4 space-y-3">
          {rule ? (
            <>
              {ruleExpired && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-warning">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    <strong>上年度官方规则，仅供参考，请核对最新公告：</strong>
                    当前日期已超过该规则有效期或规则已标记为历史版本，报名前请务必以官方当年最新简章为准。
                  </span>
                </div>
              )}

              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold text-gray-900">
                    {rule.name}
                  </h2>
                  <p className="text-xs text-gray-500">
                    主管机构：{rule.authority}
                    {rule.scope.year ? ` · ${rule.scope.year}年` : ''}
                    {rule.scope.batch ? ` · ${rule.scope.batch}` : ''}
                    {rule.scope.applies_to ? ` · 适用：${rule.scope.applies_to}` : ''}
                  </p>
                </div>

                {rule.sources[0] && (
                  <a
                    href={rule.sources[0].url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-gray-200 bg-paper px-3 py-1.5 text-xs font-medium text-primary hover:bg-blue-50"
                  >
                    查看官方原文
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {specBadges.map((badge) => (
                  <span
                    key={badge}
                    className="rounded-md border border-gray-200 bg-paper px-2.5 py-1 text-xs font-medium text-gray-700"
                  >
                    {badge}
                  </span>
                ))}
              </div>
            </>
          ) : (
            <SpecForm
              spec={generalSpec}
              onChange={setGeneralSpec}
              onReset={() => setGeneralSpec(initialSpec ?? DEFAULT_GENERAL_SPEC)}
            />
          )}
        </div>
      </section>

      {/* Step 2: Import photo */}
      <section className="rounded-xl border border-gray-200 bg-surface p-4 sm:p-6">
        <StepHeader
          step={2}
          title="导入本地照片"
          subtitle="纯浏览器内存处理 · 断网可用 · 零上传"
        />

        <div className="mt-4 space-y-3">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              void handleFileSelected(file);
              e.target.value = '';
            }}
            className="hidden"
          />

          <div
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingFile(true);
            }}
            onDragLeave={() => setIsDraggingFile(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingFile(false);
              const file = e.dataTransfer.files?.[0];
              void handleFileSelected(file);
            }}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-7 text-center transition-colors ${
              isDraggingFile
                ? 'border-primary bg-blue-50/70'
                : 'border-gray-300 bg-paper hover:border-primary hover:bg-blue-50/30'
            }`}
          >
            <Upload className="h-7 w-7 text-primary" />
            <p className="mt-2.5 text-sm font-medium text-gray-900">
              {sourceMeta ? '点击或拖拽替换照片' : '点击选择或拖拽照片到此处'}
            </p>
            <p className="mt-1 text-xs text-gray-500">
              支持真实 JPG、PNG、WebP 文件，自动识别魔数格式与扶正 EXIF 方向
            </p>
            <span className="mt-3 inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-success">
              <ShieldCheck className="h-3.5 w-3.5" />
              文件不离开本机设备
            </span>
          </div>

          {decodeError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-danger"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{decodeError}</span>
            </div>
          )}

          {sourceMeta && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 bg-paper px-3.5 py-2.5 text-xs text-gray-700">
              <div className="flex items-center gap-2">
                <FileImage className="h-4 w-4 shrink-0 text-primary" />
                <span className="font-medium text-gray-900">
                  {sourceMeta.file.name}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-gray-600">
                <span>真实格式：{sourceMeta.realFormat.toUpperCase()}</span>
                <span>
                  原始尺寸：{sourceMeta.originalWidth}×{sourceMeta.originalHeight} px
                </span>
                <span>文件大小：{formatBytesCompact(sourceMeta.bytes)}</span>
                {sourceMeta.downscaled && (
                  <span className="text-primary">
                    （已安全预缩至 {sourceMeta.decodedWidth}×{sourceMeta.decodedHeight} px 处理）
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Step 3: Crop & Background replacement + Live Preview */}
      <section className="rounded-xl border border-gray-200 bg-surface p-4 sm:p-6">
        <StepHeader
          step={3}
          title="预览裁剪与可选换底"
          subtitle="锁定目标比例 · 实时生成本地预览"
        />

        {!sourceMeta || !sourcePreviewUrl ? (
          <div className="mt-4 rounded-xl border border-dashed border-gray-200 bg-paper p-6 text-center text-xs text-gray-500">
            请先在第 2 步导入一张照片，导入后可在此拖拽裁剪构图并按需调整背景底色。
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Interactive crop viewport */}
            <div className="lg:col-span-6">
              <CropViewport
                imageUrl={sourcePreviewUrl}
                naturalWidth={sourceMeta.decodedWidth}
                naturalHeight={sourceMeta.decodedHeight}
                targetAspect={targetAspect}
                onCropChange={setCrop}
                disabled={false}
              />
            </div>

            {/* Background replacement & live output comparison */}
            <div className="space-y-4 lg:col-span-6">
              <BgControl
                value={bgOption}
                onChange={setBgOption}
                bgReport={result?.bgReport}
                backgroundOptions={activeSpec.backgroundOptions}
                noRetouch={activeSpec.noRetouch}
                noRetouchNote={activeSpec.noRetouchNote}
                requireAlpha={activeSpec.requireAlpha}
              />

              {/* Live output preview & before/after comparison */}
              <div className="rounded-xl border border-gray-200 bg-paper p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-gray-900">
                    处理后效果预览与参数对比
                  </span>
                  {processing && (
                    <span className="inline-flex items-center gap-1 text-xs text-primary">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      本地编码中...
                    </span>
                  )}
                </div>

                {processError && (
                  <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-danger">
                    {processError}
                  </p>
                )}

                <div className="mt-3 flex flex-col items-start gap-4 sm:flex-row sm:items-center">
                  <div className="flex h-36 w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-200 bg-white">
                    {exportPreviewUrl ? (
                      <img
                        src={exportPreviewUrl}
                        alt="处理后证件照预览"
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <span className="px-2 text-center text-[11px] text-gray-400">
                        {processing ? '生成中...' : '暂无输出预览'}
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-2 text-xs">
                    <div className="rounded-lg border border-gray-200 bg-surface p-2.5">
                      <p className="text-[11px] text-gray-400">原图参数</p>
                      <p className="mt-0.5 font-medium text-gray-800">
                        {sourceMeta.realFormat.toUpperCase()} · {sourceMeta.originalWidth}×
                        {sourceMeta.originalHeight} px · {formatBytesCompact(sourceMeta.bytes)}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 text-gray-400">
                      <ArrowRight className="h-3.5 w-3.5 text-primary" />
                      <span className="text-[11px] text-gray-500">
                        经本地裁剪与二进制重读校验
                      </span>
                    </div>

                    <div className="rounded-lg border border-gray-200 bg-surface p-2.5">
                      <p className="text-[11px] text-gray-400">导出实测参数</p>
                      {result?.actual ? (
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-medium text-gray-900">
                          <span>
                            {result.actual.format.toUpperCase()} ·{' '}
                            {result.actual.width ?? '-'}×{result.actual.height ?? '-'} px ·{' '}
                            {formatBytesCompact(result.actual.bytes)}
                          </span>
                          {result.actual.dpiX && (
                            <span className="text-primary">
                              {result.actual.dpiX} DPI
                            </span>
                          )}
                          {result.ok && (
                            <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                          )}
                        </div>
                      ) : (
                        <p className="mt-0.5 text-gray-500">
                          {result?.conflicts.length
                            ? '当前原图与硬性规格存在冲突，无法生成达标文件'
                            : '等待本地编码完成'}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Step 4: H/V/A/P CheckReport */}
      <section className="rounded-xl border border-gray-200 bg-surface p-4 sm:p-6">
        <StepHeader
          step={4}
          title="逐项合规检查报告"
          subtitle="硬性规格 H / 视觉建议 V / 真实性确认 A / 官方流程 P"
        />

        <div className="mt-4">
          <CheckReport
            spec={activeSpec}
            checks={result?.checks ?? []}
            conflicts={result?.conflicts ?? []}
            processing={processing}
          />
        </div>
      </section>

      {/* Step 5: Export panel */}
      <section className="rounded-xl border border-gray-200 bg-surface p-4 sm:p-6">
        <StepHeader
          step={5}
          title="导出与保存"
          subtitle="文件仅在本地生成与保存"
        />

        <div className="mt-4">
          <ExportPanel
            spec={activeSpec}
            result={result}
            previewUrl={exportPreviewUrl}
            processing={processing}
            filenameVars={filenameVars}
            onFilenameVarsChange={setFilenameVars}
          />
        </div>
      </section>
    </div>
  );
}
