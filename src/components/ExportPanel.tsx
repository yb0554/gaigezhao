import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Lock,
  ShieldAlert,
  Smartphone,
} from 'lucide-react';
import { renderFilename } from '../core/encoder';
import type { FlowType, ProcessResult, TargetSpec } from '../core/types';

export interface ExportPanelProps {
  spec: TargetSpec;
  result: ProcessResult | null;
  previewUrl: string | null;
  processing: boolean;
  filenameVars: Record<string, string>;
  onFilenameVarsChange: (nextVars: Record<string, string>) => void;
}

function extractTemplateKeys(pattern: string | undefined): string[] {
  if (!pattern) return [];
  const keys: string[] = [];
  const seen = new Set<string>();
  const regex = /\{([^{}]+)\}/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(pattern)) !== null) {
    const key = match[1]?.trim();
    if (key && !seen.has(key)) {
      seen.add(key);
      keys.push(key);
    }
  }
  return keys;
}

function templateKeyLabel(key: string): string {
  switch (key) {
    case 'id_number':
      return '报名证件号码';
    case 'name':
      return '考生姓名';
    case 'phone':
      return '手机号码';
    default:
      return key;
  }
}

function isCClassFlow(
  flow: FlowType | undefined,
): flow is 'official_app' | 'onsite' | 'receipt' {
  return flow === 'official_app' || flow === 'onsite' || flow === 'receipt';
}

function cClassNotice(flow: 'official_app' | 'onsite' | 'receipt'): {
  title: string;
  body: string;
} {
  switch (flow) {
    case 'official_app':
      return {
        title: 'C 类流程提醒：最终提交须通过官方指定 App / 小程序',
        body: '该场景最终照片提交或实人核验需在官方 App 内完成。此处导出文件仅用于规格预核验或本地留存参考，请以官方 App 内最终提示与审核结果为准。',
      };
    case 'onsite':
      return {
        title: 'C 类流程提醒：最终照片须现场采集拍摄',
        body: '官方规定该环节以现场采集或指定点位拍照为准，不支持自行上传替代现场采像。此处处理结果仅供提前预览尺寸参考。',
      };
    case 'receipt':
      return {
        title: 'C 类流程提醒：最终提交须凭官方照片回执单号',
        body: '该政务/办事场景需要取得有资质照相馆或官方渠道核验后的《照片回执单》及回执编号，不可仅凭普通处理后的图片文件直接办理。',
      };
  }
}

function triggerBlobDownload(url: string, filename: string): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

