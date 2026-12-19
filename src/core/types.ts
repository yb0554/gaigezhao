export type ImageFormat = 'jpeg' | 'png' | 'webp' | 'unknown';

export type SupportedFormat = 'jpeg' | 'png' | 'webp';

export type CheckLevel = 'H' | 'V' | 'A' | 'P';

export type CheckStatus = 'pass' | 'fail' | 'warn' | 'manual';

export type FlowType =
  | 'direct_upload'
  | 'official_tool'
  | 'official_app'
  | 'onsite'
  | 'receipt';

export interface OfficialToolInfo {
  name: string;
  platform?: string;
  url?: string;
  output?: string;
  note?: string;
}

export interface TargetSpec {
  exact?: [number, number];
  min?: [number, number];
  max?: [number, number];
  noUpscale?: boolean;
  minBytes?: number;
  maxBytes?: number;
  bytesRaw?: string;
  format: SupportedFormat;
  allowedFormats?: SupportedFormat[];
  dpi?: number;
  minDpi?: number;
  requireAlpha?: boolean;
  flattenBg?: string;
  filenamePattern?: string;
  flow?: FlowType;
  backgroundOptions?: string[];
  backgroundNote?: string;
  compositionNotes?: string[];
  recencyMonths?: number;
  noRetouch?: boolean;
  noRetouchNote?: string;
  officialTool?: OfficialToolInfo;
  processNotes?: string[];
  sourceLabel?: string;
  sourceUrl?: string;
}

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type BgPreset = 'white' | 'blue' | 'red';

export interface BgReplaceOption {
  enabled: boolean;
  targetRgb: [number, number, number];
  tolerance: number;
}

export interface ActualImageMeta {
  valid: boolean;
  format: ImageFormat;
  width: number | null;
  height: number | null;
  bytes: number;
  dpiX: number | null;
  dpiY: number | null;
  hasAlpha: boolean;
  hasExif: boolean;
  quality?: number;
}

export interface CheckItem {
  id: string;
  level: CheckLevel;
  label: string;
  requiredText: string;
  actualText: string;
  status: CheckStatus;
  detail?: string;
}

export interface ConflictInfo {
  code: string;
  message: string;
  closestBytes?: number;
  requiredMinBytes?: number;
  requiredMaxBytes?: number;
  srcDims?: [number, number];
  requiredDims?: [number, number];
}

export interface BgReport {
  isUniform: boolean;
  borderMaxDev: number;
  detectedBgRgb: [number, number, number];
  replacedRatio: number;
}

export interface ProcessResult {
  ok: boolean;
  blob?: Blob;
  bytes?: Uint8Array;
  filename: string;
  actual?: ActualImageMeta;
  checks: CheckItem[];
  conflicts: ConflictInfo[];
  bgReport?: BgReport;
}
