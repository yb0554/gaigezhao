#!/usr/bin/env node
/**
 * Checks all official source URLs in rules/data/*.json for HTTP reachability
 * and content SHA-256 fingerprint changes.
 * Usage: node scripts/check-rule-sources.mjs [--update-baseline]
 * Baseline is stored in rules/source-fingerprints.json; unchanged sources are skipped.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'rules/data');
const BASELINE_PATH = path.resolve(process.cwd(), 'rules/source-fingerprints.json');
const updateBaseline = process.argv.includes('--update-baseline');

const baseline = fs.existsSync(BASELINE_PATH)
  ? JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'))
  : {};

const nextBaseline = { ...baseline };
const files = fs.readdirSync(DATA_DIR).filter((f) => f.endsWith('.json')).sort();

const changes = [];
const errors = [];

for (const file of files) {
  const rule = JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8'));
  for (const src of rule.sources ?? []) {
    if (src.credibility === 'secondary') continue;
    const key = `${rule.id}::${src.url}`;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      const res = await fetch(src.url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 GaiGeZhao-RuleChecker/0.1' },
      });
      clearTimeout(timer);
      const text = await res.text();
      // Normalize whitespace so trivial formatting diffs don't trigger false alarms
      const normalized = text.replace(/\s+/g, ' ').trim();
      const hash = crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 16);

      if (!res.ok) {
        errors.push({ id: rule.id, url: src.url, status: res.status });
      } else if (baseline[key] && baseline[key] !== hash) {
        changes.push({ id: rule.id, url: src.url, prev: baseline[key], next: hash });
      }
      nextBaseline[key] = hash;
    } catch (err) {
      errors.push({ id: rule.id, url: src.url, error: err instanceof Error ? err.message : String(err) });
    }
  }
}

if (updateBaseline) {
  fs.writeFileSync(BASELINE_PATH, JSON.stringify(nextBaseline, null, 2) + '\n', 'utf8');
  console.log(`Updated baseline: ${BASELINE_PATH}`);
}

console.log(`Checked ${files.length} rule files: ${changes.length} changed, ${errors.length} unreachable.`);
if (changes.length > 0) console.log('CHANGED:', JSON.stringify(changes, null, 2));
if (errors.length > 0) console.log('UNREACHABLE:', JSON.stringify(errors, null, 2));
