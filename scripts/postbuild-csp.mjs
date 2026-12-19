#!/usr/bin/env node
/**
 * Externalizes Astro's small inline executable <script> tags into hashed files
 * under dist/_astro/ so the site complies strictly with `script-src 'self'`
 * (no 'unsafe-inline', no hash lists) across both HTTP headers and <meta> CSP.
 * Non-executable data blocks like `type="application/ld+json"` are untouched.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DIST_DIR = path.resolve(process.cwd(), 'dist');
const ASTRO_DIR = path.join(DIST_DIR, '_astro');

function walkHtml(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkHtml(full, out);
    } else if (entry.isFile() && entry.name.endsWith('.html')) {
      out.push(full);
    }
  }
  return out;
}

if (!fs.existsSync(DIST_DIR)) {
  console.error('dist/ not found. Run astro build first.');
  process.exit(1);
}
fs.mkdirSync(ASTRO_DIR, { recursive: true });

const htmlFiles = walkHtml(DIST_DIR);
let externalizedCount = 0;
const emitted = new Set();

const scriptRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;

for (const file of htmlFiles) {
  const original = fs.readFileSync(file, 'utf8');
  let changed = false;

  const updated = original.replace(scriptRe, (full, attrs = '', body = '') => {
    if (/\bsrc\s*=/i.test(attrs)) return full;
    if (/type\s*=\s*["']application\/ld\+json["']/i.test(attrs)) return full;
    const trimmed = body.trim();
    if (!trimmed) return full;

    const hash = crypto.createHash('sha256').update(trimmed).digest('hex').slice(0, 12);
    const jsName = `inline-${hash}.js`;
    const jsPath = path.join(ASTRO_DIR, jsName);
    if (!emitted.has(jsName)) {
      fs.writeFileSync(jsPath, trimmed, 'utf8');
      emitted.add(jsName);
    }
    externalizedCount++;
    changed = true;
    const isModule = /\btype\s*=\s*["']module["']/i.test(attrs);
    return isModule
      ? `<script type="module" src="/_astro/${jsName}"></script>`
      : `<script src="/_astro/${jsName}"></script>`;
  });

  if (changed) {
    fs.writeFileSync(file, updated, 'utf8');
  }
}

console.log(
  `postbuild-csp: externalized ${externalizedCount} inline script(s) into ${emitted.size} file(s) across ${htmlFiles.length} HTML page(s).`,
);
