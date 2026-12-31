const rateLimit = require('express-rate-limit');
const env = require('../config/environment');

const noopLimiter = (req, res, next) => next();

function resolveClientKey(req) {
  if (req.user && req.user._id) {
    return `user:${req.user._id.toString()}`;
  }
  return `ip:${req.ip || req.socket?.remoteAddress || 'unknown'}`;
}

function buildLimiter({
  windowMs,
  max,
  message,
  useUserKey = false,
  skipFn = undefined,
  forceEnable = false,
}) {
  if (env.NODE_ENV === 'test' && !forceEnable) {
    return noopLimiter;
  }

  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: useUserKey ? resolveClientKey : undefined,
    skip: skipFn,
    message: {
      success: false,
      message,
      detail: message,
    },
  });
}

const generalApiLimiter = buildLimiter({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX_REQUESTS,
  message: 'Too many requests from this IP. Please try again later.',
  skipFn: (req) =>
    req.path === '/health' ||
    req.path === '/health/live' ||
    req.path === '/health/ready',
});

const authLimiter = buildLimiter({
  windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
  max: env.AUTH_RATE_LIMIT_MAX_REQUESTS,
  message: 'Too many authentication attempts. Please wait before trying again.',
});

const analysisLimiter = buildLimiter({
  windowMs: env.ANALYSIS_RATE_LIMIT_WINDOW_MS,
  max: env.ANALYSIS_RATE_LIMIT_MAX_REQUESTS,
  useUserKey: true,
  message: 'Too many analysis requests. Please wait before starting another analysis.',
});

const reportLimiter = buildLimiter({
  windowMs: env.REPORT_RATE_LIMIT_WINDOW_MS,
  max: env.REPORT_RATE_LIMIT_MAX_REQUESTS,
  useUserKey: true,
  message: 'Too many report generation requests. Please wait before retrying.',
});

module.exports = {
  buildLimiter,
  resolveClientKey,
  generalApiLimiter,
  authLimiter,
  analysisLimiter,
  reportLimiter,
};
