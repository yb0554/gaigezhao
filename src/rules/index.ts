export type RuleScene = 'exam' | 'civil' | 'general';

export type RuleFlow =
  | 'direct_upload'
  | 'official_tool'
  | 'official_app'
  | 'onsite'
  | 'receipt';

export type RuleStatus = 'verified' | 'unverified' | 'expired' | 'superseded';

export type RuleFormat = 'jpeg' | 'png' | 'webp';

export type RuleBackgroundColor = 'white' | 'blue' | 'red' | 'transparent';

export type RuleCredibility = 'official' | 'official_regional' | 'secondary';

export interface RuleScope {
  year?: number | null;
  region: string;
  region_label?: string;
  batch?: string | null;
  applies_to?: string | null;
}

export interface PixelRequirement {
  level: 'H';
  exact?: [number, number];
  min?: [number, number];
  max?: [number, number];
  aspect?: string;
  no_upscale?: boolean;
  note?: string;
}

export interface ByteRequirement {
  level: 'H';
  raw: string;
  min?: number;
  max?: number;
  note?: string;
}

export interface FormatRequirement {
  level: 'H';
  any_of: RuleFormat[];
  extension?: string;
}

export interface DpiRequirement {
  level: 'H' | 'V';
  exact?: number;
  min?: number;
}

export interface AlphaRequirement {
  level: 'H';
  required: boolean;
  note?: string;
}

export interface BackgroundRequirement {
  level: 'H' | 'V';
  any_of: RuleBackgroundColor[];
  preferred?: RuleBackgroundColor;
  allow_replace?: boolean;
  note?: string;
}

export interface FilenameRequirement {
  level: 'H';
  pattern: string;
  note?: string;
}

export interface CompositionRequirement {
  level: 'V';
  notes: string[];
}

export interface RecencyRequirement {
  level: 'A';
  months: number;
}

export interface NoRetouchRequirement {
  level: 'A';
  note?: string;
}

export interface OfficialToolRequirement {
  level: 'P';
  name: string;
  platform?: string;
  url?: string;
  output?: string;
  note?: string;
}

export interface ProcessNote {
  level: 'P';
  text: string;
}

export interface RuleRequirements {
  pixels?: PixelRequirement;
  bytes?: ByteRequirement;
  format?: FormatRequirement;
  dpi?: DpiRequirement;
  alpha?: AlphaRequirement;
  background?: BackgroundRequirement;
  filename?: FilenameRequirement;
  composition?: CompositionRequirement;
  recency?: RecencyRequirement;
  no_retouch?: NoRetouchRequirement;
  official_tool?: OfficialToolRequirement;
  process_notes?: ProcessNote[];
}

export interface RuleSource {
  title: string;
  url: string;
  publisher?: string;
  published?: string | null;
  checked: string;
  credibility: RuleCredibility;
  quote?: string;
}

export interface RuleFaqItem {
  q: string;
  a: string;
}

export interface PhotoRule {
  id: string;
  scene: RuleScene;
  name: string;
  aliases?: string[];
  authority: string;
  scope: RuleScope;
  flow: RuleFlow;
  status: RuleStatus;
  valid_from?: string | null;
  valid_until?: string | null;
  requirements: RuleRequirements;
  sources: RuleSource[];
  unverified?: string[];
  faq?: RuleFaqItem[];
  notes?: string;
}

const ruleModules = import.meta.glob<PhotoRule>('../../rules/data/*.json', {
  eager: true,
  import: 'default',
});

const ALL_RULES: PhotoRule[] = Object.values(ruleModules).sort((a, b) =>
  a.id.localeCompare(b.id)
);

const RULES_BY_ID = new Map<string, PhotoRule>(
  ALL_RULES.map((rule) => [rule.id, rule])
);

export function getAllRules(): PhotoRule[] {
  return [...ALL_RULES];
}

export function getRuleById(id: string): PhotoRule | undefined {
  return RULES_BY_ID.get(id);
}

export function searchRules(query: string, scene?: RuleScene): PhotoRule[] {
  const normalizedQuery = query.trim().toLowerCase();
  const baseList = scene
    ? ALL_RULES.filter((rule) => rule.scene === scene)
    : ALL_RULES;

  if (!normalizedQuery) {
    return [...baseList];
  }

  return baseList.filter((rule) => {
    const candidates = [
      rule.id,
      rule.name,
      rule.authority,
      rule.scope.region_label,
      rule.scope.batch,
      rule.scope.applies_to,
      ...(rule.aliases ?? []),
    ];

    return candidates.some(
      (field) =>
        typeof field === 'string' &&
        field.toLowerCase().includes(normalizedQuery)
    );
  });
}

function toIsoDateString(today: string | Date): string {
  if (typeof today === 'string') {
    return today.slice(0, 10);
  }
  return today.toISOString().slice(0, 10);
}

export function isRuleExpired(
  rule: PhotoRule,
  today: string | Date = new Date()
): boolean {
  if (rule.status === 'expired') {
    return true;
  }

  if (!rule.valid_until) {
    return false;
  }

  const todayStr = toIsoDateString(today);
  return todayStr > rule.valid_until;
}
