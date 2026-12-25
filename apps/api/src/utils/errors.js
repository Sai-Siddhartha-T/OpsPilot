export class AppError extends Error {
    statusCode;
    code;
    details;
    constructor(statusCode, code, message, details) {
        super(message);
        this.statusCode = statusCode;
        this.code = code;
        this.details = details;
        Object.setPrototypeOf(this, AppError.prototype);
    }
}
export const Errors = {
    unauthorized: (msg = 'Authentication required') => new AppError(401, 'UNAUTHORIZED', msg),
    forbidden: (msg = 'Insufficient permissions') => new AppError(403, 'FORBIDDEN', msg),
    notFound: (resource = 'Resource') => new AppError(404, 'NOT_FOUND', `${resource} not found`),
    conflict: (msg = 'Resource already exists') => new AppError(409, 'CONFLICT', msg),
    badRequest: (msg = 'Invalid request', details) => new AppError(400, 'BAD_REQUEST', msg, details),
};
