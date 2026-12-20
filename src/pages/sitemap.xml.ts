import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { getAllRules, type PhotoRule } from '../rules/index';
import { resolveSiteUrl } from '../lib/site';

interface SitemapEntry {
  path: string;
  lastmod?: string;
  changefreq: 'daily' | 'weekly' | 'monthly';
  priority: string;
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function getRuleLastMod(rule: PhotoRule): string | undefined {
  const dates = rule.sources
    .map((s) => s.checked)
    .filter((d): d is string => Boolean(d) && /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  return dates.at(-1);
}

export const GET: APIRoute = async () => {
  const rules = getAllRules();
  const guides = await getCollection('guides');

  const latestRuleDate = rules
    .map(getRuleLastMod)
    .filter((d): d is string => Boolean(d))
    .sort()
    .at(-1);

  const entries: SitemapEntry[] = [
    { path: '/', lastmod: latestRuleDate, changefreq: 'weekly', priority: '1.0' },
    { path: '/exams/', lastmod: latestRuleDate, changefreq: 'weekly', priority: '0.9' },
    { path: '/tool/', lastmod: latestRuleDate, changefreq: 'monthly', priority: '0.9' },
    { path: '/guides/', changefreq: 'weekly', priority: '0.8' },
    { path: '/privacy/', changefreq: 'monthly', priority: '0.7' },
    ...rules.map((rule) => ({
      path: `/exams/${rule.id}/`,
      lastmod: getRuleLastMod(rule),
      changefreq: 'monthly' as const,
      priority: '0.8',
    })),
    ...guides.map((entry) => ({
      path: `/guides/${entry.id}/`,
      lastmod: entry.data.publishedAt.toISOString().slice(0, 10),
      changefreq: 'monthly' as const,
      priority: '0.8',
    })),
  ];

  const hasSiteUrl = Boolean(resolveSiteUrl('/'));
  if (!hasSiteUrl) {
    const emptyXml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      `  <!-- SITE_URL is not configured. Build with SITE_URL=https://your-domain.com to emit ${entries.length} absolute <loc> URLs. -->`,
      '</urlset>',
      '',
    ].join('\n');
    return new Response(emptyXml, {
      headers: { 'Content-Type': 'application/xml; charset=utf-8' },
    });
  }

  const urlsXml = entries
    .map((entry) => {
      const loc = resolveSiteUrl(entry.path)!;
      const parts = [
        '  <url>',
        `    <loc>${escapeXml(loc)}</loc>`,
        entry.lastmod ? `    <lastmod>${escapeXml(entry.lastmod)}</lastmod>` : null,
        `    <changefreq>${entry.changefreq}</changefreq>`,
        `    <priority>${entry.priority}</priority>`,
        '  </url>',
      ].filter((line): line is string => line !== null);
      return parts.join('\n');
    })
    .join('\n');

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urlsXml,
    '</urlset>',
    '',
  ].join('\n');

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
    },
  });
};
