import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Info,
  Monitor,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type {
  CheckItem,
  CheckLevel,
  CheckStatus,
  ConflictInfo,
  TargetSpec,
} from '../core/types';

export interface CheckReportProps {
  spec: TargetSpec;
  checks: CheckItem[];
  conflicts: ConflictInfo[];
  processing?: boolean;
}

const LEVEL_META: Record<
  CheckLevel,
  { title: string; subtitle: string; badgeClass: string }
> = {
  H: {
    title: '硬性技术规格',
    subtitle: '由导出文件二进制回读自动复核，必须全部通过',
    badgeClass: 'bg-blue-50 text-primary border-blue-200',
  },
  V: {
    title: '视觉质量建议',
    subtitle: '画质、底色与构图等目视评估项',
    badgeClass: 'bg-amber-50 text-warning border-amber-200',
  },
  A: {
    title: '需本人确认的真实性要求',
    subtitle: '拍摄时间与真实面部承诺，请报名者本人确认',
    badgeClass: 'bg-gray-100 text-gray-700 border-gray-200',
  },
  P: {
    title: '官方流程限制',
    subtitle: '官方工具、App 核验或现场采集等渠道约束',
    badgeClass: 'bg-blue-50 text-primary border-blue-200',
  },
};

const LEVEL_ORDER: CheckLevel[] = ['H', 'V', 'A', 'P'];

function StatusIcon({ status }: { status: CheckStatus }) {
  switch (status) {
    case 'pass':
      return <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />;
    case 'fail':
      return <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />;
    case 'warn':
      return <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />;
    case 'manual':
      return <ClipboardCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />;
  }
}

function statusPill(status: CheckStatus): { label: string; className: string } {
  switch (status) {
    case 'pass':
      return {
        label: '通过',
        className: 'bg-emerald-50 text-success border-emerald-200',
      };
    case 'fail':
      return {
        label: '未通过',
        className: 'bg-red-50 text-danger border-red-200',
      };
    case 'warn':
      return {
        label: '建议留意',
        className: 'bg-amber-50 text-warning border-amber-200',
      };
    case 'manual':
      return {
        label: '人工确认',
        className: 'bg-blue-50 text-primary border-blue-200',
      };
  }
}

export default function CheckReport({
  spec,
  checks,
  conflicts,
  processing = false,
}: CheckReportProps) {
  const grouped: Record<CheckLevel, CheckItem[]> = {
    H: [],
    V: [],
    A: [],
    P: [],
  };

  for (const item of checks) {
    grouped[item.level].push(item);
  }

  const showOfficialToolBox = spec.flow === 'official_tool';
  const toolName = spec.officialTool?.name ?? '官方照片审核处理工具';
  const toolPlatform = spec.officialTool?.platform ?? 'Windows';

  return (
    <div className="space-y-4">
      {/* B-class official tool highlight box */}
      {showOfficialToolBox && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4">
          <div className="flex items-start gap-3">
            <Monitor className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
            <div className="min-w-0 flex-1 space-y-1.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-gray-900">
                  B 类流程：须配合官方桌面审核工具（{toolName}）
                </span>
                <span className="rounded border border-blue-200 bg-white px-2 py-0.5 text-[11px] font-medium text-primary">
                  运行平台：{toolPlatform}
                </span>
              </div>
              <p className="leading-5 text-gray-700">
                本页面仅用于预处理与核对源照片规格，不替代官方审核工具。请先导出预处理源照片，再在{' '}
                <strong>{toolPlatform}</strong> 环境下使用「{toolName}」检测并生成最终上传文件。
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-0.5">
                {spec.officialTool?.output && (
                  <span className="text-gray-600">
                    工具输出：<code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px]">{spec.officialTool.output}</code>
                  </span>
                )}
                {spec.officialTool?.url && (
                  <a
                    href={spec.officialTool.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                  >
                    官方工具说明 / 下载页面
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
              {spec.officialTool?.note && (
                <p className="text-gray-600">补充说明：{spec.officialTool.note}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Prominent conflict alert */}
      {conflicts.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-danger"
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-1.5">
              <p className="text-sm font-semibold">
                发现 {conflicts.length} 项硬性规格冲突，当前照片暂不可直接用于报名提交
              </p>
              <ul className="list-disc space-y-1 pl-4 text-gray-800">
                {conflicts.map((conflict, idx) => (
                  <li key={`${conflict.code}-${idx}`}>
                    <span>{conflict.message}</span>
                    {conflict.closestBytes !== undefined && (
                      <span className="ml-1 font-mono text-[11px] text-gray-600">
                        （最接近体积 {conflict.closestBytes.toLocaleString('en-US')} B）
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Grouped H/V/A/P check items */}
      {checks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-200 bg-paper p-6 text-center text-xs text-gray-500">
          {processing
            ? '正在本地处理并回读检验导出文件字节...'
            : '导入照片后，系统将对导出结果进行二进制魔数、像素、字节区间、DPI 与 EXIF 清除的逐项复核。'}
        </div>
      ) : (
        <div className="space-y-3">
          {LEVEL_ORDER.map((level) => {
            const items = grouped[level];
            if (items.length === 0) return null;
            const meta = LEVEL_META[level];
            return (
              <section
                key={level}
                className="overflow-hidden rounded-xl border border-gray-200 bg-surface"
              >
                <header className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 bg-paper px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold ${meta.badgeClass}`}
                    >
                      {level}
                    </span>
                    <h4 className="text-sm font-medium text-gray-900">
                      {meta.title}
                    </h4>
                  </div>
                  <span className="text-[11px] text-gray-500">{meta.subtitle}</span>
                </header>

                <ul className="divide-y divide-gray-100">
                  {items.map((item) => {
                    const pill = statusPill(item.status);
                    return (
                      <li key={item.id} className="px-4 py-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-start gap-2.5">
                            <StatusIcon status={item.status} />
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-gray-900">
                                {item.label}
                              </p>
                              <div className="mt-1 grid grid-cols-1 gap-x-4 gap-y-0.5 text-xs text-gray-600 sm:grid-cols-2">
                                <p>
                                  <span className="text-gray-400">规格要求：</span>
                                  <span className="text-gray-700">{item.requiredText}</span>
                                </p>
                                <p>
                                  <span className="text-gray-400">实测结果：</span>
                                  <span
                                    className={
                                      item.status === 'fail'
                                        ? 'font-medium text-danger'
                                        : item.status === 'warn'
                                          ? 'font-medium text-warning'
                                          : 'text-gray-800'
                                    }
                                  >
                                    {item.actualText}
                                  </span>
                                </p>
                              </div>
                              {item.detail && (
                                <p className="mt-1.5 rounded-md bg-paper px-2.5 py-1.5 text-xs leading-5 text-gray-600">
                                  {item.detail}
                                </p>
                              )}
                            </div>
                          </div>

                          <span
                            className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${pill.className}`}
                          >
                            {pill.label}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      {/* Official source attribution */}
      {spec.sourceUrl && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 bg-paper px-3.5 py-2.5 text-xs text-gray-600">
          <Info className="h-3.5 w-3.5 shrink-0 text-primary" />
          <span>规则依据：</span>
          <a
            href={spec.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
          >
            {spec.sourceLabel ?? spec.sourceUrl}
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      )}
    </div>
  );
}
