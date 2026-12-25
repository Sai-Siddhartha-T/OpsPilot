import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

dotenv.config({ path: path.resolve(repoRoot, '.env') });

const mongoUri = process.env.MONGODB_URI;
const dbName = process.env.MONGODB_DB_NAME || 'opspilot';

if (!mongoUri) {
  console.error('ERROR: MONGODB_URI is not set in .env');
  process.exit(1);
}

const indexSpecPath = path.resolve(repoRoot, 'docs/atlas-vector-index.json');
const indexSpec = JSON.parse(fs.readFileSync(indexSpecPath, 'utf8'));

async function main() {
  console.log(`Connecting to MongoDB database "${dbName}"...`);
  await mongoose.connect(mongoUri, { dbName, serverSelectionTimeoutMS: 12000 });
  const db = mongoose.connection.db;

  const collections = await db.listCollections({ name: 'knowledge_chunks' }).toArray();
  if (collections.length === 0) {
    await db.createCollection('knowledge_chunks');
    console.log('Created collection: knowledge_chunks');
  }

  const col = db.collection('knowledge_chunks');
  try {
    const existing = await col.listSearchIndexes(indexSpec.name).toArray();
    if (existing.length > 0) {
      console.log(`Search index "${indexSpec.name}" already exists (status: ${existing[0].status || 'unknown'}).`);
    } else {
      const created = await col.createSearchIndex({
        name: indexSpec.name,
        type: indexSpec.type,
        definition: indexSpec.definition,
      });
      console.log(`Created Atlas Vector Search index: ${created}`);
    }
  } catch (err) {
    console.log(`ATLAS_INDEX_MANUAL_REQUIRED: ${err.message}`);
    console.log('Apply docs/atlas-vector-index.json in MongoDB Atlas UI -> Search -> Create Search Index.');
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error(`ERROR: ${err.message}`);
  process.exit(1);
});
