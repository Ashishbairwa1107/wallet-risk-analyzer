const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');
const swaggerUi = require('swagger-ui-express');

const env = require('./config/environment');
const swaggerSpec = require('./config/swagger');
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
const { notFoundHandler, errorHandler } = require('./middleware/errorMiddleware');

const app = express();

// Trust proxy when deployed behind reverse proxy
app.set('trust proxy', 1);

// Security headers
app.use(helmet());

// CORS configuration supporting single or comma-separated FRONTEND_URL origins
const allowedOrigins = env.FRONTEND_URL.split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} is not allowed by CORS policy.`));
    },
    credentials: true,
    exposedHeaders: [
      'X-Total-Count',
      'X-Page',
      'X-Limit',
      'Content-Disposition',
      'X-Report-SHA256',
      'X-Evidence-SHA256',
    ],
  })
);

// Rate limiting (relaxed in automated test runs)
if (env.NODE_ENV !== 'test') {
  app.use(
    '/api',
    rateLimit({
      windowMs: env.RATE_LIMIT_WINDOW_MS,
      max: env.RATE_LIMIT_MAX_REQUESTS,
      standardHeaders: true,
      legacyHeaders: false,
      message: {
        success: false,
        message: 'Too many requests from this IP. Please try again later.',
      },
    })
  );
}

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

// Health endpoint (never exposes secrets or keys)
app.get('/api/health', async (req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  const mlHealth = await checkMlServiceHealth();

  res.status(200).json({
    success: true,
    service: 'wallet-risk-analyzer-backend',
    environment: env.NODE_ENV,
    database: dbReady ? 'connected' : 'disconnected',
    blockchainProvider: {
      etherscanConfigured: Boolean(env.ETHERSCAN_API_KEY),
      alchemyConfigured: Boolean(env.ALCHEMY_API_KEY),
      supportedLiveChains: ['ethereum'],
    },
    mlService: mlHealth,
  });
});

// OpenAPI / Swagger Documentation
app.get('/api/docs.json', (req, res) => res.json(swaggerSpec));
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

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
