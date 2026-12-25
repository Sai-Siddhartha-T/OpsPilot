#!/usr/bin/env node
/**
 * Read-only diagnostic utility to inspect recent GitHub WebhookEvent rows in MongoDB.
 * - Never mutates MongoDB.
 * - Never prints secrets, HMAC signatures, tokens, or full webhook payloads.
 *
 * Usage:
 *   npm run webhook:inspect
 *   node scripts/inspect-webhook-events.js --limit 25
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const limitArgIdx = process.argv.indexOf('--limit');
const parsedLimit = limitArgIdx >= 0 ? Number(process.argv[limitArgIdx + 1]) : 15;
const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(parsedLimit, 100) : 15;

function sanitizeError(err) {
  if (!err) return '';
  return String(err)
    .replace(/(bearer|token|secret|signature|key)[=:\s]+\S+/gi, '$1=[REDACTED]')
    .slice(0, 140);
}

async function main() {
  const uri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB_NAME || 'opspilot';
  if (!uri) {
    console.error('MONGODB_URI is not set in root .env');
    process.exit(1);
  }

  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 10000 });
  const db = mongoose.connection.db;

  const installations = await db
    .collection('githubinstallations')
    .find({}, { projection: { _id: 0, orgId: 1, installationId: 1, status: 1, accountLogin: 1, lastSyncedAt: 1 } })
    .toArray();

  console.log('=== OpsPilot GitHub Webhook Diagnostic (READ-ONLY) ===\n');
  console.log(`Database: ${dbName}`);
  console.log(`Active/linked GitHubInstallations: ${installations.length}`);
  if (installations.length === 0) {
    console.log('  [WARNING] No GitHubInstallation documents exist in MongoDB.');
    console.log('            Link your installation via OpsPilot UI -> GitHub Intelligence while signed in.');
  } else {
    for (const inst of installations) {
      console.log(
        `  - installationId=${inst.installationId} status=${inst.status} orgAssigned=${inst.orgId ? 'YES' : 'NO'} account=${inst.accountLogin || 'n/a'} lastSynced=${inst.lastSyncedAt ? new Date(inst.lastSyncedAt).toISOString() : 'never'}`
      );
    }
  }

  const events = await db
    .collection('webhookevents')
    .find(
      {},
      {
        projection: {
          _id: 0,
          deliveryId: 1,
          event: 1,
          action: 1,
          installationId: 1,
          repositoryFullName: 1,
          status: 1,
          orgId: 1,
          receivedAt: 1,
          processedAt: 1,
          error: 1,
        },
      }
    )
    .sort({ receivedAt: -1 })
    .limit(limit)
    .toArray();

  console.log(`\nRecent WebhookEvents (showing up to ${limit}, found ${events.length}):\n`);
  const flags = [];

  for (const e of events) {
    const orgAssigned = Boolean(e.orgId);
    let persistedInfo = '';
    if (e.orgId && e.repositoryFullName) {
      const [commitCount, prCount] = await Promise.all([
        db.collection('commits').countDocuments({ orgId: e.orgId, repoFullName: e.repositoryFullName }),
        db.collection('pullrequests').countDocuments({ orgId: e.orgId, repoFullName: e.repositoryFullName }),
      ]);
      persistedInfo = `commits=${commitCount} prs=${prCount}`;
    }

    const receivedIso = e.receivedAt ? new Date(e.receivedAt).toISOString() : 'n/a';
    const processedIso = e.processedAt ? new Date(e.processedAt).toISOString() : 'n/a';
    const errText = sanitizeError(e.error);

    console.log(
      `- ${e.deliveryId} | ${e.event}${e.action ? ':' + e.action : ''} | inst=${e.installationId ?? 'n/a'} | repo=${e.repositoryFullName || 'n/a'} | status=${e.status} | orgAssigned=${orgAssigned ? 'YES' : 'NO'} | recv=${receivedIso} | proc=${processedIso}${persistedInfo ? ' | ' + persistedInfo : ''}${errText ? ' | err="' + errText + '"' : ''}`
    );

    if (e.status === 'received') {
      flags.push(`[FLAG] ${e.deliveryId} (${e.event}): stuck in "received" (not queued)`);
    } else if (e.status === 'queued') {
      flags.push(`[FLAG] ${e.deliveryId} (${e.event}): stuck in "queued" (unprocessed)`);
    } else if (e.status === 'failed') {
      flags.push(`[FLAG] ${e.deliveryId} (${e.event}): "failed"${errText ? ' — ' + errText : ''}`);
    } else if (e.status === 'processed' && !orgAssigned && e.event !== 'ping') {
      flags.push(`[FLAG] ${e.deliveryId} (${e.event}): marked "processed" with MISSING orgId`);
    }
  }

  console.log('\n=== Flags ===');
  if (flags.length === 0) {
    console.log('None — all inspected events are healthy.');
  } else {
    for (const f of flags) console.log(f);
  }

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Diagnostic failed:', err.message);
  process.exit(1);
});
