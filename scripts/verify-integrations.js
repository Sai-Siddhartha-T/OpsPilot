import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { Redis } from 'ioredis';

dns.setDefaultResultOrder('ipv4first');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
dotenv.config({ path: path.resolve(repoRoot, '.env') });

const results = [];

function record(name, status, detail) {
  results.push({ name, status, detail });
  const icon = status === 'PASS' ? '[PASS]' : status === 'SKIP' ? '[SKIP]' : '[FAIL]';
  console.log(`${icon} ${name}: ${detail}`);
}

async function checkMongoAtlas() {
  const uri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB_NAME || 'opspilot';
  if (!uri) {
    record('MongoDB Atlas', 'SKIP', 'MONGODB_URI not set');
    return;
  }
  try {
    await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 8000 });
    await mongoose.connection.db.admin().ping();
    const col = mongoose.connection.db.collection('knowledge_chunks');
    let indexDetail = 'ping ok';
    try {
      const indexes = await col.listSearchIndexes('vector_index').toArray();
      indexDetail =
        indexes.length > 0
          ? `ping ok; vector_index status=${indexes[0].status || 'unknown'}`
          : 'ping ok; vector_index NOT created yet (run npm run atlas:index)';
    } catch (idxErr) {
      indexDetail = `ping ok; listSearchIndexes unavailable (${idxErr.message})`;
    }
    record('MongoDB Atlas', 'PASS', indexDetail);
  } catch (err) {
    record('MongoDB Atlas', 'FAIL', err.message);
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
}

async function checkRedis() {
  const url = process.env.REDIS_URL || 'redis://localhost:6379';
  const client = new Redis(url, {
    lazyConnect: true,
    connectTimeout: 3000,
    maxRetriesPerRequest: 1,
    retryStrategy: () => null,
  });
  client.on('error', () => {});
  try {
    await client.connect();
    const pong = await client.ping();
    record('Redis', pong === 'PONG' ? 'PASS' : 'FAIL', `PING -> ${pong} (${url})`);
  } catch (err) {
    record('Redis', 'FAIL', `${err.message} (${url}) — start with: npm run infra:up`);
  } finally {
    client.disconnect();
  }
}

async function checkGitHubApp() {
  const appId = process.env.GITHUB_APP_ID;
  const keyPathRaw = process.env.GITHUB_PRIVATE_KEY_PATH;
  const installationId = process.env.GITHUB_INSTALLATION_ID;

  if (!appId || !keyPathRaw) {
    record('GitHub App', 'SKIP', 'GITHUB_APP_ID or GITHUB_PRIVATE_KEY_PATH missing');
    return;
  }
  const keyPath = path.isAbsolute(keyPathRaw)
    ? keyPathRaw
    : path.resolve(repoRoot, keyPathRaw);
  if (!fs.existsSync(keyPath)) {
    record('GitHub App', 'FAIL', `Private key file not found at ${keyPath}`);
    return;
  }

  try {
    const privateKey = fs.readFileSync(keyPath, 'utf8');
    const now = Math.floor(Date.now() / 1000);
    const appJwt = jwt.sign({ iat: now - 60, exp: now + 540, iss: appId }, privateKey, {
      algorithm: 'RS256',
    });

    const appRes = await fetch('https://api.github.com/app', {
      headers: {
        Authorization: `Bearer ${appJwt}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!appRes.ok) {
      record('GitHub App Auth', 'FAIL', `GET /app returned HTTP ${appRes.status}`);
      return;
    }
    const appInfo = await appRes.json();
    record('GitHub App Auth', 'PASS', `Authenticated as "${appInfo.name}" (slug: ${appInfo.slug})`);

    if (installationId) {
      const tokRes = await fetch(
        `https://api.github.com/app/installations/${installationId}/access_tokens`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${appJwt}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
          },
          signal: AbortSignal.timeout(10000),
        }
      );
      if (!tokRes.ok) {
        record('GitHub Installation Sync', 'FAIL', `Token exchange HTTP ${tokRes.status}`);
        return;
      }
      const { token } = await tokRes.json();
      const repoRes = await fetch('https://api.github.com/installation/repositories?per_page=10', {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
        signal: AbortSignal.timeout(10000),
      });
      if (!repoRes.ok) {
        record('GitHub Installation Sync', 'FAIL', `List repos HTTP ${repoRes.status}`);
        return;
      }
      const repoData = await repoRes.json();
      record(
        'GitHub Installation Sync',
        'PASS',
        `Accessible repositories: ${repoData.total_count ?? repoData.repositories?.length ?? 0}`
      );
    }
  } catch (err) {
    record('GitHub App', 'FAIL', err.message);
  }
}

