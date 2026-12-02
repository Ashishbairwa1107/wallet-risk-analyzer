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
  RATE_LIMIT_WINDOW_MS: parseInteger(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
  RATE_LIMIT_MAX_REQUESTS: parseInteger(process.env.RATE_LIMIT_MAX_REQUESTS, 150),
};

module.exports = env;
