import { describe, expect, it } from 'vitest';
import {
  getAllRules,
  getRuleById,
  isRuleExpired,
  searchRules,
  type PhotoRule,
} from '../src/rules/index';

const EXPECTED_IDS = [
  'anhui-apta-2026',
  'beijing-ntce-2026',
  'cet-neea-general',
  'chongqing-sydw-2026q4',
  'cpa-2026-national',
  'cpta-professional-national',
  'driver-license-beijing',
  'fakao-2026-national',
  'fujian-ruankao',
  'gansu-gaj-2026',
  'general-1inch',
  'general-2inch',
  'general-small-1inch',
  'gre-ets-international',
  'guangdong-gwy-rsks',
  'guangxi-xf-2026',
  'guangzhou-shebaoka',
  'gwy-2027-central-confirm',
  'hainan-ntce-2026h2',
  'hainan-zhongkao-2025',
  'henan-erzaojia-2026',
  'hubei-ntce-2026',
  'hunan-xuandiao-2026',
  'ielts-neea-international',
  'jilin-sydw-2026',
  'kaoyan-chsi-national',
  'kjzc-mof-current',
  'liaoning-erjian-rsks',
  'ncre-2025h1-shenzhen',
  'neimenggu-rsks-tool',
  'ningxia-linxuan-2024',
  'ntce-2026h2-hlj',
  'psc-202605-shanghai',
  'ruankao-national',
  'shaanxi-ntce-2026h2',
  'shandong-gwy-2026',
  'shandong-xf-2026',
  'shanxi-rsks-tool',
  'shenzhen-rsks-tool',
  'sichuan-ntce-2026h2',
  'suzhou-sydw-2026-jiangsu',
  'tax-2026-national',
  'toefl-ets-international',
  'weisheng-21wecan-national',
  'xizang-ntce-2025h2',
  'yishi-nmec-current',
  'yunnan-gwy-2027-confirm',
  'zhejiang-gwy-zjks',
];

describe('rules loader and queries', () => {
  it('loads all 48 rules statically', () => {
    const rules = getAllRules();
    expect(rules).toHaveLength(48);
    expect(rules.map((r) => r.id)).toEqual(EXPECTED_IDS);
  });

  it('retrieves a rule by id and returns undefined for unknown id', () => {
    const cpa = getRuleById('cpa-2026-national');
    expect(cpa).toBeDefined();
    expect(cpa?.name).toBe('注册会计师全国统一考试');
    expect(cpa?.requirements.pixels?.exact).toEqual([178, 220]);
    expect(cpa?.requirements.bytes?.min).toBe(2048);
    expect(cpa?.requirements.bytes?.max).toBe(20000);
    expect(cpa?.requirements.dpi?.min).toBe(96);

    const driver = getRuleById('driver-license-beijing');
    expect(driver?.flow).toBe('official_app');
    expect(driver?.requirements.alpha?.required).toBe(true);
    expect(driver?.requirements.format?.any_of).toEqual(['png']);

    expect(getRuleById('non-existent-rule')).toBeUndefined();
  });

  it('searches rules by name, alias, and scene', () => {
    const byName = searchRules('普通话');
    expect(byName.map((r) => r.id)).toEqual(['psc-202605-shanghai']);

    const byAlias = searchRules('cpa');
    expect(byAlias.map((r) => r.id)).toEqual(['cpa-2026-national']);

    const byAliasChinese = searchRules('国考');
    expect(byAliasChinese.map((r) => r.id)).toEqual([
      'gwy-2027-central-confirm',
      'yunnan-gwy-2027-confirm',
    ]);

    const generalOnly = searchRules('', 'general');
    expect(generalOnly.map((r) => r.id)).toEqual([
      'general-1inch',
      'general-2inch',
      'general-small-1inch',
    ]);

    const generalFiltered = searchRules('一寸', 'general');
    expect(generalFiltered.map((r) => r.id)).toEqual([
      'general-1inch',
      'general-small-1inch',
    ]);

    const wrongScene = searchRules('一寸', 'civil');
    expect(wrongScene).toEqual([]);
  });

  it('evaluates rule expiration for status, past/future valid_until, and null valid_until', () => {
    const ncre = getRuleById('ncre-2025h1-shenzhen') as PhotoRule;
    expect(ncre.status).toBe('expired');
    expect(isRuleExpired(ncre, '2025-01-01')).toBe(true);

    const psc = getRuleById('psc-202605-shanghai') as PhotoRule;
    expect(psc.valid_until).toBe('2026-06-30');
    expect(isRuleExpired(psc, '2026-06-30')).toBe(false);
    expect(isRuleExpired(psc, '2026-07-01')).toBe(true);
    expect(isRuleExpired(psc, new Date('2026-05-15T00:00:00Z'))).toBe(false);

    const oneInch = getRuleById('general-1inch') as PhotoRule;
    expect(oneInch.valid_until).toBeNull();
    expect(isRuleExpired(oneInch, '2099-01-01')).toBe(false);
  });
});
