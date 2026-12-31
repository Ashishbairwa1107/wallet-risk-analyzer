const jwt = require('jsonwebtoken');
const env = require('../config/environment');

function getJwtSecret() {
  if (!env.JWT_SECRET) {
    throw new Error('JWT_SECRET is not configured in backend environment.');
  }
  return env.JWT_SECRET;
}

/**
 * Sign a JWT access token for a user ID with optional tokenVersion claim for revocation.
 */
function generateToken(userId, options = {}) {
  const expiresIn = options.rememberMe ? '7d' : env.JWT_EXPIRES_IN;
  const payload = {
    id: userId.toString(),
    tv: Number.isInteger(options.tokenVersion) ? options.tokenVersion : 0,
  };
  return jwt.sign(payload, getJwtSecret(), {
    expiresIn,
  });
}

/**
 * Verify and decode a JWT token.
 */
function verifyToken(token) {
  return jwt.verify(token, getJwtSecret());
}

/**
 * Attach JWT as an HTTP-only cookie when supported by client.
 */
function attachAuthCookie(res, token, rememberMe = false) {
  const maxAgeMs = (rememberMe ? 7 : 1) * 24 * 60 * 60 * 1000;
  res.cookie('wra_token', token, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: env.NODE_ENV === 'production' ? 'none' : 'lax',
    maxAge: maxAgeMs,
    path: '/',
  });
}

function clearAuthCookie(res) {
  res.clearCookie('wra_token', {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: env.NODE_ENV === 'production' ? 'none' : 'lax',
    path: '/',
  });
}

module.exports = {
  generateToken,
  verifyToken,
  attachAuthCookie,
  clearAuthCookie,
};
