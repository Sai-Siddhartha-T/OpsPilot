import crypto from 'node:crypto';
export function requestIdMiddleware(req, res, next) {
    const incoming = req.header('x-request-id');
    const id = incoming && incoming.length <= 128 ? incoming : crypto.randomUUID();
    req.requestId = id;
    res.setHeader('x-request-id', id);
    next();
}
