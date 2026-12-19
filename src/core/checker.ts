import { resolveTargetBytes } from './encoder';
import type {
  ActualImageMeta,
  BgReport,
  CheckItem,
  ConflictInfo,
  SupportedFormat,
  TargetSpec,
} from './types';

const LOW_QUALITY_THRESHOLD = 0.45;

function formatBytesText(bytes: number): string {
  const kb = (bytes / 1024).toFixed(1);
  return `${bytes.toLocaleString('en-US')} B (${kb} KB)`;
}

function conflictLabel(code: string): string {
  switch (code) {
    case 'upscale_forbidden':
      return '原图像素不足（禁止放大）';
    case 'below_min_pixels':
      return '原图低于最小像素要求';
    case 'below_min_even_at_q99':
      return '文件体积无法达到下限';
    case 'above_max_even_at_q05':
      return '文件体积超出上限';
    case 'png_below_min_bytes':
    case 'png_above_max_bytes':
      return 'PNG 文件体积不符合区间';
    case 'bytes_range_missed':
      return '文件体积未能落入目标区间';
    default:
      return '规格冲突';
  }
}

function conflictRequiredText(conflict: ConflictInfo): string {
  if (conflict.requiredDims) {
    return `${conflict.requiredDims[0]}×${conflict.requiredDims[1]} px`;
  }
  const { requiredMinBytes, requiredMaxBytes } = conflict;
  if (requiredMinBytes !== undefined && requiredMaxBytes !== undefined) {
    return `${requiredMinBytes}–${requiredMaxBytes} B`;
  }
  if (requiredMinBytes !== undefined) {
    return `≥ ${requiredMinBytes} B`;
  }
  if (requiredMaxBytes !== undefined) {
    return `≤ ${requiredMaxBytes} B`;
  }
  return '满足全部硬性条件';
}

function conflictActualText(conflict: ConflictInfo): string {
  if (conflict.srcDims) {
    return `${conflict.srcDims[0]}×${conflict.srcDims[1]} px`;
  }
  if (conflict.closestBytes !== undefined) {
    return formatBytesText(conflict.closestBytes);
  }
  return '未生成导出文件';
}

function buildBytesRequiredText(
  minBytes: number | undefined,
  maxBytes: number | undefined,
  bytesRaw: string | undefined,
): string {
  let rangeText = '';
  if (minBytes !== undefined && maxBytes !== undefined) {
    rangeText = `${minBytes.toLocaleString('en-US')}–${maxBytes.toLocaleString('en-US')} B`;
  } else if (minBytes !== undefined) {
    rangeText = `≥ ${minBytes.toLocaleString('en-US')} B`;
  } else if (maxBytes !== undefined) {
    rangeText = `≤ ${maxBytes.toLocaleString('en-US')} B`;
  }
  return bytesRaw ? `${bytesRaw}（保守目标 ${rangeText}）` : rangeText;
}

/**
 * Verifies re-read output metadata against `spec` and outputs deterministic
 * H / V / A / P check items.
 */
