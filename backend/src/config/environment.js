const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const parseInteger = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
};

const parseBoolean = (value, fallback = false) => {
  if (typeof value !== 'string') return fallback;
  return value.trim().toLowerCase() === 'true';
};

const env = {
  PORT: parseInteger(process.env.PORT, 5000),
  NODE_ENV: process.env.NODE_ENV || 'development',
  MONGODB_URI: process.env.MONGODB_URI || '',
  JWT_SECRET: process.env.JWT_SECRET || (process.env.NODE_ENV === 'test' ? 'test-jwt-secret-key-do-not-use-in-prod' : ''),
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '1d',
  FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:5173',
  ETHERSCAN_API_KEY: (process.env.ETHERSCAN_API_KEY || '').trim(),
  ALCHEMY_API_KEY: (process.env.ALCHEMY_API_KEY || '').trim(),
  BLOCKCHAIN_MAX_TX_LIMIT: Math.min(Math.max(parseInteger(process.env.BLOCKCHAIN_MAX_TX_LIMIT, 200), 10), 1000),
  ML_SERVICE_URL: (process.env.ML_SERVICE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, ''),
  ML_SERVICE_ENABLED: parseBoolean(process.env.ML_SERVICE_ENABLED, false),
  ML_SERVICE_TIMEOUT_MS: parseInteger(process.env.ML_SERVICE_TIMEOUT_MS, 5000),
  ML_ADMIN_API_KEY: (process.env.ML_ADMIN_API_KEY || '').trim(),
  SLITHER_ENABLED: parseBoolean(process.env.SLITHER_ENABLED, false),
  CONTRACT_ANALYZER_TIMEOUT_MS: Math.min(
    Math.max(parseInteger(process.env.CONTRACT_ANALYZER_TIMEOUT_MS, 15000), 2000),
    60000
  ),
  CONTRACT_MAX_SOURCE_BYTES: Math.min(
    Math.max(parseInteger(process.env.CONTRACT_MAX_SOURCE_BYTES, 524288), 32768),
    2097152
  ),
  CONTRACT_SEVERITY_WEIGHTS: {
    critical: parseInteger(process.env.CONTRACT_WEIGHT_CRITICAL, 25),
    high: parseInteger(process.env.CONTRACT_WEIGHT_HIGH, 15),
    medium: parseInteger(process.env.CONTRACT_WEIGHT_MEDIUM, 8),
    low: parseInteger(process.env.CONTRACT_WEIGHT_LOW, 3),
    informational: parseInteger(process.env.CONTRACT_WEIGHT_INFO, 0),
  },
  RISK_THRESHOLDS: {
    lowMax: parseInteger(process.env.RISK_LOW_MAX, 29),
    mediumMax: parseInteger(process.env.RISK_MEDIUM_MAX, 59),
    highMax: parseInteger(process.env.RISK_HIGH_MAX, 79),
  },
  REPORTS_STORAGE_DIR: path.resolve(
    __dirname,
    '../../',
    process.env.REPORTS_STORAGE_DIR || 'reports'
  ),
  EVIDENCE_STORAGE_DIR: path.resolve(
    __dirname,
    '../../',
    process.env.EVIDENCE_STORAGE_DIR || 'storage/evidence'
  ),
  EVIDENCE_MAX_FILE_BYTES: Math.min(
    Math.max(parseInteger(process.env.EVIDENCE_MAX_FILE_BYTES, 25 * 1024 * 1024), 1024 * 1024),
    200 * 1024 * 1024
  ),
  EVIDENCE_VERIFY_RATE_LIMIT_WINDOW_MS: parseInteger(
    process.env.EVIDENCE_VERIFY_RATE_LIMIT_WINDOW_MS,
    15 * 60 * 1000
  ),
  EVIDENCE_VERIFY_RATE_LIMIT_MAX_REQUESTS: Math.min(
    Math.max(parseInteger(process.env.EVIDENCE_VERIFY_RATE_LIMIT_MAX_REQUESTS, 60), 5),
    500
  ),
  RATE_LIMIT_WINDOW_MS: parseInteger(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
  RATE_LIMIT_MAX_REQUESTS: parseInteger(process.env.RATE_LIMIT_MAX_REQUESTS, 150),

  // AI Investigation Assistant (LLM Provider Configuration - backend only)
  AI_PROVIDER: (process.env.AI_PROVIDER || '').trim().toLowerCase(),
  AI_API_KEY: (process.env.AI_API_KEY || '').trim(),
  AI_MODEL: (process.env.AI_MODEL || '').trim(),
  AI_BASE_URL: (process.env.AI_BASE_URL || '').trim().replace(/\/+$/, ''),
  AI_TIMEOUT_MS: Math.min(Math.max(parseInteger(process.env.AI_TIMEOUT_MS, 30000), 2000), 120000),
  AI_MAX_CONTEXT_CHARS: Math.min(
    Math.max(parseInteger(process.env.AI_MAX_CONTEXT_CHARS, 24000), 4000),
    60000
  ),
  AI_MAX_OUTPUT_TOKENS: Math.min(
    Math.max(parseInteger(process.env.AI_MAX_OUTPUT_TOKENS, 1400), 256),
    4096
  ),
  AI_RATE_LIMIT_WINDOW_MS: parseInteger(process.env.AI_RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
  AI_RATE_LIMIT_MAX_REQUESTS: Math.min(
    Math.max(parseInteger(process.env.AI_RATE_LIMIT_MAX_REQUESTS, 30), 5),
    300
  ),
};

module.exports = env;
