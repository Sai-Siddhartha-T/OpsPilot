import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const SECRET_PATTERNS = [
  { name: 'Private Key Block', regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'Google API Key', regex: /AIza[0-9A-Za-z\-_]{35}/ },
  { name: 'OpenAI Key', regex: /sk-[a-zA-Z0-9]{20,}/ },
  { name: 'GitHub PAT', regex: /ghp_[A-Za-z0-9]{36}/ },
  { name: 'AWS Access Key', regex: /AKIA[0-9A-Z]{16}/ },
];

const IGNORE_FILES = new Set(['scripts/security-audit.js', 'package-lock.json']);

function main() {
  console.log('=== OpsPilot Phase 15 — Security & Secret Audit ===\n');

  const trackedRaw = execFileSync('git', ['ls-files'], { cwd: repoRoot, encoding: 'utf8' });
  const files = trackedRaw.split(/\r?\n/).filter(Boolean);

  // 1. Ensure .env and .pem are NOT tracked
  const forbiddenTracked = files.filter(
    (f) => f === '.env' || f.endsWith('.pem') || f.endsWith('.key')
  );
  if (forbiddenTracked.length > 0) {
    console.error('[FAIL] Forbidden secret files tracked in git:', forbiddenTracked);
    process.exit(1);
  }
  console.log(`[PASS] No .env / .pem / .key files tracked in git (${files.length} tracked files checked)`);

  // 2. Scan tracked text files for leaked secret patterns
  const findings = [];
  for (const rel of files) {
    if (IGNORE_FILES.has(rel)) continue;
    const full = path.join(repoRoot, rel);
    if (!fs.existsSync(full)) continue;
    const stat = fs.statSync(full);
    if (stat.size > 512_000) continue;
    const content = fs.readFileSync(full, 'utf8');
    for (const pat of SECRET_PATTERNS) {
      if (pat.regex.test(content)) {
        findings.push({ file: rel, pattern: pat.name });
      }
    }
  }

  if (findings.length > 0) {
    console.error('[FAIL] Potential hardcoded secrets detected:', findings);
    process.exit(1);
  }
  console.log('[PASS] Zero hardcoded secret patterns found across tracked source files');
}

main();
