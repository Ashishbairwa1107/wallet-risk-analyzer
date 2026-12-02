const User = require('../models/User');
const { verifyToken } = require('../utils/generateToken');
const { AppError } = require('./errorMiddleware');

function extractToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies && req.cookies.wra_token) {
    return req.cookies.wra_token;
  }
  return null;
}

/**
 * Require a valid JWT token and active user record.
 */
async function protect(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) {
      return next(new AppError('Authentication required. Please sign in.', 401));
    }

    let decoded;
    try {
      decoded = verifyToken(token);
    } catch {
      return next(new AppError('Invalid or expired authentication token.', 401));
    }

    const user = await User.findById(decoded.id);
    if (!user) {
      return next(new AppError('User associated with this token no longer exists.', 401));
    }

    req.user = user;
    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Attach req.user if a valid token is supplied, otherwise proceed unauthenticated.
 */
async function optionalAuth(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) {
      return next();
    }

    try {
      const decoded = verifyToken(token);
      const user = await User.findById(decoded.id);
      if (user) {
        req.user = user;
      }
    } catch {
      // Ignore invalid optional tokens; caller remains unauthenticated
    }

    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  protect,
  optionalAuth,
  extractToken,
};
