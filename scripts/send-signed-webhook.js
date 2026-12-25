import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
dotenv.config({ path: path.resolve(repoRoot, '.env') });

const secret = process.env.GITHUB_WEBHOOK_SECRET;
const targetUrl =
  process.argv[2] ||
  process.env.WEBHOOK_TEST_URL ||
  `http://localhost:${process.env.API_PORT || 4000}/api/v1/webhooks/github`;

if (!secret) {
  console.error('[FAIL] GITHUB_WEBHOOK_SECRET is not set in .env');
  process.exit(1);
}

function sign(raw) {
  return 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex');
}

async function sendWebhook({ deliveryId, event, payload, signatureOverride }) {
  const raw = JSON.stringify(payload);
  const res = await fetch(targetUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-github-event': event,
      'x-github-delivery': deliveryId,
      'x-hub-signature-256': signatureOverride ?? sign(raw),
    },
    body: raw,
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  return { status: res.status, body: text };
}

async function main() {
  console.log(`=== OpsPilot Signed Webhook Smoke Test ===\nTarget: ${targetUrl}\n`);
  const deliveryId = `opspilot-smoke-${crypto.randomUUID()}`;
  const payload = {
    action: 'opened',
    zen: 'OpsPilot webhook delivery check',
    repository: { full_name: 'acme/opspilot-smoke' },
    sender: { login: 'opspilot-verifier' },
  };

  // 1. Invalid signature must be rejected (401)
  const bad = await sendWebhook({
    deliveryId: `${deliveryId}-bad`,
    event: 'ping',
    payload,
    signatureOverride: 'sha256=deadbeef',
  });
  console.log(`[${bad.status === 401 ? 'PASS' : 'FAIL'}] Invalid HMAC rejected: HTTP ${bad.status}`);

  // 2. Valid signed delivery must be accepted (202)
  const first = await sendWebhook({ deliveryId, event: 'ping', payload });
  console.log(`[${first.status === 202 ? 'PASS' : 'FAIL'}] Valid signed webhook accepted: HTTP ${first.status} ${first.body}`);

  // 3. Duplicate deliveryId must be deduplicated (200 duplicate:true)
  const dup = await sendWebhook({ deliveryId, event: 'ping', payload });
  const isDupOk = dup.status === 200 && dup.body.includes('duplicate');
  console.log(`[${isDupOk ? 'PASS' : 'FAIL'}] Duplicate deliveryId deduplicated: HTTP ${dup.status} ${dup.body}`);

  if (bad.status !== 401 || first.status !== 202 || !isDupOk) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`[FAIL] Webhook test error: ${err.message}`);
  process.exit(1);
});
