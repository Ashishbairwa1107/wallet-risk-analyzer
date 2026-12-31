const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const mongoose = require('mongoose');
const swaggerUi = require('swagger-ui-express');

const env = require('./config/environment');
const swaggerSpec = require('./config/swagger');
const logger = require('./utils/logger');
const { generalApiLimiter } = require('./middleware/rateLimitMiddleware');
const authRoutes = require('./routes/authRoutes');
const walletRoutes = require('./routes/walletRoutes');
const intelligenceProfileRoutes = require('./routes/intelligenceProfileRoutes');
const compareRoutes = require('./routes/compareRoutes');
const reportRoutes = require('./routes/reportRoutes');
const reportCenterRoutes = require('./routes/reportCenterRoutes');
const historyRoutes = require('./routes/historyRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const watchlistRoutes = require('./routes/watchlistRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const fundFlowRoutes = require('./routes/fundFlowRoutes');
const multiHopInvestigationRoutes = require('./routes/multiHopInvestigationRoutes');
const contractRoutes = require('./routes/contractRoutes');
const xaiRoutes = require('./routes/xaiRoutes');
const mlRoutes = require('./routes/mlRoutes');
const walletRelationshipRoutes = require('./routes/walletRelationshipRoutes');
const walletComparisonRoutes = require('./routes/walletComparisonRoutes');
const networkVisualizationRoutes = require('./routes/networkVisualizationRoutes');
const investigationRoutes = require('./routes/investigationRoutes');
const searchRoutes = require('./routes/searchRoutes');
const transactionTimelineRoutes = require('./routes/transactionTimelineRoutes');
const aiInvestigationRoutes = require('./routes/aiInvestigationRoutes');
const evidenceIntegrityRoutes = require('./routes/evidenceIntegrityRoutes');
const riskHeatmapRoutes = require('./routes/riskHeatmapRoutes');
const behavioralFingerprintingRoutes = require('./routes/behavioralFingerprintingRoutes');
const { checkMlServiceHealth } = require('./services/mlService');
const { AppError, notFoundHandler, errorHandler } = require('./middleware/errorMiddleware');

const app = express();

// Trust proxy when deployed behind reverse proxy
app.set('trust proxy', 1);

// Request correlation ID & structured request completion log
app.use((req, res, next) => {
  const incomingId = req.headers['x-request-id'];
  const requestId =
    typeof incomingId === 'string' && /^[a-zA-Z0-9._-]{8,64}$/.test(incomingId)
      ? incomingId
      : crypto.randomUUID();
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startedAt = Date.now();
  res.on('finish', () => {
    logger.info('HTTP request completed', {
      requestId,
      method: req.method,
      path: req.originalUrl,
      statusCode: res.statusCode,
      durationMs: Date.now() - startedAt,
    });
  });

  next();
});

// Security headers
app.use(helmet());

// CORS configuration supporting single or comma-separated FRONTEND_URL origins
const allowedOrigins = env.FRONTEND_URL.split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) {
        return callback(null, true);
      }
      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      if (env.NODE_ENV !== 'production' && allowedOrigins.includes('*')) {
        return callback(null, true);
      }
      return callback(
        new AppError(`Origin ${origin} is not allowed by CORS policy.`, 403)
      );
    },
    credentials: true,
    exposedHeaders: [
      'X-Request-Id',
      'X-Total-Count',
      'X-Page',
      'X-Limit',
      'Content-Disposition',
      'X-Report-SHA256',
      'X-Evidence-SHA256',
    ],
  })
);

// General API rate limiting (skips health endpoints and test environment)
app.use('/api', generalApiLimiter);

// Body parsers with strict payload limits
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(cookieParser());

// Normalize /api/api/* -> /api/* so both VITE_API_BASE_URL=http://localhost:5000
// and VITE_API_BASE_URL=http://localhost:5000/api work seamlessly with frontend apiClient.
app.use((req, res, next) => {
  if (req.url.startsWith('/api/api/')) {
    req.url = req.url.replace(/^\/api\/api\//, '/api/');
  }
  next();
});

// Liveness probe (process running)
app.get('/api/health/live', (req, res) => {
  res.status(200).json({
    success: true,
    status: 'alive',
    service: 'wallet-risk-analyzer-backend',
    uptimeSeconds: Math.round(process.uptime()),
  });
});

// Readiness probe (database connected)
app.get('/api/health/ready', (req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({
    success: dbReady,
    status: dbReady ? 'ready' : 'not_ready',
    database: dbReady ? 'connected' : 'disconnected',
  });
});

// Aggregated operational health endpoint (reports each dependency independently, never exposes secrets)
app.get('/api/health', async (req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  const mlHealth = await checkMlServiceHealth();
  const providerConfigured = Boolean(env.ETHERSCAN_API_KEY || env.ALCHEMY_API_KEY);
  const mlHealthy =
    !mlHealth.enabled || mlHealth.status === 'reachable';

  const overallStatus = !dbReady
    ? 'unhealthy'
    : providerConfigured && mlHealthy
      ? 'healthy'
      : 'degraded';

  res.status(dbReady ? 200 : 503).json({
    success: dbReady,
    status: overallStatus,
    application: 'running',
    service: 'wallet-risk-analyzer-backend',
    environment: env.NODE_ENV,
    database: dbReady ? 'connected' : 'disconnected',
    blockchainProvider: {
      status: providerConfigured ? 'configured' : 'unconfigured',
      etherscanConfigured: Boolean(env.ETHERSCAN_API_KEY),
      alchemyConfigured: Boolean(env.ALCHEMY_API_KEY),
      supportedLiveChains: ['ethereum'],
    },
    mlService: {
      enabled: Boolean(mlHealth.enabled),
      status: mlHealth.status,
      ...(mlHealth.details ? { details: mlHealth.details } : {}),
    },
  });
});

// OpenAPI / Swagger Documentation (disabled by default in production unless ENABLE_SWAGGER=true)
if (env.ENABLE_SWAGGER) {
  app.get('/api/docs.json', (req, res) => res.json(swaggerSpec));
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
}

// Application Routes (ordered so static /wallet/* paths precede /:analysisId)
app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/watchlist', watchlistRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/fund-flow', fundFlowRoutes);
app.use('/api/multi-hop-investigation', multiHopInvestigationRoutes);
app.use('/api/contracts', contractRoutes);
app.use('/api/xai', xaiRoutes);
app.use('/api/ml', mlRoutes);
app.use('/api/wallet-relationships', walletRelationshipRoutes);
app.use('/api/wallet-comparison', walletComparisonRoutes);
app.use('/api/network-visualization', networkVisualizationRoutes);
app.use('/api/investigations', investigationRoutes);
app.use('/api/reports', reportCenterRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/transaction-timeline', transactionTimelineRoutes);
app.use('/api/ai-investigation', aiInvestigationRoutes);
app.use('/api/evidence-integrity', evidenceIntegrityRoutes);
app.use('/api/risk-heatmap', riskHeatmapRoutes);
app.use('/api/behavioral-fingerprinting', behavioralFingerprintingRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api/wallet', intelligenceProfileRoutes);
app.use('/api/wallet', compareRoutes);
app.use('/api/wallet', reportRoutes);
app.use('/api/wallet', historyRoutes);

// Centralized Error Handling
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
