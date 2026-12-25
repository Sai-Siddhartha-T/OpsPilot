import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors.js';
import { logger } from '../config/logger.js';
export function errorHandler(err, req, res, _next) {
    if (err instanceof AppError) {
        res.status(err.statusCode).json({
            error: {
                code: err.code,
                message: err.message,
                details: err.details,
                requestId: req.requestId,
            },
        });
        return;
    }
    if (err instanceof ZodError) {
        res.status(400).json({
            error: {
                code: 'VALIDATION_ERROR',
                message: 'Invalid request payload',
                details: err.flatten().fieldErrors,
                requestId: req.requestId,
            },
        });
        return;
    }
    if (err instanceof mongoose.Error.CastError) {
        res.status(400).json({
            error: {
                code: 'INVALID_ID',
                message: `Invalid identifier for ${err.path}`,
                requestId: req.requestId,
            },
        });
        return;
    }
    const mongoErr = err;
    if (mongoErr && mongoErr.code === 11000) {
        res.status(409).json({
            error: {
                code: 'CONFLICT',
                message: 'A record with that unique value already exists',
                details: mongoErr.keyValue,
                requestId: req.requestId,
            },
        });
        return;
    }
    logger.error({ err, requestId: req.requestId, path: req.path }, 'Unhandled error');
    res.status(500).json({
        error: {
            code: 'INTERNAL_ERROR',
            message: 'An unexpected error occurred',
            requestId: req.requestId,
        },
    });
}
