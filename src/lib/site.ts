export const SITE_NAME = '改个照';
export const SITE_TITLE = '改个照（GaiGeZhao）';
export const SITE_DESCRIPTION =
  '纯浏览器本地处理的免费开源考试与证件照规格工具：零上传（connect-src none）、断网可用、无广告免登录，覆盖官方规格与原文溯源。';
export const GITHUB_REPO_URL = 'https://github.com/yb0554/gaigezhao';
export const GITHUB_ISSUES_URL = 'https://github.com/yb0554/gaigezhao/issues';

function normalizeSiteUrl(raw: string | undefined): string {
  const trimmed = raw?.trim();
  if (!trimmed) return '';
  if (!/^https?:\/\//i.test(trimmed)) return '';
  return trimmed.replace(/\/+$/, '');
}

/**
 * Returns the configured canonical site origin (e.g. "https://gaigezhao.example.com")
 * from SITE_URL env var, or empty string when not configured.
 */
export const SITE_URL = normalizeSiteUrl(
  typeof process !== 'undefined' ? process.env.SITE_URL : undefined,
);

/**
 * Resolves a route path (e.g. "/exams/") to an absolute URL if SITE_URL is set,
 * otherwise returns null so we never emit broken relative canonicals or fake domains.
 */
export function resolveSiteUrl(pathname: string): string | null {
  if (!SITE_URL) return null;
  const normalizedPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${SITE_URL}${normalizedPath}`;
}

/**
 * Returns a path for llms.txt links: absolute when SITE_URL is set, root-relative otherwise.
 */
export function formatLinkUrl(pathname: string): string {
  return resolveSiteUrl(pathname) ?? (pathname.startsWith('/') ? pathname : `/${pathname}`);
}
