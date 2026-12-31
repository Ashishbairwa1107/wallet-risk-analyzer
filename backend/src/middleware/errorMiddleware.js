const env = require('../config/environment');
const logger = require('../utils/logger');

class AppError extends Error {
  constructor(message, statusCode = 500, details = undefined) {
    super(message);
    this.statusCode = statusCode;
    this.status = `${statusCode}`.startsWith('4') ? 'fail' : 'error';
    this.isOperational = true;
    this.details = details;
    Error.captureStackTrace(this, this.constructor);
  }
}

function notFoundHandler(req, res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal server error';
  let details = err.details;
  let isOperational = Boolean(err.isOperational);

  // Mongoose duplicate key
  if (err.code === 11000) {
    statusCode = 409;
    isOperational = true;
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    message = `An account or record with that ${field} already exists.`;
  }

  // Mongoose bad ObjectId
  if (err.name === 'CastError') {
    statusCode = 400;
    isOperational = true;
    message = `Invalid identifier format for ${err.path || 'parameter'}.`;
  }

  // Mongoose validation error
  if (err.name === 'ValidationError') {
    statusCode = 400;
    isOperational = true;
    const messages = Object.values(err.errors || {}).map((e) => e.message);
    message = messages.join(' ') || 'Validation failed.';
  }

  // JWT errors
  if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    statusCode = 401;
    isOperational = true;
    message = 'Invalid or expired authentication token.';
  }

  // Express JSON syntax error
  if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    isOperational = true;
    message = 'Malformed JSON request payload.';
  }

  // Payload too large
  if (err.type === 'entity.too.large') {
    statusCode = 413;
    isOperational = true;
    message = 'Request payload exceeds maximum allowed size.';
  }

  // MongoDB network / connection errors
  if (
    err.name === 'MongoNetworkError' ||
    err.name === 'MongoServerSelectionError' ||
    err.name === 'MongooseServerSelectionError'
  ) {
    statusCode = 503;
    isOperational = true;
    message = 'Database service is temporarily unavailable. Please verify MongoDB connectivity.';
  }

  // Structured redacted error logging for all 5xx errors (and unexpected failures)
  if (statusCode >= 500) {
    logger.error('Unhandled backend error', {
      requestId: req?.requestId || null,
      method: req?.method,
      path: req?.originalUrl,
      statusCode,
      error: err,
    });

    // Never expose internal error messages or stack traces in production for unexpected 500s
    if (env.NODE_ENV === 'production' && !isOperational) {
      message = 'An internal server error occurred. Please try again later.';
      details = undefined;
    }
  }

  const payload = {
    success: false,
    message,
    detail: message,
    ...(req?.requestId ? { requestId: req.requestId } : {}),
  };

  if (details) {
    payload.errors = details;
  }

  if (env.NODE_ENV === 'development' && statusCode >= 500 && err.stack) {
    payload.stack = err.stack;
  }

  res.status(statusCode).json(payload);
}

module.exports = {
  AppError,
  notFoundHandler,
  errorHandler,
};
