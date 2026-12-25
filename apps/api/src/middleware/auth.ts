import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { hasPermission, type Permission, type Role } from '@opspilot/shared';
import { Membership } from '../models/identity.js';
import { Errors } from '../utils/errors.js';
import { verifyAccessToken } from '../utils/jwt.js';

export interface AuthContext {
  userId: string;
  email: string;
  name: string;
  orgId?: string;
}

export interface TenantContext {
  orgId: string;
  role: Role;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
      tenant?: TenantContext;
    }
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.header('authorization');
  if (!header?.startsWith('Bearer ')) {
    next(Errors.unauthorized('Missing Bearer token'));
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  try {
    const payload = verifyAccessToken(token);
    req.auth = {
      userId: payload.sub,
      email: payload.email,
      name: payload.name,
      orgId: payload.orgId,
    };
    next();
  } catch {
    next(Errors.unauthorized('Invalid or expired access token'));
  }
}

/**
 * Resolves and verifies active organization membership from MongoDB.
 * Never trusts x-org-id or token orgId without an active Membership record.
 */
export async function requireTenant(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth) {
      next(Errors.unauthorized());
      return;
    }

    const requestedOrgId = req.header('x-org-id') || req.auth.orgId;
    if (!requestedOrgId || !mongoose.isValidObjectId(requestedOrgId)) {
      next(Errors.forbidden('Valid organization context required'));
      return;
    }

    const membership = await Membership.findOne({
      orgId: requestedOrgId,
      userId: req.auth.userId,
      status: 'active',
    }).lean();

    if (!membership) {
      next(Errors.forbidden('Not an active member of this organization'));
      return;
    }

    req.tenant = {
      orgId: requestedOrgId,
      role: membership.role,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function requirePermission(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.tenant) {
      next(Errors.forbidden('Tenant context missing'));
      return;
    }
    if (!hasPermission(req.tenant.role, permission)) {
      next(Errors.forbidden(`Missing required permission: ${permission}`));
      return;
    }
    next();
  };
}
