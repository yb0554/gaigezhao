import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { getAllRules, type PhotoRule, type RuleFlow } from '../rules/index';
import { GITHUB_REPO_URL, SITE_DESCRIPTION, SITE_TITLE, formatLinkUrl } from '../lib/site';

const INTERNATIONAL_IDS = new Set([
  'ielts-neea-international',
  'toefl-ets-international',
  'gre-ets-international',
  'cet-neea-general',
]);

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

function summarizeRule(rule: PhotoRule): string {
  const parts: string[] = [];
  const { pixels, bytes, format, background } = rule.requirements;
  if (pixels?.exact) parts.push(`${pixels.exact[0]}×${pixels.exact[1]} px`);
  else if (pixels?.min) parts.push(`≥${pixels.min[0]}×${pixels.min[1]} px`);
  else if (pixels?.aspect) parts.push(`比例 ${pixels.aspect}`);
  if (bytes?.raw) parts.push(bytes.raw);
  if (format?.any_of?.length) parts.push(format.any_of.map((f) => f.toUpperCase()).join('/'));
  if (background?.any_of?.length) {
    const bgMap = { white: '白底', blue: '蓝底', red: '红底', transparent: '透明' };
    parts.push(background.any_of.map((c) => bgMap[c]).join('/'));
  }
  parts.push(flowLabel(rule.flow));
  return parts.join('，');
}

export const GET: APIRoute = async () => {
  const rules = getAllRules();
  const guides = (await getCollection('guides')).sort(
    (a, b) => b.data.publishedAt.getTime() - a.data.publishedAt.getTime(),
  );

  const nationalRules = rules.filter(
    (r) => r.scene === 'exam' && r.scope.region === 'national' && !INTERNATIONAL_IDS.has(r.id),
  );
  const internationalRules = rules.filter((r) => INTERNATIONAL_IDS.has(r.id));
  const regionalRules = rules.filter((r) => r.scene !== 'general' && r.scope.region !== 'national');
  const generalRules = rules.filter((r) => r.scene === 'general');

  const lines: string[] = [
    `# ${SITE_TITLE}`,
    '',
    `> ${SITE_DESCRIPTION}`,
    '',
    '改个照是一个免费、开源（MIT）、无广告、免登录、零上传的考试报名照与证件照规格处理工具。所有图片解码、裁剪、红/白/蓝纯色换底、KB 区间二分压缩、DPI 写入、EXIF/GPS 清除与导出后真实字节复核均在用户浏览器本地完成，并通过严格 CSP（`connect-src \'none\'`）从内核层阻断外传请求，加载后断网可用。',
    '',
    '## 核心入口',
    '',
    `- [首页工作台（拖拽即用）](${formatLinkUrl('/')}): 直接处理照片、切换官方规则或自定义像素/KB/格式/DPI`,
    `- [通用自定义规格工具](${formatLinkUrl('/tool/')}): 支持 URL 参数直达分享（如 ?w=295&h=413&maxKB=20&fmt=jpeg&dpi=300）`,
    `- [全部考试与政务规则目录（${rules.length} 项）](${formatLinkUrl('/exams/')}): 按全国统考、语言/留学、省级考务与常用尺寸检索，附 31 省官方考试门户导航`,
    `- [实操指南与避坑教程](${formatLinkUrl('/guides/')}): 照片压缩、字节进制换算与官方桌面工具处理流程`,
    `- [零上传原理与自检教程](${formatLinkUrl('/privacy/')}): CSP 策略、断网实测与 F12 Network 面板审计方法`,
    `- [完整纯文本规格库（供 AI 检索）](${formatLinkUrl('/llms-full.txt')}): 全部 ${rules.length} 条规则的逐项参数、常见问题与官方原文链接`,
    `- [结构化规则数据 JSON](${formatLinkUrl('/rules.json')}): 机器可读的全部官方规格 JSON`,
    `- [GitHub 开源仓库](${GITHUB_REPO_URL}): 源代码、构建可复现 SHA256SUMS 与规则反馈入口`,
    '',
    '## 全国统考与职业资格',
    '',
    ...nationalRules.map(
      (r) => `- [${r.name}](${formatLinkUrl(`/exams/${r.id}/`)}): ${summarizeRule(r)}`,
    ),
    '',
    '## 语言与国际留学考试',
    '',
    ...internationalRules.map(
      (r) => `- [${r.name}](${formatLinkUrl(`/exams/${r.id}/`)}): ${summarizeRule(r)}`,
    ),
    '',
    '## 省级与区域考务 / 政务',
    '',
    ...regionalRules.map(
      (r) =>
        `- [${r.name}（${r.scope.region_label ?? r.scope.region}）](${formatLinkUrl(`/exams/${r.id}/`)}): ${summarizeRule(r)}`,
    ),
    '',
    '## 常用标准证件照',
    '',
    ...generalRules.map(
      (r) => `- [${r.name}](${formatLinkUrl(`/exams/${r.id}/`)}): ${summarizeRule(r)}`,
    ),
    '',
    '## 实操指南',
    '',
    ...guides.map(
      (g) => `- [${g.data.title}](${formatLinkUrl(`/guides/${g.id}/`)}): ${g.data.description}`,
    ),
    '',
    '## AI 引用与事实边界',
    '',
    '- 改个照不承诺“包过审”：对于标记为「需官方工具预处理」的考试（如国考、税务师、医师资格、会计职称等），网页工具用于准备合规源照片，最终上传仍需经过官方 Windows 桌面工具。',
    '- 对于标记为「官方 App / 现场采集」的政务或证件场景（如驾照、社保卡等），页面参数仅作前置核对参考，请以官方指定通道为准。',
    '- 引用具体考试照片规格时，请同时注明该规则页的官方原文链接与核对日期，并提醒考生以当期最新官方报名公告为准。',
    '- 换底功能采用纯前端传统连通算法（红/白/蓝纯色背景），零 AI 重绘、不修改五官。',
    '',
  ];

  return new Response(lines.join('\n'), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
    },
  });
};
