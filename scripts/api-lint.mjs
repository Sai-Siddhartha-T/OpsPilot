/**
 * Zero-dependency static lint & import-integrity checker for OpsPilot Node.js workspaces.
 * Checks EVERY .js/.mjs file across apps/api/src, packages/shared/src, and apps/sandbox-worker.
 *
 * Enforces:
 * 1. Valid JS syntax via `node --check`.
 * 2. Resolvable relative ESM imports (no broken paths).
 * 3. No `eval(`, `new Function(`, or hardcoded secret prefixes (`AIza...`, `ghp_...`, `AKIA...`).
 * 4. No raw `console.log(` inside `apps/api/src/routes/` (use Pino `logger`).
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TARGET_DIRS = [
  path.join(ROOT, 'apps/api/src'),
  path.join(ROOT, 'packages/shared/src'),
  path.join(ROOT, 'apps/sandbox-worker'),
];

const IMPORT_RE = /^(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"](\.[^'"]+)['"]/gm;
const SECRET_RE = /(AIza[0-9A-Za-z_-]{20,}|ghp_[0-9A-Za-z]{20,}|AKIA[0-9A-Z]{16})/;
const FORBIDDEN_CODE_RE = /\b(?:eval\s*\(|new\s+Function\s*\()/;

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(?:js|mjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const files = TARGET_DIRS.flatMap((d) => walk(d));
const errors = [];

for (const file of files) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  const src = fs.readFileSync(file, 'utf8');

  // 1. Syntax check
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (err) {
    errors.push(`[SYNTAX] ${rel}: ${err.stderr?.toString().trim() || err.message}`);
    continue;
  }

  // 2. Relative ESM import resolution check
  let match;
  IMPORT_RE.lastIndex = 0;
  while ((match = IMPORT_RE.exec(src)) !== null) {
    const spec = match[1];
    const resolved = path.resolve(path.dirname(file), spec);
    if (
      !fs.existsSync(resolved) &&
      !fs.existsSync(`${resolved}.js`) &&
      !fs.existsSync(`${resolved}.mjs`) &&
      !fs.existsSync(path.join(resolved, 'index.js'))
    ) {
      errors.push(`[IMPORT] ${rel}: unresolved relative import "${spec}"`);
    }
  }

  // 3. Static security/hygiene checks (skip test files for synthetic secrets check)
  const isTest = /\.test\.(?:js|mjs)$/.test(file);
  if (!isTest && SECRET_RE.test(src)) {
    errors.push(`[SECRET] ${rel}: potential hardcoded secret literal detected`);
  }
  // coderPolicy.js intentionally contains regex patterns detecting eval()/new Function()
  if (!isTest && !rel.endsWith('coderPolicy.js') && FORBIDDEN_CODE_RE.test(src)) {
    errors.push(`[UNSAFE] ${rel}: forbidden eval()/new Function() call detected`);
  }
  if (rel.startsWith('apps/api/src/routes/') && /\bconsole\.log\s*\(/.test(src)) {
    errors.push(`[LOGGER] ${rel}: use Pino logger instead of console.log() in route handlers`);
  }
}

if (errors.length > 0) {
  console.error(`[FAIL] OpsPilot API lint found ${errors.length} issue(s) across ${files.length} files:`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(`[PASS] OpsPilot API lint: ${files.length} files checked (syntax, imports, hygiene, security).`);
