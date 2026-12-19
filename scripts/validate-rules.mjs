import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const schemaPath = path.join(rootDir, 'rules', 'schema.json');
const dataDir = path.join(rootDir, 'rules', 'data');

async function main() {
  const schemaRaw = await readFile(schemaPath, 'utf8');
  const schema = JSON.parse(schemaRaw);

  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  const validate = ajv.compile(schema);

  const entries = await readdir(dataDir, { withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => entry.name)
    .sort();

  if (files.length === 0) {
    console.error('Error: no rule JSON files found in rules/data/');
    process.exitCode = 1;
    return;
  }

  const seenIds = new Map();
  let hasErrors = false;

  for (const filename of files) {
    const filePath = path.join(dataDir, filename);
    const expectedId = filename.slice(0, -'.json'.length);
    let data;

    try {
      const content = await readFile(filePath, 'utf8');
      data = JSON.parse(content);
    } catch (err) {
      hasErrors = true;
      console.error(`[FAIL] ${filename}: invalid JSON - ${err instanceof Error ? err.message : String(err)}`);
      continue;
    }

    const valid = validate(data);
    if (!valid) {
      hasErrors = true;
      console.error(`[FAIL] ${filename}: schema validation failed:`);
      for (const error of validate.errors ?? []) {
        const instancePath = error.instancePath || '/';
        console.error(`  - ${instancePath} ${error.message ?? ''}`);
      }
      continue;
    }

    if (data.id !== expectedId) {
      hasErrors = true;
      console.error(
        `[FAIL] ${filename}: rule.id "${data.id}" does not match filename "${expectedId}"`
      );
      continue;
    }

    const prevFile = seenIds.get(data.id);
    if (prevFile) {
      hasErrors = true;
      console.error(
        `[FAIL] ${filename}: duplicate rule.id "${data.id}" (already defined in ${prevFile})`
      );
      continue;
    }

    seenIds.set(data.id, filename);
  }

  if (hasErrors) {
    process.exitCode = 1;
    return;
  }

  console.log(`OK: validated ${files.length} rule files against rules/schema.json`);
}

main().catch((err) => {
  console.error('Unexpected validation error:', err);
  process.exitCode = 1;
});
