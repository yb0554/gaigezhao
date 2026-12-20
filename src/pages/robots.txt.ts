import type { APIRoute } from 'astro';
import { formatLinkUrl, resolveSiteUrl } from '../lib/site';

export const GET: APIRoute = () => {
  const sitemapUrl = resolveSiteUrl('/sitemap.xml');
  const aiBots = [
    'OAI-SearchBot',
    'GPTBot',
    'ChatGPT-User',
    'ClaudeBot',
    'Claude-User',
    'PerplexityBot',
    'Google-Extended',
    'Applebot-Extended',
    'Bytespider',
    'DuckAssistBot',
    'meta-externalagent',
  ];

  const lines: string[] = [
    '# 改个照（GaiGeZhao）— 允许主流搜索引擎与 AI 检索引用',
    `# LLMs index: ${formatLinkUrl('/llms.txt')}`,
    `# LLMs full specs: ${formatLinkUrl('/llms-full.txt')}`,
    `# Structured rules JSON: ${formatLinkUrl('/rules.json')}`,
    '',
    'User-agent: *',
    'Allow: /',
    '',
    '# Search engines (explicitly allowed)',
    'User-agent: Googlebot',
    'Allow: /',
    '',
    'User-agent: Bingbot',
    'Allow: /',
    '',
    'User-agent: Baiduspider',
    'Allow: /',
    '',
    'User-agent: Sogou web spider',
    'Allow: /',
    '',
    'User-agent: 360Spider',
    'Allow: /',
    '',
    'User-agent: YisouSpider',
    'Allow: /',
    '',
    '# AI search & citation crawlers (explicitly allowed)',
    ...aiBots.flatMap((bot) => [`User-agent: ${bot}`, 'Allow: /', '']),
  ];

  if (sitemapUrl) {
    lines.push(`Sitemap: ${sitemapUrl}`);
  } else {
    lines.push('# Set SITE_URL=https://your-domain.com at build time to emit Sitemap URL');
  }

  return new Response(`${lines.join('\n').trim()}\n`, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
    },
  });
};
