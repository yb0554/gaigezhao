import { useEffect, useState } from 'react';
import { Check, Copy, Link2, RotateCcw } from 'lucide-react';
import type { SupportedFormat, TargetSpec } from '../core/types';
import { serializeSpecToSearchParams } from '../rules/toSpec';

export interface SpecFormProps {
  spec: TargetSpec;
  onChange: (nextSpec: TargetSpec) => void;
  onReset?: () => void;
}

interface QuickPreset {
  id: string;
  label: string;
  hint: string;
  spec: TargetSpec;
}

const QUICK_PRESETS: QuickPreset[] = [
  {
    id: '1inch',
    label: '一寸',
    hint: '295×413 px · 300 DPI',
    spec: {
      exact: [295, 413],
      format: 'jpeg',
      dpi: 300,
      noUpscale: true,
      flow: 'direct_upload',
    },
  },
  {
    id: 'small-1inch',
    label: '小一寸',
    hint: '260×378 px · 300 DPI',
    spec: {
      exact: [260, 378],
      format: 'jpeg',
      dpi: 300,
      noUpscale: true,
      flow: 'direct_upload',
    },
  },
  {
    id: '2inch',
    label: '二寸',
    hint: '413×579 px · 300 DPI',
    spec: {
      exact: [413, 579],
      format: 'jpeg',
      dpi: 300,
      noUpscale: true,
      flow: 'direct_upload',
    },
  },
  {
    id: 'small-2inch',
    label: '小二寸',
    hint: '413×531 px · 300 DPI',
    spec: {
      exact: [413, 531],
      format: 'jpeg',
      dpi: 300,
      noUpscale: true,
      flow: 'direct_upload',
    },
  },
];

type DimensionMode = 'exact' | 'min' | 'none';

function getDimensionMode(spec: TargetSpec): DimensionMode {
  if (spec.exact) return 'exact';
  if (spec.min) return 'min';
  return 'none';
}

function formatKbInput(bytes: number | undefined, divisor: number): string {
  if (bytes === undefined || bytes <= 0) return '';
  const val = bytes / divisor;
  return Number.isInteger(val) ? String(val) : String(Number(val.toFixed(2)));
}

function parsePositiveIntInput(raw: string, min: number, max: number): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return undefined;
  const rounded = Math.round(num);
  if (rounded < min || rounded > max) return undefined;
  return rounded;
}

function parsePositiveFloatInput(raw: string, max: number): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num <= 0 || num > max) return undefined;
  return num;
}

