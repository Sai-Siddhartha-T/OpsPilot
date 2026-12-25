import { AuditLog } from '../models/identity.js';
import { logger } from '../config/logger.js';
export async function writeAuditLog(entry) {
    try {
        await AuditLog.create(entry);
    }
    catch (err) {
        logger.error({ err, action: entry.action }, 'Failed to write audit log');
    }
}