export default function ExportPanel({
  spec,
  result,
  previewUrl,
  processing,
  filenameVars,
  onFilenameVarsChange,
}: ExportPanelProps) {
  const [isWeChat, setIsWeChat] = useState<boolean>(false);
  const [showForceWarning, setShowForceWarning] = useState<boolean>(false);

  useEffect(() => {
    if (typeof navigator !== 'undefined') {
      setIsWeChat(/MicroMessenger/i.test(navigator.userAgent));
    }
  }, []);

  const templateKeys = extractTemplateKeys(spec.filenamePattern);
  const resolvedFilename =
    result?.filename ??
    renderFilename(spec.filenamePattern, filenameVars, spec.format);

  const isOfficialTool = spec.flow === 'official_tool';
  const primaryLabel = isOfficialTool
    ? '导出预处理源照片（后续需用官方工具审核）'
    : '下载照片';

  const canDownloadValid = Boolean(result?.ok && result.blob && previewUrl && !processing);
  const hasFallbackBlob = Boolean(
    result && !result.ok && result.blob && previewUrl && !processing,
  );

  const cNotice = isCClassFlow(spec.flow) ? cClassNotice(spec.flow) : null;

  const missingVars = templateKeys.filter((k) => !(filenameVars[k] ?? '').trim());

  return (
    <div className="space-y-4">
      {/* C-class prominent flow notice */}
      {cNotice && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
          <div className="flex items-start gap-2.5">
            <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-warning">{cNotice.title}</p>
              <p className="leading-5 text-gray-700">{cNotice.body}</p>
            </div>
          </div>
        </div>
      )}

      {/* Filename template input */}
      {templateKeys.length > 0 && (
        <div className="rounded-xl border border-gray-200 bg-paper p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-sm font-medium text-gray-900">
              <FileText className="h-4 w-4 text-primary" />
              <span>官方文件名模板：{spec.filenamePattern}</span>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] text-success">
              <Lock className="h-3 w-3" />
              仅用于生成本地文件名，不会上传或保存
            </span>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {templateKeys.map((key) => (
              <label key={key} className="block">
                <span className="text-xs text-gray-600">
                  {templateKeyLabel(key)}（替换 <code className="font-mono">{`{${key}}`}</code>）
                </span>
                <input
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={`输入${templateKeyLabel(key)}`}
                  value={filenameVars[key] ?? ''}
                  onChange={(e) =>
                    onFilenameVarsChange({
                      ...filenameVars,
                      [key]: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-gray-200 bg-surface px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:border-primary focus:outline-none"
                />
              </label>
            ))}
          </div>

          {missingVars.length > 0 && (
            <p className="mt-2 text-xs text-warning">
              提示：尚未填写 {missingVars.map(templateKeyLabel).join('、')}，将暂用默认文件名导出。
            </p>
          )}
        </div>
      )}

      {/* Export summary + primary CTA */}
      <div className="rounded-xl border border-gray-200 bg-surface p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 text-sm font-medium text-gray-900">
              {result?.ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
              )}
              <span className="truncate">
                导出文件名：<code className="font-mono text-xs">{resolvedFilename}</code>
              </span>
            </div>
            {result?.actual ? (
              <p className="text-xs text-gray-500">
                {result.actual.format.toUpperCase()} · {result.actual.width ?? '-'}×
                {result.actual.height ?? '-'} px ·{' '}
                {(result.actual.bytes / 1024).toFixed(1)} KB (
                {result.actual.bytes.toLocaleString('en-US')} B)
                {result.actual.dpiX ? ` · ${result.actual.dpiX} DPI` : ''} · EXIF{' '}
                {result.actual.hasExif ? '未清除' : '已清除'}
              </p>
            ) : (
              <p className="text-xs text-gray-500">
                {processing
                  ? '正在生成导出文件并执行二次回读校验...'
                  : '请先完成上方照片导入与检查。'}
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={!canDownloadValid}
            onClick={() => {
              if (previewUrl && result?.ok) {
                triggerBlobDownload(previewUrl, resolvedFilename);
              }
            }}
            className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors ${
              canDownloadValid
                ? 'bg-primary text-white hover:bg-blue-700 cursor-pointer'
                : 'cursor-not-allowed bg-gray-100 text-gray-400'
            }`}
          >
            <Download className="h-4 w-4" />
            <span>{primaryLabel}</span>
          </button>
        </div>

        {/* Conflict details & secondary preview/force option when !result.ok */}
        {result && !result.ok && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50/70 p-3 text-xs">
            <div className="flex items-start gap-2 text-danger">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-1">
                <p className="font-medium">
                  当前导出结果未通过全部硬性规格检查，主下载按钮已禁用：
                </p>
                {result.conflicts.length > 0 ? (
                  <ul className="list-disc space-y-0.5 pl-4 text-gray-700">
                    {result.conflicts.map((c, idx) => (
                      <li key={`${c.code}-${idx}`}>{c.message}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-gray-700">
                    请查看上方“硬性技术规格”中的未通过项并调整原图或规格设置。
                  </p>
                )}

                {hasFallbackBlob && (
                  <div className="pt-1.5">
                    {!showForceWarning ? (
                      <button
                        type="button"
                        onClick={() => setShowForceWarning(true)}
                        className="text-xs font-medium text-gray-600 underline hover:text-gray-900"
                      >
                        我已知晓冲突，查看/保存最接近文件用于对比
                      </button>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2 rounded border border-amber-200 bg-amber-50 p-2 text-amber-900">
                        <span>
                          警告：该文件不符合硬性要求，直接上传大概率被报名系统拒绝。
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (previewUrl) {
                              triggerBlobDownload(previewUrl, resolvedFilename);
                            }
                          }}
                          className="rounded border border-amber-400 bg-white px-2.5 py-1 font-medium text-warning hover:bg-amber-100/50"
                        >
                          仍保存参考文件
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* WeChat / built-in browser fallback */}
      {isWeChat && previewUrl && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <div className="space-y-2.5">
              <p className="leading-5">
                检测到微信内置浏览器，可能拦截直接下载。建议点击右上角在系统浏览器中打开后下载原图，也可长按下方图片保存（注意微信可能二次压缩）
              </p>
              <div className="inline-block rounded-lg border border-amber-200 bg-white p-2">
                <img
                  src={previewUrl}
                  alt="导出照片预览（微信长按保存）"
                  className="max-h-56 w-auto rounded border border-gray-100 object-contain"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
