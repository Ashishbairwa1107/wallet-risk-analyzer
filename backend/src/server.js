const env = require('./config/environment');
const logger = require('./utils/logger');
const { connectDatabase, disconnectDatabase } = require('./config/database');
const app = require('./app');

async function startServer() {
  const envCheck = env.validateEnvironment(env);
  for (const warning of envCheck.warnings) {
    logger.warn('Startup configuration warning', { warning });
  }
  if (!envCheck.valid) {
    logger.error('Fatal startup configuration error', { errors: envCheck.errors });
    process.exit(1);
  }

  try {
    await connectDatabase();
  } catch (err) {
    logger.error('Failed to connect to MongoDB', { error: err });
    process.exit(1);
  }

  const server = app.listen(env.PORT, () => {
    logger.info('Wallet Risk Analyzer backend started', {
      port: env.PORT,
      environment: env.NODE_ENV,
      swaggerEnabled: env.ENABLE_SWAGGER,
      mlServiceEnabled: env.ML_SERVICE_ENABLED,
    });
  });

  const gracefulShutdown = async (signal) => {
    logger.info('Graceful shutdown initiated', { signal });
    const forceTimer = setTimeout(() => {
      logger.error('Forced shutdown after timeout', { signal });
      process.exit(1);
    }, 10000);
    forceTimer.unref();

    server.close(async () => {
      try {
        await disconnectDatabase();
        logger.info('HTTP server and MongoDB connection closed cleanly');
        process.exit(0);
      } catch (err) {
        logger.error('Error during shutdown cleanup', { error: err });
        process.exit(1);
      }
    });
  };

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled promise rejection', { error: reason });
  });
}

startServer();
