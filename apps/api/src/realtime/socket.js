import mongoose from 'mongoose';
import { createAdapter } from '@socket.io/redis-adapter';
import { Redis } from 'ioredis';
import { Server as SocketServer } from 'socket.io';
import { SOCKET_EVENTS } from '@opspilot/shared';
import { corsOrigins, env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Membership, Workspace } from '../models/identity.js';
import { Project } from '../models/engineering.js';
import { verifyAccessToken } from '../utils/jwt.js';

const ALLOWED_ROOM_SCOPES = new Set(['workspace', 'project']);
let ioInstance = null;
let pubClient = null;
let subClient = null;
let adapterMode = 'memory';
let adapterError = null;

export function getSocketAdapterStatus() {
  return {
    mode: adapterMode,
    pubReady: pubClient?.status === 'ready',
    subReady: subClient?.status === 'ready',
    error: adapterError,
  };
}

export async function attachRedisAdapter(io, redisUrl = env.REDIS_URL) {
  if (!redisUrl) {
    adapterMode = 'memory';
    return { mode: 'memory' };
  }
  const pub = new Redis(redisUrl, {
    maxRetriesPerRequest: 3,
    enableReadyCheck: true,
    lazyConnect: true,
    retryStrategy: (times) => Math.min(times * 250, 3000),
  });
  const sub = pub.duplicate();
  pub.on('error', (err) => {
    adapterError = err.message;
    logger.warn({ err }, 'Socket.IO Redis pub client error');
  });
  sub.on('error', (err) => {
    adapterError = err.message;
    logger.warn({ err }, 'Socket.IO Redis sub client error');
  });
  await Promise.all([pub.connect(), sub.connect()]);
  io.adapter(createAdapter(pub, sub));
  pubClient = pub;
  subClient = sub;
  adapterMode = 'redis';
  adapterError = null;
  logger.info('Socket.IO Redis adapter attached (pub/sub clients ready)');
  return { mode: 'redis', pub, sub };
}

export async function initSocketServer(httpServer, options = {}) {
  const io = new SocketServer(httpServer, {
    cors: {
      origin: corsOrigins,
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers.authorization?.replace(/^Bearer\s+/i, '');
      if (!token) {
        return next(new Error('UNAUTHORIZED'));
      }
      const payload = verifyAccessToken(token);
      if (!payload.orgId) {
        return next(new Error('ORG_CONTEXT_REQUIRED'));
      }
      const membership = await Membership.findOne({
        orgId: payload.orgId,
        userId: payload.sub,
        status: 'active',
      }).lean();
      if (!membership) {
        return next(new Error('FORBIDDEN'));
      }
      socket.data.userId = payload.sub;
      socket.data.orgId = payload.orgId;
      socket.data.role = membership.role;
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    const orgId = socket.data.orgId;
    socket.join(`org:${orgId}`);
    socket.join(`user:${socket.data.userId}`);

    socket.on(SOCKET_EVENTS.JOIN_ROOM, async (payload, ack) => {
      try {
        if (!payload?.id || !ALLOWED_ROOM_SCOPES.has(payload?.scope) || !mongoose.isValidObjectId(payload.id)) {
          ack?.(false);
          return;
        }
        // Verify requested room belongs to the socket's authenticated orgId
        if (payload.scope === 'workspace') {
          const exists = await Workspace.exists({ _id: payload.id, orgId });
          if (exists) {
            socket.join(`workspace:${payload.id}`);
            ack?.(true);
            return;
          }
        } else if (payload.scope === 'project') {
          const exists = await Project.exists({ _id: payload.id, orgId });
          if (exists) {
            socket.join(`project:${payload.id}`);
            ack?.(true);
            return;
          }
        }
        ack?.(false);
      } catch {
        ack?.(false);
      }
    });

    socket.on(SOCKET_EVENTS.LEAVE_ROOM, (payload) => {
      // Prevent clients from leaving mandatory org:/user: tenant rooms
      if (ALLOWED_ROOM_SCOPES.has(payload?.scope) && payload?.id && mongoose.isValidObjectId(payload.id)) {
        socket.leave(`${payload.scope}:${payload.id}`);
      }
    });

    socket.on('disconnect', () => {
      logger.debug({ userId: socket.data.userId, orgId }, 'Socket disconnected');
    });
  });

  const shouldUseRedis =
    options.useRedisAdapter === true ||
    (options.useRedisAdapter !== false && env.NODE_ENV !== 'test' && Boolean(env.REDIS_URL));
  if (shouldUseRedis && (options.redisUrl || env.REDIS_URL)) {
    try {
      await attachRedisAdapter(io, options.redisUrl || env.REDIS_URL);
    } catch (err) {
      adapterError = err.message;
      const allowFallback =
        process.env.SOCKET_ADAPTER_ALLOW_MEMORY_FALLBACK !== 'false' &&
        env.NODE_ENV !== 'production';
      if (allowFallback) {
        adapterMode = 'memory-fallback';
        logger.warn({ err }, 'Redis adapter unavailable; falling back to single-instance memory adapter');
      } else {
        adapterMode = 'degraded';
        logger.error({ err }, 'Failed to initialize Socket.IO Redis adapter in production');
      }
    }
  } else {
    adapterMode = 'memory';
  }

  ioInstance = io;
  return io;
}

export async function closeSocketServer() {
  const activeIo = ioInstance;
  const activePub = pubClient;
  const activeSub = subClient;
  ioInstance = null;
  pubClient = null;
  subClient = null;
  adapterMode = 'stopped';

  if (activeIo) {
    await new Promise((resolve) => {
      activeIo.close(() => resolve());
    });
  }
  await Promise.allSettled([
    activePub ? activePub.quit().catch(() => activePub.disconnect()) : null,
    activeSub ? activeSub.quit().catch(() => activeSub.disconnect()) : null,
  ]);
}

export function emitToRoom(room, event, payload) {
  if (!ioInstance) return;
  ioInstance.to(room).emit(event, payload);
}
