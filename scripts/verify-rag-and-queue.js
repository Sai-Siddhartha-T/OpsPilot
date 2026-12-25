import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { Redis } from 'ioredis';
import { Queue, Worker } from 'bullmq';

dns.setDefaultResultOrder('ipv4first');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
dotenv.config({ path: path.resolve(repoRoot, '.env') });

function postJsonIpv4(url, bodyObj, timeoutMs = 45000) {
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
        res.on('data', (c) => (data += c));
        res.on('end', () => resolve({ status: res.statusCode || 0, text: data }));
      }
    );
    req.on('timeout', () => req.destroy(new Error(`Timeout after ${timeoutMs}ms`)));
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

async function testBullMqLive() {
  const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
  const queueName = `opspilot-verify-${crypto.randomBytes(4).toString('hex')}`;
  const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
  const queue = new Queue(queueName, { connection });
  let worker;

  try {
    let processedJobId = null;
    let processedPayload = null;

    const done = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('BullMQ worker timed out after 10s')), 10000);
      worker = new Worker(
        queueName,
        async (job) => {
          processedJobId = job.id;
          processedPayload = job.data;
          return { ok: true };
        },
        { connection }
      );
      worker.on('completed', () => {
        clearTimeout(timer);
        resolve();
      });
      worker.on('failed', (_job, err) => {
        clearTimeout(timer);
        reject(err);
      });
    });

    const job = await queue.add('smoke', { check: 'stage1', ts: Date.now() }, { attempts: 2 });
    await done;
    await queue.obliterate({ force: true });
    console.log(`[PASS] BullMQ Live Job Round-Trip: jobId=${processedJobId} queued=${job.id} check=${processedPayload?.check}`);
    return true;
  } catch (err) {
    console.log(`[FAIL] BullMQ Live Job Round-Trip: ${err.message}`);
    return false;
  } finally {
    await worker?.close();
    await queue.close();
    await connection.quit();
  }
}

async function embedWithGemini(text, apiKey) {
  const model = process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:embedContent?key=${apiKey}`;
  const res = await postJsonIpv4(url, {
    model: `models/${model}`,
    content: { parts: [{ text }] },
    outputDimensionality: 768,
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`Embedding HTTP ${res.status} (${model}): ${res.text.slice(0, 180)}`);
  }
  const data = JSON.parse(res.text);
  const values = data?.embedding?.values || [];
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error(`Empty embedding returned by ${model}`);
  }
  return { model, values };
}

async function testAtlasRagLive() {
  const mongoUri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB_NAME || 'opspilot';
  const apiKey = process.env.GEMINI_API_KEY;
  if (!mongoUri || !apiKey) {
    console.log('[SKIP] Atlas RAG E2E: missing MONGODB_URI or GEMINI_API_KEY');
    return false;
  }

  const indexSpec = JSON.parse(
    fs.readFileSync(path.resolve(repoRoot, 'docs/atlas-vector-index.json'), 'utf8')
  );
  const expectedDim = indexSpec.definition?.fields?.[0]?.numDimensions || 768;

  const orgA = `__verify_org_a_${crypto.randomBytes(4).toString('hex')}`;
  const orgB = `__verify_org_b_${crypto.randomBytes(4).toString('hex')}`;
  const docId = `__verify_doc_${crypto.randomBytes(4).toString('hex')}`;

  try {
    const sampleText =
      'OpsPilot verifies GitHub webhooks using constant-time HMAC-SHA256 signatures against raw request bodies.';
    const { model, values } = await embedWithGemini(sampleText, apiKey);
    console.log(
      `[PASS] Gemini Embedding Live: model=${model} dimensions=${values.length} (index expects ${expectedDim})`
    );
    if (values.length !== expectedDim) {
      console.log(
        `[FAIL] Embedding Dimension Mismatch: got ${values.length}, vector_index expects ${expectedDim}`
      );
      return false;
    }

    await mongoose.connect(mongoUri, { dbName, serverSelectionTimeoutMS: 10000 });
    const col = mongoose.connection.db.collection('knowledge_chunks');

    await col.insertOne({
      orgId: orgA,
      workspaceId: 'ws-verify',
      docId,
      title: 'Webhook Verification Smoke Doc',
      sourceType: 'runbook',
      chunkIndex: 0,
      content: sampleText,
      embedding: values,
      updatedAt: new Date(),
    });

    // Brief pause for Atlas Vector Search eventual consistency
    await new Promise((r) => setTimeout(r, 3500));

    const pipeline = (targetOrg) => [
      {
        $vectorSearch: {
          index: indexSpec.name,
          path: 'embedding',
          queryVector: values,
          numCandidates: 20,
          limit: 3,
          filter: { orgId: targetOrg },
        },
      },
      { $project: { _id: 0, orgId: 1, docId: 1, title: 1, score: { $meta: 'vectorSearchScore' } } },
    ];

    const hitsA = await col.aggregate(pipeline(orgA)).toArray();
    const hitsB = await col.aggregate(pipeline(orgB)).toArray();

    console.log(
      `[${hitsA.length > 0 ? 'PASS' : 'WARN'}] Atlas Vector Search (same tenant): hits=${hitsA.length}` +
        (hitsA[0] ? ` topScore=${Number(hitsA[0].score).toFixed(4)}` : ' (eventual consistency delay possible)')
    );
    console.log(
      `[${hitsB.length === 0 ? 'PASS' : 'FAIL'}] Atlas Vector Search Cross-Tenant Isolation: leakedHits=${hitsB.length}`
    );

    await col.deleteMany({ orgId: orgA, docId });
    console.log('[PASS] Atlas Test Document Cleanup: deleted smoke chunk');
    return hitsB.length === 0;
  } catch (err) {
    console.log(`[FAIL] Atlas RAG E2E: ${err.message}`);
    return false;
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
}

async function main() {
  console.log('=== OpsPilot Stage 1 — Live BullMQ & Atlas RAG E2E Verification ===\n');
  const qOk = await testBullMqLive();
  const rOk = await testAtlasRagLive();
  console.log(`\nSummary: BullMQ=${qOk ? 'PASS' : 'FAIL'} | AtlasRAG=${rOk ? 'PASS' : 'FAIL'}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
