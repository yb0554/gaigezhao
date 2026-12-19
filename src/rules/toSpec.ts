import type {
  BgPreset,
  SupportedFormat,
  TargetSpec,
} from '../core/types';
import type { PhotoRule } from './index';

const BG_HEX_MAP: Record<BgPreset, string> = {
  white: '#FFFFFF',
  blue: '#438EDB',
  red: '#FF0000',
};

const VALID_FORMATS = new Set<SupportedFormat>(['jpeg', 'png', 'webp']);

/**
 * Converts a verified/cataloged `PhotoRule` into an executable `TargetSpec`
 * consumed by the local processing pipeline and UI components.
 */
export function ruleToTargetSpec(rule: PhotoRule): TargetSpec {
  const req = rule.requirements;
  const primarySource = rule.sources[0];

  const allowedFormats =
    req.format?.any_of && req.format.any_of.length > 0
      ? [...req.format.any_of]
      : undefined;

  const format: SupportedFormat = allowedFormats?.[0] ?? 'jpeg';

  const preferredBg = req.background?.preferred;
  const flattenBg =
    preferredBg && preferredBg !== 'transparent'
      ? BG_HEX_MAP[preferredBg]
      : undefined;

  const spec: TargetSpec = {
    format,
    noUpscale: req.pixels?.no_upscale ?? true,
    flow: rule.flow,
  };

  if (req.pixels?.exact) {
    spec.exact = [req.pixels.exact[0], req.pixels.exact[1]];
  }
  if (req.pixels?.min) {
    spec.min = [req.pixels.min[0], req.pixels.min[1]];
  }
  if (req.pixels?.max) {
    spec.max = [req.pixels.max[0], req.pixels.max[1]];
  }

  if (req.bytes?.min !== undefined) {
    spec.minBytes = req.bytes.min;
  }
  if (req.bytes?.max !== undefined) {
    spec.maxBytes = req.bytes.max;
  }
  if (req.bytes?.raw) {
    spec.bytesRaw = req.bytes.raw;
  }

  if (allowedFormats) {
    spec.allowedFormats = allowedFormats;
  }

  if (req.dpi?.exact !== undefined) {
    spec.dpi = req.dpi.exact;
  }
  if (req.dpi?.min !== undefined) {
    spec.minDpi = req.dpi.min;
  }

  if (req.alpha !== undefined) {
    spec.requireAlpha = req.alpha.required;
  }

  if (flattenBg) {
    spec.flattenBg = flattenBg;
  }

  if (req.filename?.pattern) {
    spec.filenamePattern = req.filename.pattern;
  }

  if (req.background?.any_of && req.background.any_of.length > 0) {
    spec.backgroundOptions = [...req.background.any_of];
  }
  if (req.background?.note) {
    spec.backgroundNote = req.background.note;
  }

  if (req.composition?.notes && req.composition.notes.length > 0) {
    spec.compositionNotes = [...req.composition.notes];
  }

  if (req.recency?.months !== undefined) {
    spec.recencyMonths = req.recency.months;
  }

  if (req.no_retouch !== undefined) {
    spec.noRetouch = true;
    if (req.no_retouch.note) {
      spec.noRetouchNote = req.no_retouch.note;
    }
  }

  if (req.official_tool) {
    spec.officialTool = {
      name: req.official_tool.name,
      platform: req.official_tool.platform,
      url: req.official_tool.url,
      output: req.official_tool.output,
      note: req.official_tool.note,
    };
  }

  if (req.process_notes && req.process_notes.length > 0) {
    spec.processNotes = req.process_notes.map((item) => item.text);
  }

  if (primarySource) {
    spec.sourceLabel = primarySource.title;
    spec.sourceUrl = primarySource.url;
  }

  return spec;
}

function parsePositiveInt(raw: string | null, min = 1, max = 10000): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return undefined;
  const num = Number(trimmed);
  if (!Number.isSafeInteger(num) || num < min || num > max) return undefined;
  return num;
}

function parsePositiveNumber(raw: string | null, max = 102400): number | undefined {
  if (!raw) return undefined;
  const num = Number(raw.trim());
  if (!Number.isFinite(num) || num <= 0 || num > max) return undefined;
  return num;
}

