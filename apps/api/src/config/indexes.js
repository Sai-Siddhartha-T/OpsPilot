import mongoose from 'mongoose';
import { logger } from './logger.js';

/** Builds only indexes declared by registered Mongoose models; it never drops indexes. */
export async function ensureDatabaseIndexes() {
  const names = mongoose.modelNames().sort();
  for (const name of names) {
    await mongoose.model(name).createIndexes();
  }
  logger.info({ modelCount: names.length }, 'Verified and created declared MongoDB indexes');
  return names.length;
}
