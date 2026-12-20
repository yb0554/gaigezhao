import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { getAllRules, type PhotoRule, type RuleBackgroundColor, type RuleFlow } from '../rules/index';
import { GITHUB_REPO_URL, SITE_DESCRIPTION, SITE_TITLE, formatLinkUrl } from '../lib/site';

const BG_MAP: Record<RuleBackgroundColor, string> = {
  white: '白底',
  blue: '蓝底',
  red: '红底',
  transparent: '透明',
};

function flowLabel(flow: RuleFlow): string {
  switch (flow) {
    case 'direct_upload':
      return '直接上传';
    case 'official_tool':
      return '需官方工具预处理';
    case 'official_app':
    case 'onsite':
    case 'receipt':
      return '官方 App / 现场采集';
  }
}

function formatRuleBlock(rule: PhotoRule): string {
  const { requirements: req } = rule;
  const lines: string[] = [
    `### ${rule.name}`,
    '',
    `- 规则页面: ${formatLinkUrl(`/exams/${rule.id}/`)}`,
    `- 一键套用工作台: ${formatLinkUrl(`/?rule=${encodeURIComponent(rule.id)}#workbench`)}`,
    `- 规则 ID: \`${rule.id}\``,
    `- 主管/发布机构: ${rule.authority}`,
    `- 适用范围: ${[rule.scope.year ? `${rule.scope.year}年` : null, rule.scope.region_label ?? rule.scope.region, rule.scope.batch ?? null, rule.scope.applies_to ?? null].filter(Boolean).join(' · ')}`,
    `- 处理流程: ${flowLabel(rule.flow)}`,
  ];

  if (rule.aliases?.length) {
    lines.push(`- 常见简称: ${rule.aliases.join('、')}`);
  }
  if (req.pixels) {
    const px = req.pixels.exact
      ? `${req.pixels.exact[0]}×${req.pixels.exact[1]} px（精确）`
      : [
          req.pixels.min ? `最小 ${req.pixels.min[0]}×${req.pixels.min[1]} px` : null,
          req.pixels.max ? `最大 ${req.pixels.max[0]}×${req.pixels.max[1]} px` : null,
        ]
          .filter(Boolean)
          .join('，') || '见说明';
    const extra = [req.pixels.aspect ? `比例 ${req.pixels.aspect}` : null, req.pixels.note ?? null]
      .filter(Boolean)
      .join('；');
    lines.push(`- 像素尺寸: ${px}${extra ? `（${extra}）` : ''}`);
  }
  if (req.bytes) {
    const extra = [
      req.bytes.min !== undefined ? `下限 ${req.bytes.min} B` : null,
      req.bytes.max !== undefined ? `上限 ${req.bytes.max} B` : null,
      req.bytes.note ?? null,
    ]
      .filter(Boolean)
      .join('；');
    lines.push(`- 文件大小: ${req.bytes.raw}${extra ? `（${extra}）` : ''}`);
  }
  if (req.format?.any_of?.length) {
    lines.push(
      `- 文件格式: ${req.format.any_of.map((f) => f.toUpperCase()).join(' / ')}${req.format.extension ? `（扩展名：${req.format.extension}）` : ''}`,
    );
  }
  if (req.dpi) {
    const dpiText =
      req.dpi.exact !== undefined
        ? `精确 ${req.dpi.exact} DPI`
        : req.dpi.min !== undefined
          ? `≥ ${req.dpi.min} DPI`
          : '未限制';
    lines.push(`- 分辨率: ${dpiText}`);
  }
  if (req.background?.any_of?.length) {
    const bgText = req.background.any_of.map((c) => BG_MAP[c]).join(' / ');
    const pref = req.background.preferred ? `（推荐：${BG_MAP[req.background.preferred]}）` : '';
    lines.push(`- 背景底色: ${bgText}${pref}`);
  }
  if (req.filename) {
    lines.push(`- 文件命名: ${req.filename.pattern}${req.filename.note ? `（${req.filename.note}）` : ''}`);
  }
  if (req.official_tool) {
    lines.push(
      `- 官方处理工具: ${req.official_tool.name}${req.official_tool.platform ? `（平台：${req.official_tool.platform}）` : ''}${req.official_tool.url ? ` ${req.official_tool.url}` : ''}`,
    );
  }
  if (req.composition?.notes?.length) {
    lines.push(`- 构图与仪表: ${req.composition.notes.join('；')}`);
  }
  if (req.process_notes?.length) {
    lines.push(`- 流程提示: ${req.process_notes.map((n) => n.text).join('；')}`);
  }
  if (rule.notes) {
    lines.push(`- 补充说明: ${rule.notes}`);
  }
  if (rule.unverified?.length) {
    lines.push(`- 暂未核实项: ${rule.unverified.join('；')}`);
  }
  if (rule.sources.length) {
    lines.push('- 官方原文来源:');
    for (const src of rule.sources) {
      lines.push(
        `  - [${src.title}](${src.url})（发布方：${src.publisher ?? rule.authority}，核对日期：${src.checked}）`,
      );
    }
  }
  if (rule.faq?.length) {
    lines.push('- 常见问题:');
    for (const item of rule.faq) {
      lines.push(`  - Q: ${item.q}`);
      lines.push(`    A: ${item.a}`);
    }
  }
  return lines.join('\n');
}

export const GET: APIRoute = async () => {
  const rules = getAllRules();
  const guides = (await getCollection('guides')).sort(
    (a, b) => b.data.publishedAt.getTime() - a.data.publishedAt.getTime(),
  );

  const header = [
    `# ${SITE_TITLE} — 完整官方规格与实操指南`,
    '',
    `> ${SITE_DESCRIPTION}`,
    '',
    `- 首页工作台: ${formatLinkUrl('/')}`,
    `- 规则目录: ${formatLinkUrl('/exams/')}`,
    `- 通用工具: ${formatLinkUrl('/tool/')}`,
    `- 结构化 JSON: ${formatLinkUrl('/rules.json')}`,
    `- 精简索引: ${formatLinkUrl('/llms.txt')}`,
    `- 开源仓库: ${GITHUB_REPO_URL}`,
    `- 规则总数: ${rules.length}`,
    '',
    '---',
    '',
    '## 全部考试与证件照规则明细',
    '',
  ].join('\n');

  const rulesSection = rules.map(formatRuleBlock).join('\n\n---\n\n');

  const guidesSection = [
    '',
    '---',
    '',
    '## 实操指南',
    '',
    ...guides.map(
      (g) =>
        `### ${g.data.title}\n\n- 链接: ${formatLinkUrl(`/guides/${g.id}/`)}\n- 分类: ${g.data.category}\n- 摘要: ${g.data.description}\n- 标签: ${g.data.tags.join('、')}`,
    ),
    '',
  ].join('\n');

  return new Response(`${header}${rulesSection}\n${guidesSection}`, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
    },
  });
};
