import crypto from 'node:crypto';
import { ScopedApiKey } from '../models/enterprise.js';
import { Errors } from '../utils/errors.js';

/**
 * Authenticates requests carrying `x-api-key: opsp_...` against hashed ScopedApiKey records.
 * Rejects revoked or unknown keys with 401 and missing required scopes with 403.
 */
export function requireApiKeyScope(requiredScope) {
  return async (req, _res, next) => {
    try {
      const rawKey = req.header('x-api-key');
      if (!rawKey || !rawKey.startsWith('opsp_')) {
        next(Errors.unauthorized('Missing or malformed API key'));
        return;
      }

      const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
      const record = await ScopedApiKey.findOne({ keyHash }).lean();
      if (
        !record ||
        record.revokedAt ||
        (record.expiresAt && new Date(record.expiresAt).getTime() <= Date.now())
      ) {
        next(Errors.unauthorized('Invalid, expired, or revoked API key'));
        return;
      }

      if (requiredScope && !(record.scopes || []).includes(requiredScope)) {
        next(Errors.forbidden(`API key missing required scope: ${requiredScope}`));
        return;
      }

      req.tenant = { orgId: String(record.orgId), role: 'service_account' };
      req.apiKey = { id: String(record._id), name: record.name, scopes: record.scopes || [] };
      void ScopedApiKey.updateOne({ _id: record._id }, { $set: { lastUsedAt: new Date() } }).catch(() => {});
      next();
    } catch (err) {
      next(err);
    }
  };
}
