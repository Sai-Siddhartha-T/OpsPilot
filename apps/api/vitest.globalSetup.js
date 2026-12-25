import { MongoMemoryServer } from 'mongodb-memory-server';

let mongod;

/**
 * Starts a single shared MongoMemoryServer (pinned to 7.0.24) once before all API test suites.
 * Eliminates concurrent binary downloads and Windows lockfile races (UnableToUnlockLockfileError).
 * Each suite connects to its own isolated database name via `src/test/mongoHelper.js`.
 */
export async function setup() {
  const version = process.env.MONGOMS_VERSION || '7.0.24';
  process.env.MONGOMS_VERSION = version;
  mongod = await MongoMemoryServer.create({
    binary: { version },
  });
  process.env.OPSPILOT_TEST_MONGO_URI = mongod.getUri();
}

export async function teardown() {
  if (mongod) {
    await mongod.stop();
    mongod = undefined;
  }
}
