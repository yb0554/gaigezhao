import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  Palette,
} from 'lucide-react';
import { BG_PRESET_RGB } from '../core/bg-replace';
import type { BgPreset, BgReplaceOption, BgReport } from '../core/types';

export interface BgControlProps {
  value: BgReplaceOption;
  onChange: (next: BgReplaceOption) => void;
  bgReport?: BgReport;
  backgroundOptions?: string[];
  noRetouch?: boolean;
  noRetouchNote?: string;
  requireAlpha?: boolean;
}

const PRESET_META: Array<{
  key: BgPreset;
  label: string;
  swatchStyle: string;
}> = [
  { key: 'white', label: '纯白底', swatchStyle: 'bg-white border-gray-300' },
  { key: 'blue', label: '证件蓝', swatchStyle: 'bg-[#438EDB] border-[#3377BE]' },
  { key: 'red', label: '证件红', swatchStyle: 'bg-[#FF0000] border-[#CC0000]' },
];

const TOLERANCE_MIN = 18;
const TOLERANCE_MAX = 65;

function sameRgb(
  a: [number, number, number],
  b: [number, number, number],
): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

export default function BgControl({
  value,
  onChange,
  bgReport,
  backgroundOptions,
  noRetouch,
  noRetouchNote,
  requireAlpha,
}: BgControlProps) {
  const [expanded, setExpanded] = useState<boolean>(value.enabled);

  const toggleExpanded = () => {
    setExpanded((prev) => !prev);
  };

  const handleToggleEnabled = () => {
    const nextEnabled = !value.enabled;
    if (nextEnabled) {
      setExpanded(true);
    }
    onChange({
      ...value,
      enabled: nextEnabled,
    });
  };

  const handleSelectPreset = (preset: BgPreset) => {
    onChange({
      ...value,
      enabled: true,
      targetRgb: [...BG_PRESET_RGB[preset]] as [number, number, number],
    });
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-surface">
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <button
          type="button"
          onClick={toggleExpanded}
          aria-expanded={expanded}
          className="flex flex-1 items-center gap-2 text-left"
        >
          <Palette className="h-4 w-4 shrink-0 text-primary" />
          <div className="min-w-0">
            <span className="block text-sm font-medium text-gray-900">
              纯色背景替换（可选）
            </span>
            <span className="block text-xs text-gray-500">
              {value.enabled
                ? '已开启本地纯色换底（红 / 白 / 蓝）'
                : '原图底色已符合要求时建议保持关闭'}
            </span>
          </div>
          {expanded ? (
            <ChevronUp className="ml-auto h-4 w-4 shrink-0 text-gray-400" />
          ) : (
            <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-gray-400" />
          )}
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={value.enabled}
          aria-label="开启或关闭纯色换底"
          disabled={Boolean(requireAlpha)}
          onClick={handleToggleEnabled}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
            value.enabled
              ? 'border-primary bg-primary'
              : 'border-gray-300 bg-gray-200'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
              value.enabled ? 'translate-x-5' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {expanded && (
        <div className="space-y-3 border-t border-gray-100 px-4 py-3.5">
          {requireAlpha && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-warning">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                当前规格要求<strong>透明背景 PNG（含 Alpha 通道）</strong>，纯色换底不会生成透明通道，请使用专业人像抠图工具制作透明底 PNG 后再导入核验。
              </span>
            </div>
          )}

          {noRetouch && (
            <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs text-gray-700">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
              <div>
                <span className="font-medium text-gray-900">
                  注意：该场景有“禁止修图”要求
                </span>
                <p className="mt-0.5 text-gray-600">
                  {noRetouchNote
                    ? `${noRetouchNote}。请确认仅替换纯色背景是否被官方系统允许，或直接提交原始纯色底照片。`
                    : '请确认官方是否允许替换背景颜色；部分人脸识别或审核工具会对换底边缘敏感，建议优先使用原始纯色背景拍摄。'}
                </p>
              </div>
            </div>
          )}

          {/* Color presets */}
          <div>
            <div className="flex items-center justify-between text-xs text-gray-600">
              <span>选择目标底色</span>
              {backgroundOptions && backgroundOptions.length > 0 && (
                <span className="text-[11px] text-gray-500">
                  规则建议：{backgroundOptions.join(' / ')}
                </span>
              )}
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {PRESET_META.map((preset) => {
                const rgb = BG_PRESET_RGB[preset.key];
                const isSelected = value.enabled && sameRgb(value.targetRgb, rgb);
                const isRecommended = backgroundOptions?.includes(preset.key);
                return (
                  <button
                    key={preset.key}
                    type="button"
                    disabled={Boolean(requireAlpha)}
                    onClick={() => handleSelectPreset(preset.key)}
                    className={`flex items-center justify-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors disabled:opacity-50 ${
                      isSelected
                        ? 'border-primary bg-blue-50 text-primary'
                        : 'border-gray-200 bg-paper text-gray-700 hover:border-gray-300'
                    }`}
                  >
                    <span
                      className={`h-3.5 w-3.5 rounded-full border ${preset.swatchStyle}`}
                    />
                    <span>{preset.label}</span>
                    {isRecommended && (
                      <span className="rounded bg-emerald-50 px-1 py-0.5 text-[10px] text-success">
                        推荐
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tolerance slider */}
          <div className="rounded-lg border border-gray-200 bg-paper px-3 py-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-gray-700">色彩容差微调</span>
              <span className="font-mono text-gray-600">{value.tolerance}</span>
            </div>
            <input
              type="range"
              min={TOLERANCE_MIN}
              max={TOLERANCE_MAX}
              step={1}
              value={value.tolerance}
              disabled={!value.enabled || Boolean(requireAlpha)}
              onChange={(e) =>
                onChange({
                  ...value,
                  tolerance: Number(e.target.value),
                })
              }
              aria-label="背景替换容差"
              className="mt-2 h-1.5 w-full cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-50"
            />
            <div className="mt-1 flex justify-between text-[11px] text-gray-400">
              <span>{TOLERANCE_MIN}（保守不伤衣物）</span>
              <span>36（默认）</span>
              <span>{TOLERANCE_MAX}（更大范围）</span>
            </div>
          </div>

          {/* Uniformity report */}
          {value.enabled && bgReport && (
            bgReport.isUniform ? (
              <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-success">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  边缘背景均匀度良好（最大色偏 {bgReport.borderMaxDev.toFixed(1)}，已替换约{' '}
                  {(bgReport.replacedRatio * 100).toFixed(1)}% 背景区域）。
                </span>
              </div>
            ) : (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-warning">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  检测到当前背景不够均匀，边缘可能有残留。建议优先使用纯色背景拍摄的原图或先用专业工具换底后再调整规格
                </span>
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
}
