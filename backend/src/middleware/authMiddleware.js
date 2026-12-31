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

function isTokenValidForUser(decoded, user) {
  if (!decoded || !user) return false;
  const decodedVersion = Number.isInteger(decoded.tv) ? decoded.tv : 0;
  const currentVersion = Number.isInteger(user.tokenVersion) ? user.tokenVersion : 0;
  if (decodedVersion !== currentVersion) {
    return false;
  }
  if (user.passwordChangedAt && decoded.iat) {
    const changedAtSec = Math.floor(new Date(user.passwordChangedAt).getTime() / 1000);
    if (decoded.iat < changedAtSec) {
      return false;
    }
  }
  return true;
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

    if (!isTokenValidForUser(decoded, user)) {
      return next(new AppError('Session has been revoked or expired. Please sign in again.', 401));
    }

    req.user = user;
    req.tokenPayload = decoded;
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
      if (user && isTokenValidForUser(decoded, user)) {
        req.user = user;
        req.tokenPayload = decoded;
      }
    } catch {
      // Ignore invalid optional tokens; caller remains unauthenticated
    }

    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Restrict route access to authenticated users holding one of the allowed roles.
 */
function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required. Please sign in.', 401));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError('You do not have permission to perform this action.', 403)
      );
    }
    return next();
  };
}

module.exports = {
  protect,
  optionalAuth,
  authorize,
  extractToken,
  isTokenValidForUser,
};
