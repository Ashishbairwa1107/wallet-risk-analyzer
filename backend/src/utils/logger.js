const env = require('../config/environment');

const SENSITIVE_KEY_RE =
  /password|secret|token|authorization|cookie|apikey|api_key|credential|private.?key/i;

function redactString(value) {
  let out = String(value);
  const secretsToScrub = [
    env.JWT_SECRET,
    env.ETHERSCAN_API_KEY,
    env.ALCHEMY_API_KEY,
    env.AI_API_KEY,
    env.ML_ADMIN_API_KEY,
    env.ML_INTERNAL_API_KEY,
  ].filter((s) => typeof s === 'string' && s.length >= 8);

  for (const secret of secretsToScrub) {
    out = out.split(secret).join('[REDACTED]');
  }

  out = out.replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]');
  out = out.replace(/apikey=[^&\s]+/gi, 'apikey=[REDACTED]');
  out = out.replace(/\/v2\/[A-Za-z0-9_-]{8,}/g, '/v2/[REDACTED]');
  out = out.replace(/(mongodb(?:\+srv)?:\/\/[^:\s/]+:)[^@\s]+(@)/gi, '$1[REDACTED]$2');
  return out;
}

function redactObject(input, depth = 0) {
  if (depth > 4) return '[TRUNCATED]';
  if (input === null || input === undefined) return input;
  if (typeof input === 'string') return redactString(input);
  if (typeof input === 'number' || typeof input === 'boolean') return input;
  if (input instanceof Error) {
    return {
      name: input.name,
      message: redactString(input.message),
      ...(env.NODE_ENV !== 'production' && input.stack
        ? { stack: redactString(input.stack) }
        : {}),
    };
  }
  if (Array.isArray(input)) {
    return input.slice(0, 25).map((item) => redactObject(item, depth + 1));
  }
  if (typeof input === 'object') {
    const clean = {};
    for (const [key, val] of Object.entries(input)) {
      if (SENSITIVE_KEY_RE.test(key)) {
        clean[key] = '[REDACTED]';
      } else {
        clean[key] = redactObject(val, depth + 1);
      }
    }
    return clean;
  }
  return redactString(input);
}

const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };

function shouldLog(level) {
  if (env.NODE_ENV === 'test' && env.LOG_LEVEL !== 'debug') return false;
  const configured = LEVELS[env.LOG_LEVEL] ?? (env.NODE_ENV === 'production' ? LEVELS.info : LEVELS.debug);
  const current = LEVELS[level] ?? LEVELS.info;
  return current <= configured;
}

function emit(level, message, meta = {}) {
  if (!shouldLog(level)) return;
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    service: 'wallet-risk-analyzer-backend',
    message: redactString(message),
    ...(meta && Object.keys(meta).length > 0 ? { meta: redactObject(meta) } : {}),
  };

  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

module.exports = {
  error: (msg, meta) => emit('error', msg, meta),
  warn: (msg, meta) => emit('warn', msg, meta),
  info: (msg, meta) => emit('info', msg, meta),
  debug: (msg, meta) => emit('debug', msg, meta),
  redactString,
  redactObject,
};
