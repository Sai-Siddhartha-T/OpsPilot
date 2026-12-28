/**
 * Zero-dependency CycloneDX 1.5 JSON SBOM generator for OpsPilot.
 * Reads package-lock.json and apps/ai-service/requirements.txt and writes
 * docs/supply-chain/sbom.cdx.json with deterministic provenance metadata.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const rootDir = process.cwd();
const outPath = path.join(rootDir, 'docs', 'supply-chain', 'sbom.cdx.json');

function getGitSha() {
  try {
    return execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

const components = [];

// 1. npm packages from package-lock.json
const lockPath = path.join(rootDir, 'package-lock.json');
if (fs.existsSync(lockPath)) {
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  const pkgs = lock.packages || {};
  for (const [pkgPath, meta] of Object.entries(pkgs)) {
    if (!pkgPath || !meta?.version) continue;
    const name = meta.name || pkgPath.replace(/^node_modules\//, '').replace(/^.*\/node_modules\//, '');
    if (!name || pkgPath.startsWith('apps/') || pkgPath.startsWith('packages/')) continue;
    const entry = {
      type: 'library',
      name,
      version: meta.version,
      purl: `pkg:npm/${encodeURIComponent(name)}@${meta.version}`,
    };
    if (meta.integrity) {
      entry.properties = [{ name: 'opspilot:integrity', value: meta.integrity }];
    }
    components.push(entry);
  }
}

// 2. Python packages from apps/ai-service/requirements.txt
const reqPath = path.join(rootDir, 'apps', 'ai-service', 'requirements.txt');
if (fs.existsSync(reqPath)) {
  const lines = fs.readFileSync(reqPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.split('#')[0].trim();
    if (!line) continue;
    const match = line.match(/^([A-Za-z0-9._-]+)(?:\[.*?\])?\s*(?:==|>=|~=)?\s*([A-Za-z0-9.*+-]+)?/);
    if (!match) continue;
    const name = match[1];
    const version = match[2] || 'unspecified';
    components.push({
      type: 'library',
      name,
      version,
      purl: `pkg:pypi/${encodeURIComponent(name.toLowerCase())}@${version}`,
    });
  }
}

components.sort((a, b) => a.purl.localeCompare(b.purl));

const sbom = {
  bomFormat: 'CycloneDX',
  specVersion: '1.5',
  serialNumber: `urn:uuid:${crypto.randomUUID()}`,
  version: 1,
  metadata: {
    timestamp: new Date().toISOString(),
    component: {
      type: 'application',
      name: 'opspilot',
      version: '0.1.0',
    },
    properties: [
      { name: 'opspilot:git-commit', value: getGitSha() },
      { name: 'opspilot:framework', value: 'NIST-SSDF-SP-800-218' },
    ],
  },
  components,
};

fs.mkdirSync(path.dirname(outPath), { recursive: true });
const serialized = JSON.stringify(sbom, null, 2) + '\n';
fs.writeFileSync(outPath, serialized, 'utf8');
const digest = crypto.createHash('sha256').update(serialized).digest('hex');
console.log(`[PASS] Generated CycloneDX SBOM: ${components.length} components -> ${path.relative(rootDir, outPath)} (sha256:${digest.slice(0, 16)}...)`);
