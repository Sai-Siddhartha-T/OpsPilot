import fs from 'node:fs';
import path from 'node:path';

const REQUIRED_KEYS = [
  'MONGODB_URI',
  'REDIS_URL',
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'AI_SERVICE_URL',
  'AI_SERVICE_TOKEN',
  'GEMINI_MODEL',
  'GEMINI_EMBEDDING_MODEL',
];

const SECRET_VALUE_PATTERNS = [
  /AIza[0-9A-Za-z_-]{20,}/,
  /sk-[A-Za-z0-9]{20,}/,
  /ghp_[A-Za-z0-9]{20,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];

const envExamplePath = path.resolve(process.cwd(), '.env.example');
if (!fs.existsSync(envExamplePath)) {
  console.error('[FAIL] .env.example not found');
  process.exit(1);
}

const content = fs.readFileSync(envExamplePath, 'utf8');
const keys = new Set();
let failed = false;

for (const line of content.split(/\r?\n/)) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) continue;
  const idx = trimmed.indexOf('=');
  if (idx === -1) continue;
  const key = trimmed.slice(0, idx).trim();
  const value = trimmed.slice(idx + 1).trim();
  keys.add(key);

  for (const pat of SECRET_VALUE_PATTERNS) {
    if (pat.test(value)) {
      console.error(`[FAIL] Potential real secret detected in .env.example for key ${key}`);
      failed = true;
    }
  }
}

for (const req of REQUIRED_KEYS) {
  if (!keys.has(req)) {
    console.error(`[FAIL] Missing required env key in .env.example: ${req}`);
    failed = true;
  }
}

if (failed) process.exit(1);
console.log(`[PASS] .env.example validated (${keys.size} keys, all ${REQUIRED_KEYS.length} required keys present, zero real secrets)`);
