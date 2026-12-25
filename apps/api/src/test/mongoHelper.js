import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { disconnectDatabase } from '../config/db.js';

let fallbackServer = null;

/**
 * Connects Mongoose to a strictly isolated database inside the shared globalSetup MongoMemoryServer.
 * Explicitly passes `dbName` to mongoose.connect() so `env.MONGODB_DB_NAME` cannot override it.
 */
export async function connectIsolatedTestDb(suitePrefix = 'suite') {
  let baseUri = process.env.OPSPILOT_TEST_MONGO_URI;
  if (!baseUri) {
    fallbackServer = await MongoMemoryServer.create({
      binary: { version: process.env.MONGOMS_VERSION || '7.0.24' },
    });
    baseUri = fallbackServer.getUri();
  }
  const slug = String(suitePrefix).replace(/[^a-zA-Z0-9]/g, '').slice(0, 18) || 'suite';
  const dbName = `opspilot_test_${slug}_${crypto.randomBytes(4).toString('hex')}`;

  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  await mongoose.connect(baseUri, {
    dbName,
    autoIndex: true,
    serverSelectionTimeoutMS: 10000,
  });
  return dbName;
}

export async function disconnectIsolatedTestDb() {
  if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
    await mongoose.connection.db.dropDatabase().catch(() => {});
  }
  await disconnectDatabase().catch(() => {});
  if (fallbackServer) {
    await fallbackServer.stop().catch(() => {});
    fallbackServer = null;
  }
}