export function checkResultAgainstSpec(
  actual: ActualImageMeta | undefined,
  spec: TargetSpec,
  conflicts: ConflictInfo[],
  bgReport?: BgReport,
): CheckItem[] {
  const items: CheckItem[] = [];

  // H: Fatal conflicts
  conflicts.forEach((conflict, index) => {
    items.push({
      id: `h_conflict_${index}_${conflict.code}`,
      level: 'H',
      label: conflictLabel(conflict.code),
      requiredText: conflictRequiredText(conflict),
      actualText: conflictActualText(conflict),
      status: 'fail',
      detail: conflict.message,
    });
  });

  if (actual) {
    // H: Format
    const allowedFormats: SupportedFormat[] =
      spec.allowedFormats && spec.allowedFormats.length > 0
        ? spec.allowedFormats
        : [spec.format];
    const formatPass =
      actual.valid &&
      allowedFormats.includes(actual.format as SupportedFormat);
    items.push({
      id: 'h_format',
      level: 'H',
      label: '真实文件格式（魔数复核）',
      requiredText: allowedFormats.map((f) => f.toUpperCase()).join(' / '),
      actualText: actual.valid
        ? actual.format.toUpperCase()
        : `${actual.format.toUpperCase()}（二进制解析异常）`,
      status: formatPass ? 'pass' : 'fail',
    });

    // H: Pixels
    const dimsValid =
      actual.width !== null &&
      actual.height !== null &&
      actual.width > 0 &&
      actual.height > 0;
    const actualDimsText = dimsValid
      ? `${actual.width}×${actual.height} px`
      : '无法读取像素尺寸';

    if (spec.exact) {
      const [ew, eh] = spec.exact;
      const pixelsPass =
        dimsValid && actual.width === ew && actual.height === eh;
      items.push({
        id: 'h_pixels',
        level: 'H',
        label: '像素尺寸（精确要求）',
        requiredText: `${ew}×${eh} px`,
        actualText: actualDimsText,
        status: pixelsPass ? 'pass' : 'fail',
      });
    } else if (spec.min || spec.max) {
      const parts: string[] = [];
      let pixelsPass = dimsValid;
      if (spec.min) {
        parts.push(`≥ ${spec.min[0]}×${spec.min[1]} px`);
        if (dimsValid) {
          pixelsPass =
            pixelsPass &&
            actual.width! >= spec.min[0] &&
            actual.height! >= spec.min[1];
        }
      }
      if (spec.max) {
        parts.push(`≤ ${spec.max[0]}×${spec.max[1]} px`);
        if (dimsValid) {
          pixelsPass =
            pixelsPass &&
            actual.width! <= spec.max[0] &&
            actual.height! <= spec.max[1];
        }
      }
      items.push({
        id: 'h_pixels',
        level: 'H',
        label: '像素尺寸范围',
        requiredText: parts.join(' 且 '),
        actualText: actualDimsText,
        status: pixelsPass ? 'pass' : 'fail',
      });
    } else {
      items.push({
        id: 'h_pixels',
        level: 'H',
        label: '像素尺寸',
        requiredText: '无固定像素限制',
        actualText: actualDimsText,
        status: dimsValid ? 'pass' : 'fail',
      });
    }

    // H: File size interval
    const { minBytes, maxBytes } = resolveTargetBytes(spec);
    if (minBytes !== undefined || maxBytes !== undefined) {
      const bytesPass =
        (minBytes === undefined || actual.bytes >= minBytes) &&
        (maxBytes === undefined || actual.bytes <= maxBytes);
      items.push({
        id: 'h_bytes',
        level: 'H',
        label: '文件大小区间',
        requiredText: buildBytesRequiredText(minBytes, maxBytes, spec.bytesRaw),
        actualText: formatBytesText(actual.bytes),
        status: bytesPass ? 'pass' : 'fail',
      });
    }

    // H: DPI
    if (spec.dpi !== undefined || spec.minDpi !== undefined) {
      const hasDpi = actual.dpiX !== null && actual.dpiY !== null;
      let dpiPass = false;
      let requiredDpiText = '';

      if (spec.dpi !== undefined) {
        requiredDpiText = `${spec.dpi} DPI`;
        dpiPass =
          hasDpi && actual.dpiX === spec.dpi && actual.dpiY === spec.dpi;
      } else if (spec.minDpi !== undefined) {
        requiredDpiText = `≥ ${spec.minDpi} DPI`;
        dpiPass =
          hasDpi &&
          actual.dpiX! >= spec.minDpi &&
          actual.dpiY! >= spec.minDpi;
      }

      items.push({
        id: 'h_dpi',
        level: 'H',
        label: '分辨率（DPI）',
        requiredText: requiredDpiText,
        actualText: hasDpi ? `${actual.dpiX}×${actual.dpiY} DPI` : '未检测到 DPI 标记',
        status: dpiPass ? 'pass' : 'fail',
      });
    }

    // H: Alpha channel
    if (spec.requireAlpha) {
      items.push({
        id: 'h_alpha',
        level: 'H',
        label: '透明通道（Alpha）',
        requiredText: '必须包含 Alpha 透明通道',
        actualText: actual.hasAlpha ? '包含透明通道 (Alpha)' : '不包含透明通道',
        status: actual.hasAlpha ? 'pass' : 'fail',
      });
    }

    // H: EXIF stripped check for JPEG/PNG
    if (actual.format === 'jpeg' || actual.format === 'png') {
      items.push({
        id: 'h_exif',
        level: 'H',
        label: '隐私元数据 / EXIF 清除',
        requiredText: '已清除 EXIF / GPS 元数据',
        actualText: actual.hasExif ? '仍包含 EXIF 数据' : '已清除 (hasExif=false)',
        status: actual.hasExif === false ? 'pass' : 'fail',
      });
    }
  }

  // V: Visual quality (JPEG quality warning)
  if (actual?.format === 'jpeg' && actual.quality !== undefined) {
    const lowQuality = actual.quality < LOW_QUALITY_THRESHOLD;
    items.push({
      id: 'v_quality',
      level: 'V',
      label: 'JPEG 压缩画质评估',
      requiredText: `建议质量参数 ≥ ${LOW_QUALITY_THRESHOLD}`,
      actualText: `q=${actual.quality.toFixed(3)}${lowQuality ? '（画质偏低）' : ''}`,
      status: lowQuality ? 'warn' : 'pass',
      detail: lowQuality
        ? '视觉质量风险：由于目标字节上限极小，当前压缩质量低于 0.45，人像边缘与五官细节可能明显模糊，建议放大预览确认或更换更干净的原图。'
        : undefined,
    });
  }

  // V: Background uniformity check when bg replacement ran
  if (bgReport) {
    items.push({
      id: 'v_bg_uniform',
      level: 'V',
      label: '纯色换底背景均匀度',
      requiredText: '均匀纯色背景',
      actualText: bgReport.isUniform
        ? `均匀纯色（最大色偏 ${bgReport.borderMaxDev.toFixed(1)}，替换 ${(bgReport.replacedRatio * 100).toFixed(1)}%）`
        : `非均匀背景（边缘最大色偏 ${bgReport.borderMaxDev.toFixed(1)}）`,
      status: bgReport.isUniform ? 'pass' : 'warn',
      detail: bgReport.isUniform
        ? undefined
        : '当前照片非均匀纯色背景，建议先使用纯色背景拍摄或使用通用 AI 换底后再来精确调整规格，也可微调容差滑块。',
    });
  }

  // V: Background color & composition manual notes
  if ((spec.backgroundOptions && spec.backgroundOptions.length > 0) || spec.backgroundNote) {
    const bgReq =
      spec.backgroundNote ?? `允许底色：${spec.backgroundOptions!.join(' / ')}`;
    items.push({
      id: 'v_background',
      level: 'V',
      label: '背景颜色与纯度',
      requiredText: bgReq,
      actualText: bgReport
        ? `已执行纯色换底（替换 ${(bgReport.replacedRatio * 100).toFixed(1)}%）`
        : '需目视确认底色纯正无杂物',
      status: 'manual',
      detail:
        spec.backgroundNote && spec.backgroundOptions?.length
          ? `可选底色：${spec.backgroundOptions.join('、')}`
          : undefined,
    });
  }

  if (spec.compositionNotes && spec.compositionNotes.length > 0) {
    items.push({
      id: 'v_composition',
      level: 'V',
      label: '人像构图与着装仪容',
      requiredText: spec.compositionNotes.join('；'),
      actualText: '需本人目视确认构图居中、双眼平视、无遮挡',
      status: 'manual',
    });
  }

  // A: Authenticity
  if (spec.recencyMonths !== undefined && spec.recencyMonths > 0) {
    items.push({
      id: 'a_recency',
      level: 'A',
      label: '拍摄时间真实性',
      requiredText: `本人近 ${spec.recencyMonths} 个月内拍摄`,
      actualText: '需本人承诺确认',
      status: 'manual',
    });
  }

  if (spec.noRetouch) {
    items.push({
      id: 'a_no_retouch',
      level: 'A',
      label: '面部真实性（禁止修图）',
      requiredText:
        spec.noRetouchNote ?? '未美化/修饰/重绘面部，不得改变五官轮廓与特征',
      actualText: '需本人承诺确认',
      status: 'manual',
    });
  }

  // P: Official process
  if (spec.officialTool) {
    const platform = spec.officialTool.platform ?? 'Windows';
    const detailParts = [`运行平台：${platform}（通常仅提供 Windows 桌面端）`];
    if (spec.officialTool.output) {
      detailParts.push(`工具输出：${spec.officialTool.output}`);
    }
    if (spec.officialTool.url) {
      detailParts.push(`官方工具链接：${spec.officialTool.url}`);
    }
    if (spec.officialTool.note) {
      detailParts.push(spec.officialTool.note);
    }

    items.push({
      id: 'p_official_tool',
      level: 'P',
      label: `官方审核工具（${spec.officialTool.name}）`,
      requiredText: `导出预处理源照片后，须在 ${platform} 上使用「${spec.officialTool.name}」审核并保存最终报名文件`,
      actualText: '需本地运行官方工具完成最终处理',
      status: 'manual',
      detail: detailParts.join(' | '),
    });
  }

  if (
    spec.flow === 'official_app' ||
    spec.flow === 'onsite' ||
    spec.flow === 'receipt'
  ) {
    const flowConfig: Record<
      'official_app' | 'onsite' | 'receipt',
      { label: string; requiredText: string }
    > = {
      official_app: {
        label: '官方 App 提交 / 核验流程',
        requiredText: '需通过官方指定 App 提交或完成实人核验，请核对应用内最终要求',
      },
      onsite: {
        label: '现场采集 / 线下确认流程',
        requiredText: '该环节以现场采集或考区统一拍摄为准，本工具导出结果仅供预备参考',
      },
      receipt: {
        label: '官方照片回执流程',
        requiredText: '需按官方规定取得或校验照片回执单，切勿仅凭普通照片直接提交',
      },
    };
    const cfg = flowConfig[spec.flow];
    items.push({
      id: 'p_flow',
      level: 'P',
      label: cfg.label,
      requiredText: cfg.requiredText,
      actualText: '需按官方渠道流程执行',
      status: 'manual',
    });
  }

  if (spec.processNotes && spec.processNotes.length > 0) {
    items.push({
      id: 'p_process_notes',
      level: 'P',
      label: '官方报名流程注意事项',
      requiredText: spec.processNotes.join('；'),
      actualText: '需报名前逐项确认',
      status: 'manual',
    });
  }

  return items;
}
