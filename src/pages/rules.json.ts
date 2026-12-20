import type { APIRoute } from 'astro';
import { getAllRules } from '../rules/index';
import { GITHUB_REPO_URL, SITE_NAME, SITE_URL, formatLinkUrl } from '../lib/site';

export const GET: APIRoute = () => {
  const rules = getAllRules();

  const payload = {
    name: SITE_NAME,
    license: 'MIT',
    repository: GITHUB_REPO_URL,
    site: SITE_URL || null,
    count: rules.length,
    rules: rules.map((rule) => ({
      ...rule,
      pageUrl: formatLinkUrl(`/exams/${rule.id}/`),
      workbenchUrl: formatLinkUrl(`/?rule=${encodeURIComponent(rule.id)}#workbench`),
    })),
  };

  return new Response(JSON.stringify(payload, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
};
