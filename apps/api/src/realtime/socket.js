import { Server as SocketServer } from 'socket.io';
import { SOCKET_EVENTS } from '@opspilot/shared';
import { corsOrigins } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Membership, Workspace } from '../models/identity.js';
import { Project } from '../models/engineering.js';
import { verifyAccessToken } from '../utils/jwt.js';
let ioInstance = null;
export function initSocketServer(httpServer) {
    const io = new SocketServer(httpServer, {
        cors: {
            origin: corsOrigins,
            credentials: true,
        },
    });
    io.use(async (socket, next) => {
        try {
            const token = socket.handshake.auth?.token ||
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
        }
        catch {
            next(new Error('UNAUTHORIZED'));
        }
    });
    io.on('connection', (socket) => {
        const orgId = socket.data.orgId;
        socket.join(`org:${orgId}`);
        socket.join(`user:${socket.data.userId}`);
        socket.on(SOCKET_EVENTS.JOIN_ROOM, async (payload, ack) => {
            try {
                if (!payload?.id || !payload?.scope) {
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
                }
                else if (payload.scope === 'project') {
                    const exists = await Project.exists({ _id: payload.id, orgId });
                    if (exists) {
                        socket.join(`project:${payload.id}`);
                        ack?.(true);
                        return;
                    }
                }
                ack?.(false);
            }
            catch {
                ack?.(false);
            }
        });
        socket.on(SOCKET_EVENTS.LEAVE_ROOM, (payload) => {
            if (payload?.scope && payload?.id) {
                socket.leave(`${payload.scope}:${payload.id}`);
            }
        });
        socket.on('disconnect', () => {
            logger.debug({ userId: socket.data.userId, orgId }, 'Socket disconnected');
        });
    });
    ioInstance = io;
    return io;
}
export function emitToRoom(room, event, payload) {
    if (!ioInstance)
        return;
    ioInstance.to(room).emit(event, payload);
}