function parseFormat(raw: string | null): SupportedFormat | undefined {
  if (!raw) return undefined;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'jpg') return 'jpeg';
  if (VALID_FORMATS.has(normalized as SupportedFormat)) {
    return normalized as SupportedFormat;
  }
  return undefined;
}

function parseBooleanFlag(raw: string | null): boolean | undefined {
  if (!raw) return undefined;
  const normalized = raw.trim().toLowerCase();
  if (normalized === '1' || normalized === 'true' || normalized === 'yes') {
    return true;
  }
  if (normalized === '0' || normalized === 'false' || normalized === 'no') {
    return false;
  }
  return undefined;
}

/**
 * Parses a URL query string into a `TargetSpec` for shareable general-mode links.
 * Returns `null` when no recognized specification parameters are present.
 */
export function parseSpecFromSearchParams(
  params: URLSearchParams,
): TargetSpec | null {
  const recognizedKeys = [
    'w',
    'h',
    'minW',
    'minH',
    'minKB',
    'maxKB',
    'fmt',
    'dpi',
    'noUpscale',
  ];
  const hasAny = recognizedKeys.some((key) => params.has(key));
  if (!hasAny) {
    return null;
  }

  const w = parsePositiveInt(params.get('w'), 50, 4000);
  const h = parsePositiveInt(params.get('h'), 50, 4000);
  const minW = parsePositiveInt(params.get('minW'), 50, 4000);
  const minH = parsePositiveInt(params.get('minH'), 50, 4000);
  const minKB = parsePositiveNumber(params.get('minKB'));
  const maxKB = parsePositiveNumber(params.get('maxKB'));
  const fmt = parseFormat(params.get('fmt'));
  const dpi = parsePositiveInt(params.get('dpi'), 72, 1200);
  const noUpscale = parseBooleanFlag(params.get('noUpscale'));

  const hasValidField =
    (w !== undefined && h !== undefined) ||
    (minW !== undefined && minH !== undefined) ||
    minKB !== undefined ||
    maxKB !== undefined ||
    fmt !== undefined ||
    dpi !== undefined ||
    noUpscale !== undefined;

  if (!hasValidField) {
    return null;
  }

  const spec: TargetSpec = {
    format: fmt ?? 'jpeg',
    noUpscale: noUpscale ?? true,
    flow: 'direct_upload',
  };

  if (w !== undefined && h !== undefined) {
    spec.exact = [w, h];
  } else if (minW !== undefined && minH !== undefined) {
    spec.min = [minW, minH];
  }

  if (minKB !== undefined) {
    spec.minBytes = Math.round(minKB * 1024);
  }
  if (maxKB !== undefined) {
    const conservativeMax = Math.round(maxKB * 1000);
    spec.maxBytes =
      spec.minBytes !== undefined && conservativeMax < spec.minBytes
        ? Math.round(maxKB * 1024)
        : conservativeMax;
  }

  if (dpi !== undefined) {
    spec.dpi = dpi;
  }

  return spec;
}

function formatKbParam(bytes: number, divisor: number): string {
  const val = bytes / divisor;
  return Number.isInteger(val) ? String(val) : String(Number(val.toFixed(2)));
}

/**
 * Serializes a `TargetSpec` into URL search parameters (without leading `?`).
 */
export function serializeSpecToSearchParams(spec: TargetSpec): string {
  const params = new URLSearchParams();

  if (spec.exact) {
    params.set('w', String(spec.exact[0]));
    params.set('h', String(spec.exact[1]));
  } else if (spec.min) {
    params.set('minW', String(spec.min[0]));
    params.set('minH', String(spec.min[1]));
  }

  if (spec.minBytes !== undefined && spec.minBytes > 0) {
    params.set('minKB', formatKbParam(spec.minBytes, 1024));
  }
  if (spec.maxBytes !== undefined && spec.maxBytes > 0) {
    params.set('maxKB', formatKbParam(spec.maxBytes, 1000));
  }

  params.set('fmt', spec.format);

  const dpi = spec.dpi ?? spec.minDpi;
  if (dpi !== undefined && dpi > 0) {
    params.set('dpi', String(dpi));
  }

  if (spec.noUpscale !== undefined) {
    params.set('noUpscale', spec.noUpscale ? '1' : '0');
  }

  return params.toString();
}
