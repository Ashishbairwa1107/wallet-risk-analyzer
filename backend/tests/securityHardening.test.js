const request = require('supertest');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const app = require('../src/app');
const env = require('../src/config/environment');
const User = require('../src/models/User');
const WalletAnalysis = require('../src/models/WalletAnalysis');
const Watchlist = require('../src/models/Watchlist');
const Notification = require('../src/models/Notification');
const InvestigationCase = require('../src/models/InvestigationCase');
const { buildLimiter } = require('../src/middleware/rateLimitMiddleware');
const { isValidObjectId } = require('../src/utils/validators');
const { redactString, redactObject } = require('../src/utils/logger');

async function registerUser(email, password = 'StrongPassword123', fullName = 'Test Analyst') {
  const res = await request(app).post('/api/auth/register').send({
    fullName,
    email,
    password,
  });
  return { user: res.body.user, token: res.body.token };
}

describe('Security Hardening — Auth, RBAC, Validation, Rate Limits & Indexes', () => {
  test('enforces strict 24-hex ObjectId validation', () => {
    expect(isValidObjectId('123456789012')).toBe(false); // 12-char ASCII string Mongoose used to accept
    expect(isValidObjectId('not-an-id')).toBe(false);
    expect(isValidObjectId('507f1f77bcf86cd799439011')).toBe(true);
  });

  test('rejects missing, malformed, and expired JWT tokens with 401', async () => {
    const missing = await request(app).get('/api/auth/me');
    expect(missing.statusCode).toBe(401);

    const invalid = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer malformed.jwt.token');
    expect(invalid.statusCode).toBe(401);

    const expired = jwt.sign(
      { id: new mongoose.Types.ObjectId().toString(), tv: 0 },
      env.JWT_SECRET,
      { expiresIn: '-10s' }
    );
    const expiredRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expired}`);
    expect(expiredRes.statusCode).toBe(401);
  });

  test('invalidates JWT server-side after logout', async () => {
    const { token } = await registerUser('logout-revoke@example.com');

    const before = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(before.statusCode).toBe(200);

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${token}`);
    expect(logoutRes.statusCode).toBe(200);

    const after = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(after.statusCode).toBe(401);
  });

  test('invalidates previous JWT after password change and returns a working rotated token', async () => {
    const { token: oldToken } = await registerUser('pw-rotate@example.com');

    const changeRes = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${oldToken}`)
      .send({
        currentPassword: 'StrongPassword123',
        newPassword: 'UpdatedPassword456',
      });
    expect(changeRes.statusCode).toBe(200);
    expect(changeRes.body.token).toBeTruthy();

    const oldCheck = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${oldToken}`);
    expect(oldCheck.statusCode).toBe(401);

    const newCheck = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${changeRes.body.token}`);
    expect(newCheck.statusCode).toBe(200);
  });

  test('blocks non-admin users from ML training endpoints with 403', async () => {
    const { token: userToken } = await registerUser('researcher@example.com');

    const trainRes = await request(app)
      .post('/api/ml/train')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ data_dir: '/tmp/elliptic' });
    expect(trainRes.statusCode).toBe(403);

    const statusRes = await request(app)
      .get('/api/ml/train/job-123')
      .set('Authorization', `Bearer ${userToken}`);
    expect(statusRes.statusCode).toBe(403);

    // Promote user to admin and verify RBAC passes (returns 503 because ML service is disabled in tests)
    await User.updateOne({ email: 'researcher@example.com' }, { $set: { role: 'admin' } });
    const adminRes = await request(app)
      .get('/api/ml/train/job-123')
      .set('Authorization', `Bearer ${userToken}`);
    expect(adminRes.statusCode).toBe(503);
  });

  test('prevents cross-user IDOR access on analyses, watchlist, and notifications', async () => {
    const userA = await registerUser('owner-a@example.com');
    const userB = await registerUser('intruder-b@example.com');

    const analysis = await WalletAnalysis.create({
      userId: userA.user.id,
      walletAddress: '0x1111111111111111111111111111111111111111',
      blockchain: 'ethereum',
      riskScore: 45,
      riskLevel: 'MEDIUM',
      riskCategory: 'Medium',
      analysisSource: 'live',
      modelVersion: 'rule-based-baseline-v1',
    });

    const watch = await Watchlist.create({
      userId: userA.user.id,
      walletAddress: '0x2222222222222222222222222222222222222222',
      blockchain: 'ethereum',
      label: 'Private Target',
    });

    const notif = await Notification.create({
      userId: userA.user.id,
      type: 'analysis_completed',
      title: 'Private Alert',
      message: 'Scoped to user A only.',
    });

    const a1 = await request(app)
      .get(`/api/wallet/${analysis._id}`)
      .set('Authorization', `Bearer ${userB.token}`);
    expect(a1.statusCode).toBe(403);

    const a2 = await request(app)
      .delete(`/api/wallet/${analysis._id}`)
      .set('Authorization', `Bearer ${userB.token}`);
    expect(a2.statusCode).toBe(403);

    const w1 = await request(app)
      .get(`/api/watchlist/${watch._id}`)
      .set('Authorization', `Bearer ${userB.token}`);
    expect(w1.statusCode).toBe(403);

    const n1 = await request(app)
      .patch(`/api/notifications/${notif._id}/read`)
      .set('Authorization', `Bearer ${userB.token}`);
    expect(n1.statusCode).toBe(403);

    // Reject 12-char non-hex string IDs cleanly with 400
    const badId = await request(app)
      .get('/api/wallet/123456789012')
      .set('Authorization', `Bearer ${userA.token}`);
    expect(badId.statusCode).toBe(400);
  });

  test('enforces rate limiting and returns HTTP 429 with RateLimit headers', async () => {
    const miniApp = express();
    miniApp.use(
      '/limited',
      buildLimiter({
        windowMs: 60 * 1000,
        max: 2,
        message: 'Rate limit exceeded.',
        forceEnable: true,
      })
    );
    miniApp.get('/limited', (req, res) => res.json({ ok: true }));

    expect((await request(miniApp).get('/limited')).statusCode).toBe(200);
    expect((await request(miniApp).get('/limited')).statusCode).toBe(200);
    const blocked = await request(miniApp).get('/limited');
    expect(blocked.statusCode).toBe(429);
    expect(blocked.headers['ratelimit-limit']).toBeDefined();
    expect(blocked.body.success).toBe(false);
  });

  test('returns correlation ID, independent health statuses, and CORS 403 for disallowed origins', async () => {
    const live = await request(app).get('/api/health/live');
    expect(live.statusCode).toBe(200);
    expect(live.body.status).toBe('alive');
    expect(live.headers['x-request-id']).toBeDefined();

    const ready = await request(app).get('/api/health/ready');
    expect(ready.statusCode).toBe(200);
    expect(ready.body.database).toBe('connected');

    const health = await request(app).get('/api/health');
    expect(health.statusCode).toBe(200);
    expect(health.body.application).toBe('running');
    expect(health.body.database).toBe('connected');
    expect(health.body.blockchainProvider).toBeDefined();
    expect(health.body.mlService).toBeDefined();

    const corsBlocked = await request(app)
      .get('/api/health/live')
      .set('Origin', 'https://evil-attacker.example');
    expect(corsBlocked.statusCode).toBe(403);
  });

  test('redacts secrets and credentials in structured logs', () => {
    const scrubbedUrl = redactString('mongodb+srv://admin:SuperSecretPass@cluster0.mongodb.net/db');
    expect(scrubbedUrl).not.toContain('SuperSecretPass');
    expect(scrubbedUrl).toContain('[REDACTED]');

    const scrubbedAuth = redactString('Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.abc.def');
    expect(scrubbedAuth).not.toContain('eyJhbGciOiJIUzI1NiJ9');

    const scrubbedObj = redactObject({
      apiKey: 'secret-123456',
      password: 'my-password',
      safeField: 'hello',
    });
    expect(scrubbedObj.apiKey).toBe('[REDACTED]');
    expect(scrubbedObj.password).toBe('[REDACTED]');
    expect(scrubbedObj.safeField).toBe('hello');
  });

  test('validates startup environment rules cleanly', () => {
    const badProd = env.validateEnvironment({
      PORT: 5000,
      NODE_ENV: 'production',
      MONGODB_URI: '',
      JWT_SECRET: 'replace_with_a_strong_random_secret_at_least_32_chars',
      FRONTEND_URL: 'http://localhost:5173',
      RISK_THRESHOLDS: { lowMax: 29, mediumMax: 59, highMax: 79 },
      ML_SERVICE_ENABLED: false,
    });
    expect(badProd.valid).toBe(false);
    expect(badProd.errors.length).toBeGreaterThanOrEqual(3);

    const goodProd = env.validateEnvironment({
      PORT: 5000,
      NODE_ENV: 'production',
      MONGODB_URI: 'mongodb+srv://user:pass@cluster.example.net/wra',
      JWT_SECRET: 'a9f3d2c1b0e8f7a6d5c4b3a2f1e0d9c8b7a6f5e4d3c2b1a0',
      FRONTEND_URL: 'https://wallet-risk-analyzer.vercel.app',
      RISK_THRESHOLDS: { lowMax: 29, mediumMax: 59, highMax: 79 },
      ML_SERVICE_ENABLED: true,
      ML_SERVICE_URL: 'https://ml.example.com',
      ETHERSCAN_API_KEY: 'placeholder',
    });
    expect(goodProd.valid).toBe(true);
    expect(goodProd.errors).toEqual([]);
  });

  test('verifies MongoDB indexes exist on key collections', async () => {
    await Promise.all([
      User.syncIndexes(),
      WalletAnalysis.syncIndexes(),
      InvestigationCase.syncIndexes(),
      Notification.syncIndexes(),
      Watchlist.syncIndexes(),
    ]);

    const caseIndexes = await InvestigationCase.collection.indexes();
    const hasStatusUpdated = caseIndexes.some(
      (idx) =>
        idx.key.userId === 1 &&
        idx.key.status === 1 &&
        idx.key.updatedAt === -1
    );
    expect(hasStatusUpdated).toBe(true);

    const watchIndexes = await Watchlist.collection.indexes();
    const hasUniqueWallet = watchIndexes.some(
      (idx) =>
        idx.unique === true &&
        idx.key.userId === 1 &&
        idx.key.walletAddress === 1 &&
        idx.key.blockchain === 1
    );
    expect(hasUniqueWallet).toBe(true);
  });
});
