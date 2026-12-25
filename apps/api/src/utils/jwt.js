import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
export function signAccessToken(payload) {
    const options = {
        expiresIn: env.JWT_ACCESS_TTL,
    };
    return jwt.sign(payload, env.JWT_ACCESS_SECRET, options);
}
export function verifyAccessToken(token) {
    return jwt.verify(token, env.JWT_ACCESS_SECRET);
}
export function generateRefreshToken() {
    return crypto.randomBytes(48).toString('base64url');
}
export function hashToken(token) {
    return crypto.createHash('sha256').update(token).digest('hex');
}
export function slugify(input) {
    return input
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60);
}
