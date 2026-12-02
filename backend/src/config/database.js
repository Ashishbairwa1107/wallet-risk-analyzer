const mongoose = require('mongoose');
const env = require('./environment');

/**
 * Connect to MongoDB using Mongoose.
 * Uses MONGODB_URI from environment configuration unless overridden (e.g. tests).
 */
async function connectDatabase(uriOverride) {
  const uri = uriOverride || env.MONGODB_URI;
  if (!uri) {
    throw new Error(
      'MONGODB_URI is not configured. Set MONGODB_URI in backend/.env to connect to MongoDB Atlas or a local MongoDB instance.'
    );
  }

  mongoose.set('strictQuery', true);

  const connection = await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
  });

  if (env.NODE_ENV !== 'test') {
    console.log(`MongoDB connected: ${connection.connection.host}/${connection.connection.name}`);
  }

  return connection;
}

async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

module.exports = {
  connectDatabase,
  disconnectDatabase,
};