export default function SpecForm({ spec, onChange, onReset }: SpecFormProps) {
  const mode = getDimensionMode(spec);
  const currentDims = spec.exact ?? spec.min;

  const [widthText, setWidthText] = useState<string>(
    currentDims ? String(currentDims[0]) : '295',
  );
  const [heightText, setHeightText] = useState<string>(
    currentDims ? String(currentDims[1]) : '413',
  );
  const [minKbText, setMinKbText] = useState<string>(
    formatKbInput(spec.minBytes, 1024),
  );
  const [maxKbText, setMaxKbText] = useState<string>(
    formatKbInput(spec.maxBytes, 1000),
  );
  const [dpiText, setDpiText] = useState<string>(
    spec.dpi !== undefined ? String(spec.dpi) : '',
  );
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'fallback'>('idle');
  const [fallbackShareUrl, setFallbackShareUrl] = useState<string>('');

  // Sync local inputs when parent spec changes via preset or URL query load.
  useEffect(() => {
    const dims = spec.exact ?? spec.min;
    if (dims) {
      setWidthText(String(dims[0]));
      setHeightText(String(dims[1]));
    }
    setMinKbText(formatKbInput(spec.minBytes, 1024));
    setMaxKbText(formatKbInput(spec.maxBytes, 1000));
    setDpiText(spec.dpi !== undefined ? String(spec.dpi) : '');
  }, [
    spec.exact?.[0],
    spec.exact?.[1],
    spec.min?.[0],
    spec.min?.[1],
    spec.minBytes,
    spec.maxBytes,
    spec.dpi,
  ]);

  const applyDimensions = (
    nextMode: DimensionMode,
    rawW: string,
    rawH: string,
  ) => {
    const parsedW = parsePositiveIntInput(rawW, 50, 4000);
    const parsedH = parsePositiveIntInput(rawH, 50, 4000);
    const next: TargetSpec = { ...spec };
    delete next.exact;
    delete next.min;

    if (nextMode === 'exact' && parsedW !== undefined && parsedH !== undefined) {
      next.exact = [parsedW, parsedH];
    } else if (nextMode === 'min' && parsedW !== undefined && parsedH !== undefined) {
      next.min = [parsedW, parsedH];
    }
    onChange(next);
  };

  const handleModeChange = (nextMode: DimensionMode) => {
    if (nextMode === 'none') {
      const next: TargetSpec = { ...spec };
      delete next.exact;
      delete next.min;
      onChange(next);
      return;
    }
    const fallbackW = widthText.trim() || '295';
    const fallbackH = heightText.trim() || '413';
    setWidthText(fallbackW);
    setHeightText(fallbackH);
    applyDimensions(nextMode, fallbackW, fallbackH);
  };

  const handleBytesChange = (nextMinRaw: string, nextMaxRaw: string) => {
    const minKb = parsePositiveFloatInput(nextMinRaw, 102400);
    const maxKb = parsePositiveFloatInput(nextMaxRaw, 102400);
    const next: TargetSpec = { ...spec };
    delete next.minBytes;
    delete next.maxBytes;

    if (minKb !== undefined) {
      next.minBytes = Math.round(minKb * 1024);
    }
    if (maxKb !== undefined) {
      const conservativeMax = Math.round(maxKb * 1000);
      next.maxBytes =
        next.minBytes !== undefined && conservativeMax < next.minBytes
          ? Math.round(maxKb * 1024)
          : conservativeMax;
    }
    onChange(next);
  };

  const handleDpiChange = (raw: string) => {
    setDpiText(raw);
    const parsed = parsePositiveIntInput(raw, 72, 1200);
    const next: TargetSpec = { ...spec };
    if (parsed !== undefined) {
      next.dpi = parsed;
    } else if (!raw.trim()) {
      delete next.dpi;
    } else {
      return;
    }
    onChange(next);
  };

  const handleFormatChange = (format: SupportedFormat) => {
    onChange({
      ...spec,
      format,
      allowedFormats: [format],
    });
  };

  const handleCopyShareLink = async () => {
    if (typeof window === 'undefined') return;
    const query = serializeSpecToSearchParams(spec);
    const shareUrl = `${window.location.origin}${window.location.pathname}?${query}`;

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        setCopyStatus('copied');
        setFallbackShareUrl('');
        window.setTimeout(() => setCopyStatus('idle'), 2200);
        return;
      }
    } catch {
      // Fall through to execCommand / inline display
    }

    try {
      const textarea = document.createElement('textarea');
      textarea.value = shareUrl;
      textarea.setAttribute('readonly', 'true');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (copied) {
        setCopyStatus('copied');
        setFallbackShareUrl('');
        window.setTimeout(() => setCopyStatus('idle'), 2200);
        return;
      }
    } catch {
      // Fall through to inline display
    }

    setFallbackShareUrl(shareUrl);
    setCopyStatus('fallback');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {QUICK_PRESETS.map((preset) => {
            const isActive =
              spec.exact?.[0] === preset.spec.exact?.[0] &&
              spec.exact?.[1] === preset.spec.exact?.[1] &&
              spec.format === preset.spec.format &&
              spec.dpi === preset.spec.dpi &&
              spec.minBytes === undefined &&
              spec.maxBytes === undefined;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChange({ ...preset.spec })}
                className={`rounded-lg border px-3 py-1.5 text-left text-xs transition-colors ${
                  isActive
                    ? 'border-primary bg-blue-50 text-primary font-medium'
                    : 'border-gray-200 bg-surface text-gray-700 hover:border-gray-300 hover:bg-gray-50'
                }`}
              >
                <span className="block font-medium">{preset.label}</span>
                <span className="block text-[11px] text-gray-500">{preset.hint}</span>
              </button>
            );
          })}
        </div>

        {onReset && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            恢复默认
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {/* Pixel dimension mode + inputs */}
        <div className="rounded-lg border border-gray-200 bg-paper p-3 sm:col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-gray-700">像素尺寸</span>
            <div className="inline-flex rounded-md border border-gray-200 bg-surface p-0.5 text-[11px]">
              {(
                [
                  { id: 'exact', label: '精确' },
                  { id: 'min', label: '最小' },
                  { id: 'none', label: '不限' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleModeChange(opt.id)}
                  className={`rounded px-2 py-0.5 font-medium transition-colors ${
                    mode === opt.id
                      ? 'bg-primary text-white'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {mode !== 'none' ? (
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <label className="block">
                <span className="text-[11px] text-gray-500">
                  {mode === 'min' ? '最小宽度 (px)' : '宽度 (px)'}
                </span>
                <input
                  type="number"
                  min={50}
                  max={4000}
                  inputMode="numeric"
                  value={widthText}
                  onChange={(e) => {
                    setWidthText(e.target.value);
                    applyDimensions(mode, e.target.value, heightText);
                  }}
                  className="mt-1 w-full rounded-md border border-gray-200 bg-surface px-2.5 py-1.5 text-sm text-gray-900 focus:border-primary focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-gray-500">
                  {mode === 'min' ? '最小高度 (px)' : '高度 (px)'}
                </span>
                <input
                  type="number"
                  min={50}
                  max={4000}
                  inputMode="numeric"
                  value={heightText}
                  onChange={(e) => {
                    setHeightText(e.target.value);
                    applyDimensions(mode, widthText, e.target.value);
                  }}
                  className="mt-1 w-full rounded-md border border-gray-200 bg-surface px-2.5 py-1.5 text-sm text-gray-900 focus:border-primary focus:outline-none"
                />
              </label>
            </div>
          ) : (
            <p className="mt-2.5 text-xs text-gray-500">
              保持裁剪区域原像素尺寸输出（超大图仍受 3000px 安全解码限制）。
            </p>
          )}
        </div>

        {/* Format & DPI */}
        <div className="rounded-lg border border-gray-200 bg-paper p-3">
          <span className="block text-xs font-medium text-gray-700">
            输出格式与分辨率 (DPI)
          </span>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[11px] text-gray-500">文件格式</span>
              <select
                value={spec.format}
                onChange={(e) =>
                  handleFormatChange(e.target.value as SupportedFormat)
                }
                className="mt-1 w-full rounded-md border border-gray-200 bg-surface px-2.5 py-1.5 text-sm text-gray-900 focus:border-primary focus:outline-none"
              >
                <option value="jpeg">JPEG (.jpg)</option>
                <option value="png">PNG (.png)</option>
                <option value="webp">WebP (.webp)</option>
              </select>
            </label>
            <label className="block">
              <span className="text-[11px] text-gray-500">DPI（可选）</span>
              <input
                type="number"
                min={72}
                max={1200}
                inputMode="numeric"
                placeholder="如 300"
                value={dpiText}
                onChange={(e) => handleDpiChange(e.target.value)}
                className="mt-1 w-full rounded-md border border-gray-200 bg-surface px-2.5 py-1.5 text-sm text-gray-900 placeholder:text-gray-400 focus:border-primary focus:outline-none"
              />
            </label>
          </div>
          {spec.format === 'webp' && dpiText.trim() !== '' && (
            <p className="mt-1.5 text-[11px] text-warning">
              WebP 容器暂不写入 DPI 头，建议有 DPI 要求时选择 JPEG 或 PNG。
            </p>
          )}
        </div>

        {/* Byte interval */}
        <div className="rounded-lg border border-gray-200 bg-paper p-3">
          <span className="block text-xs font-medium text-gray-700">
            文件大小区间 (KB，可选)
          </span>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[11px] text-gray-500">最小 (KB)</span>
              <input
                type="number"
                min={1}
                step="any"
                inputMode="decimal"
                placeholder="不限"
                value={minKbText}
                onChange={(e) => {
                  setMinKbText(e.target.value);
                  handleBytesChange(e.target.value, maxKbText);
                }}
                className="mt-1 w-full rounded-md border border-gray-200 bg-surface px-2.5 py-1.5 text-sm text-gray-900 placeholder:text-gray-400 focus:border-primary focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-[11px] text-gray-500">最大 (KB)</span>
              <input
                type="number"
                min={1}
                step="any"
                inputMode="decimal"
                placeholder="不限"
                value={maxKbText}
                onChange={(e) => {
                  setMaxKbText(e.target.value);
                  handleBytesChange(minKbText, e.target.value);
                }}
                className="mt-1 w-full rounded-md border border-gray-200 bg-surface px-2.5 py-1.5 text-sm text-gray-900 placeholder:text-gray-400 focus:border-primary focus:outline-none"
              />
            </label>
          </div>
          <p className="mt-1.5 text-[11px] text-gray-500">
            按 1024B 下限 / 1000B 上限保守编码，兼顾各报名系统校验口径。
          </p>
        </div>
      </div>

      {/* Bottom row: noUpscale + share URL button */}
      <div className="flex flex-col gap-3 border-t border-gray-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-gray-700">
          <input
            type="checkbox"
            checked={spec.noUpscale ?? true}
            onChange={(e) =>
              onChange({
                ...spec,
                noUpscale: e.target.checked,
              })
            }
            className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
          />
          <span>禁止低像素放大（原图小于目标像素时直接阻断提示）</span>
        </label>

        <button
          type="button"
          onClick={handleCopyShareLink}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-surface px-3 py-1.5 text-xs font-medium text-gray-700 transition-colors hover:border-primary hover:text-primary"
        >
          {copyStatus === 'copied' ? (
            <>
              <Check className="h-3.5 w-3.5 text-success" />
              <span className="text-success">已复制规格分享链接</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>复制规格分享链接</span>
            </>
          )}
        </button>
      </div>

      {copyStatus === 'fallback' && fallbackShareUrl && (
        <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-paper px-3 py-2 text-xs text-gray-600">
          <Link2 className="h-3.5 w-3.5 shrink-0 text-primary" />
          <input
            type="text"
            readOnly
            value={fallbackShareUrl}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full bg-transparent font-mono text-[11px] text-gray-700 focus:outline-none"
          />
        </div>
      )}
    </div>
  );
}
