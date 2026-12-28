import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from './logger.js';

mongoose.set('strictQuery', true);

let connectPromise = null;
let listenersAttached = false;

function attachListeners() {
  if (listenersAttached) return;
  listenersAttached = true;
  mongoose.connection.on('disconnected', () => {
    logger.warn('MongoDB disconnected');
  });
  mongoose.connection.on('error', (err) => {
    logger.error({ err: err?.message || err }, 'MongoDB connection error');
  });
}

export async function connectDatabase(uri = env.MONGODB_URI) {
  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }
  if (connectPromise) {
    return connectPromise;
  }
  attachListeners();
  connectPromise = mongoose
    .connect(uri, {
      dbName: env.MONGODB_DB_NAME,
      autoIndex: env.NODE_ENV !== 'production',
      serverSelectionTimeoutMS: Number(process.env.MONGO_SERVER_SELECTION_TIMEOUT_MS || 10000),
      socketTimeoutMS: Number(process.env.MONGO_SOCKET_TIMEOUT_MS || 45000),
      waitQueueTimeoutMS: Number(process.env.MONGO_WAIT_QUEUE_TIMEOUT_MS || 10000),
      maxIdleTimeMS: Number(process.env.MONGO_MAX_IDLE_TIME_MS || 60000),
      minPoolSize: Number(process.env.MONGO_MIN_POOL_SIZE || 2),
      maxPoolSize: Number(process.env.MONGO_MAX_POOL_SIZE || 25),
      retryWrites: true,
      retryReads: true,
    })
    .then((conn) => {
      logger.info({ dbName: conn.connection.name }, 'Connected to MongoDB');
      return conn;
    })
    .finally(() => {
      connectPromise = null;
    });
  const connected = await connectPromise;
  if (env.NODE_ENV === 'production') {
    const capabilities = await getDatabaseCapabilities();
    if (!capabilities.transactions) {
      throw new Error('Production requires MongoDB replica-set or sharded-cluster transactions.');
    }
  }
  return connected;
}

export async function disconnectDatabase() {
  connectPromise = null;
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info('Disconnected from MongoDB');
  }
}

export function isDatabaseReady() {
  return mongoose.connection.readyState === 1;
}

export async function getDatabaseCapabilities() {
  if (!isDatabaseReady() || !mongoose.connection.db) {
    return { connected: false, topology: 'disconnected', transactions: false };
  }
  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    const topology = hello.msg === 'isdbgrid' ? 'mongos' : hello.setName ? 'replica-set' : 'standalone';
    return {
      connected: true,
      topology,
      transactions: topology === 'mongos' || topology === 'replica-set',
    };
  } catch (err) {
    logger.warn({ err: err?.message || err }, 'Could not inspect MongoDB transaction capabilities');
    return { connected: true, topology: 'unknown', transactions: false };
  }
}

export async function getDatabaseHealthDetails() {
  if (!isDatabaseReady() || !mongoose.connection.db) {
    return { ready: false, topology: 'disconnected', transactions: false, pingMs: null };
  }
  const t0 = performance.now();
  try {
    await mongoose.connection.db.admin().command({ ping: 1 });
    const pingMs = Number((performance.now() - t0).toFixed(2));
    const capabilities = await getDatabaseCapabilities();
    return {
      ready: true,
      topology: capabilities.topology,
      transactions: capabilities.transactions,
      pingMs,
    };
  } catch (err) {
    logger.warn({ err: err?.message || err }, 'MongoDB readiness ping failed');
    return { ready: false, topology: 'unknown', transactions: false, pingMs: null };
  }
}

export async function withDatabaseTransaction(work, options = {}) {
  const capabilities = await getDatabaseCapabilities();
  if (!capabilities.transactions) {
    const error = new Error('This operation requires MongoDB replica-set transaction support.');
    error.code = 'MONGO_TRANSACTIONS_REQUIRED';
    throw error;
  }

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
      return result;
    }, {
      readPreference: 'primary',
      readConcern: { level: 'snapshot' },
      writeConcern: { w: 'majority' },
      ...options,
    });
    return result;
  } finally {
    await session.endSession();
  }
}