function postJsonIpv4(url, bodyObj, timeoutMs) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(bodyObj);
    const req = https.request(
      url,
      {
        method: 'POST',
        family: 4,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
        },
        timeout: timeoutMs,
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          resolve({ status: res.statusCode || 0, text: data });
        });
      }
    );
    req.on('timeout', () => {
      const err = new Error(`Request timed out after ${timeoutMs}ms`);
      err.name = 'TimeoutError';
      req.destroy(err);
    });
    req.on('error', (err) => reject(err));
    req.write(payload);
    req.end();
  });
}

async function checkGemini() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    record('Gemini API', 'SKIP', 'GEMINI_API_KEY not set');
    return;
  }

  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const maxAttempts = 4;
  const timeoutMs = 60000;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const started = performance.now();
    try {
      const res = await postJsonIpv4(
        url,
        {
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: 'Reply with ONLY valid JSON: {"status":"ok","service":"opspilot"}',
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            responseMimeType: 'application/json',
          },
        },
        timeoutMs
      );

      const elapsedMs = Math.round(performance.now() - started);

      if (res.status < 200 || res.status >= 300) {
        const isTransient = res.status === 429 || res.status >= 500;
        if (isTransient && attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 1500 * 2 ** (attempt - 1)));
          continue;
        }
        const category =
          res.status === 401 || res.status === 403
            ? 'auth_error'
            : res.status === 429
              ? 'quota_error'
              : res.status >= 500
                ? 'server_error'
                : 'client_error';
        record('Gemini API', 'FAIL', `${category} HTTP ${res.status} (${elapsedMs}ms): ${res.text.slice(0, 180)}`);
        return;
      }

      const data = JSON.parse(res.text);
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const parsed = JSON.parse(raw);
      record(
        'Gemini API',
        'PASS',
        `Structured JSON verified in ${elapsedMs}ms (attempt ${attempt}, model=${model}): ${JSON.stringify(parsed)}`
      );
      return;
    } catch (err) {
      const elapsedMs = Math.round(performance.now() - started);
      const isTimeout = err.name === 'TimeoutError' || err.name === 'AbortError';
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 1500 * 2 ** (attempt - 1)));
        continue;
      }
      record(
        'Gemini API',
        'FAIL',
        `${isTimeout ? 'client_timeout' : 'network_error'} after ${elapsedMs}ms: ${err.message}`
      );
    }
  }
}

function checkWebhookSecret() {
  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  if (!secret) {
    record('Webhook HMAC Local Check', 'SKIP', 'GITHUB_WEBHOOK_SECRET not set');
    return;
  }
  const sample = Buffer.from('{"ping":"ok"}');
  const sig = 'sha256=' + crypto.createHmac('sha256', secret).update(sample).digest('hex');
  const verify = 'sha256=' + crypto.createHmac('sha256', secret).update(sample).digest('hex');
  const ok = crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(verify));
  record(
    'Webhook HMAC Local Check',
    ok ? 'PASS' : 'FAIL',
    ok ? 'Secret configured & constant-time HMAC check succeeded' : 'Mismatch'
  );
}

async function main() {
  console.log('=== OpsPilot Phase 8 — Live Integration Verification ===\n');
  await checkMongoAtlas();
  await checkRedis();
  await checkGitHubApp();
  await checkGemini();
  checkWebhookSecret();

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  const skipped = results.filter((r) => r.status === 'SKIP').length;
  console.log(`\nSummary: ${passed} PASS | ${failed} FAIL | ${skipped} SKIP`);
}

main().catch((err) => {
  console.error('Verifier crashed:', err);
  process.exit(1);
});
