const env = require('./config/environment');
const { connectDatabase, disconnectDatabase } = require('./config/database');
const app = require('./app');

async function startServer() {
  if (!env.JWT_SECRET) {
    console.error('Fatal startup error: JWT_SECRET must be set in backend/.env');
    process.exit(1);
  }

  try {
    await connectDatabase();
  } catch (err) {
    console.error(`Failed to connect to MongoDB: ${err.message}`);
    process.exit(1);
  }

  const server = app.listen(env.PORT, () => {
    console.log(
      `Wallet Risk Analyzer backend listening on http://localhost:${env.PORT} (${env.NODE_ENV})`
    );
    console.log(`Swagger API docs available at http://localhost:${env.PORT}/api/docs`);
  });

  const gracefulShutdown = async (signal) => {
    console.log(`${signal} received. Closing HTTP server and MongoDB connection...`);
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
}

startServer();
