import { MongoMemoryReplSet } from 'mongodb-memory-server';

let mongod;

/**
 * Starts a single-node replica-set MongoDB (pinned to 7.0.24) once before all API test suites.
 * Eliminates concurrent binary downloads and Windows lockfile races (UnableToUnlockLockfileError).
 * Each suite connects to its own isolated database name via `src/test/mongoHelper.js`.
 */
export async function setup() {
  const version = process.env.MONGOMS_VERSION || '7.0.24';
  process.env.MONGOMS_VERSION = version;
  try {
    mongod = await MongoMemoryReplSet.create({
      binary: { version },
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    process.env.OPSPILOT_TEST_MONGO_URI = mongod.getUri();
  } catch (err) {
    console.error(
      `[vitest.globalSetup] Failed to start MongoDB replica set (version=${version}, platform=${process.platform}, arch=${process.arch}):`,
      err
    );
    throw err;
  }
}

export async function teardown() {
  delete process.env.OPSPILOT_TEST_MONGO_URI;
  if (mongod) {
    try {
      await mongod.stop();
    } catch (err) {
      // Ignore already-exited mongod processes during teardown
      console.warn('[vitest.globalSetup] Non-fatal error stopping MongoDB replica set:', err?.message || err);
    } finally {
      mongod = undefined;
    }
  }
}
