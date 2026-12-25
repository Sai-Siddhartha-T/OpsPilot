import type { Types } from 'mongoose';
import { AuditLog } from '../models/identity.js';
import { logger } from '../config/logger.js';

export interface AuditEntry {
  orgId: Types.ObjectId | string;
  actorType: 'user' | 'agent' | 'system';
  actorId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  traceId?: string;
  metadata?: Record<string, unknown>;
  ip?: string;
}

export async function writeAuditLog(entry: AuditEntry): Promise<void> {
  try {
    await AuditLog.create(entry);
  } catch (err) {
    logger.error({ err, action: entry.action }, 'Failed to write audit log');
  }
}
