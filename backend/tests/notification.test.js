const fs = require('fs');
const request = require('supertest');
const axios = require('axios');
const app = require('../src/app');
const env = require('../src/config/environment');
const Notification = require('../src/models/Notification');
const Report = require('../src/models/Report');
const WalletAnalysis = require('../src/models/WalletAnalysis');
const { handleAnalysisNotifications } = require('../src/services/notificationService');

jest.mock('axios');

const SAMPLE_WALLET = '0x7a3d91b4c2e8f0519a6d33b8472e1c4095f1e28a';
const HIGH_RISK_WALLET = '0x9999999999999999999999999999999999999999';
const COUNTERPARTY_1 = '0x1111111111111111111111111111111111111111';
const COUNTERPARTY_2 = '0x2222222222222222222222222222222222222222';

function makeLowRiskTxs(wallet) {
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    data: {
      status: '1',
      message: 'OK',
      result: [
        {
          hash: '0x1111111111111111111111111111111111111111111111111111111111111111',
          timeStamp: String(nowSec - 86400 * 5),
          from: COUNTERPARTY_1,
          to: wallet,
          value: '1000000000000000000',
          blockNumber: '19000001',
          isError: '0',
          txreceipt_status: '1',
        },
        {
          hash: '0x2222222222222222222222222222222222222222222222222222222222222222',
          timeStamp: String(nowSec - 86400 * 2),
          from: wallet,
          to: COUNTERPARTY_2,
          value: '250000000000000000',
          blockNumber: '19000050',
          isError: '0',
          txreceipt_status: '1',
        },
      ],
    },
  };
}

/**
 * Generates realistic on-chain transactions triggering High/Critical risk in riskCalculator:
 * - High frequency (>= 15 tx/day across 1 day window)
 * - Rapid pass-through (>= 3 outgoing within 1h of incoming with ~1.0 ratio)
 * - High counterparty concentration (all with COUNTERPARTY_1)
 * - Failed transaction ratio (>= 25% failed & >= 3 failed)
 */
function makeHighRiskTxs(wallet) {
  const baseSec = Math.floor(Date.now() / 1000) - 3600;
  const result = [];

  for (let i = 0; i < 8; i += 1) {
    const inTs = baseSec + i * 300;
    const outTs = inTs + 60;
    const isFailed = i < 4;

    result.push({
      hash: `0x${String(i * 2 + 1).padStart(64, 'a')}`,
      timeStamp: String(inTs),
      from: COUNTERPARTY_1,
      to: wallet,
      value: '2000000000000000000',
      blockNumber: String(19001000 + i * 2),
      isError: '0',
      txreceipt_status: '1',
    });

    result.push({
      hash: `0x${String(i * 2 + 2).padStart(64, 'b')}`,
      timeStamp: String(outTs),
      from: wallet,
      to: COUNTERPARTY_1,
      value: '1950000000000000000',
      blockNumber: String(19001001 + i * 2),
      isError: isFailed ? '1' : '0',
      txreceipt_status: isFailed ? '0' : '1',
    });
  }

  return {
    data: {
      status: '1',
      message: 'OK',
      result,
    },
  };
}

async function registerUser(fullName, email) {
  const res = await request(app).post('/api/auth/register').send({
    fullName,
    email,
    password: 'Password123',
  });
  return res.body;
}

describe('Notification Center Backend & Workflow Triggers', () => {
  const originalKey = env.ETHERSCAN_API_KEY;
  const originalAlchemy = env.ALCHEMY_API_KEY;
  const createdFiles = [];

  beforeEach(() => {
    env.ETHERSCAN_API_KEY = 'dummy-key';
    env.ML_SERVICE_ENABLED = false;
  });

  afterEach(() => {
    env.ETHERSCAN_API_KEY = originalKey;
    env.ALCHEMY_API_KEY = originalAlchemy;
    jest.resetAllMocks();
    while (createdFiles.length > 0) {
      const f = createdFiles.pop();
      if (f && fs.existsSync(f)) fs.unlinkSync(f);
    }
  });

  test('enforces authentication and rejects invalid notification IDs', async () => {
    const unauth = await request(app).get('/api/notifications');
    expect(unauth.statusCode).toBe(401);

    const unauthCount = await request(app).get('/api/notifications/unread-count');
    expect(unauthCount.statusCode).toBe(401);

    const { token } = await registerUser('Auth User', 'authnotif@example.com');

    const badRead = await request(app)
      .patch('/api/notifications/not-a-valid-id/read')
      .set('Authorization', `Bearer ${token}`);
    expect(badRead.statusCode).toBe(400);

    const badDelete = await request(app)
      .delete('/api/notifications/not-a-valid-id')
      .set('Authorization', `Bearer ${token}`);
    expect(badDelete.statusCode).toBe(400);
  });

  test('creates analysis_completed for low-risk wallet and high_risk for High/Critical wallet', async () => {
    const { token, user } = await registerUser('Analyst One', 'analyst1@example.com');

    // 1. Low-risk analysis
    axios.get.mockResolvedValueOnce(makeLowRiskTxs(SAMPLE_WALLET));
    const lowRes = await request(app)
      .post('/api/wallet/analyze')
      .set('Authorization', `Bearer ${token}`)
      .send({ wallet_address: SAMPLE_WALLET, chain: 'ethereum' });

    expect(lowRes.statusCode).toBe(200);
    expect(['Low', 'Medium']).toContain(lowRes.body.riskCategory);

    let listRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${token}`);
    expect(listRes.statusCode).toBe(200);
    expect(listRes.body.total).toBe(1);
    expect(listRes.body.unreadCount).toBe(1);
    expect(listRes.body.notifications[0].type).toBe('analysis_completed');
    expect(listRes.body.notifications[0].walletAddress).toBe(SAMPLE_WALLET);
    expect(listRes.body.notifications[0].blockchain).toBe('ethereum');
    expect(listRes.body.notifications[0].analysisId).toBe(lowRes.body.analysisId);
    expect(listRes.body.notifications[0].metadata.riskScore).toBe(lowRes.body.riskScore);
    expect(listRes.body.notifications[0].metadata.link).toBe(`/results/${lowRes.body.analysisId}`);

    // 2. High/Critical-risk analysis
    axios.get.mockResolvedValueOnce(makeHighRiskTxs(HIGH_RISK_WALLET));
    const highRes = await request(app)
      .post('/api/wallet/analyze')
      .set('Authorization', `Bearer ${token}`)
      .send({ wallet_address: HIGH_RISK_WALLET, chain: 'ethereum' });

    expect(highRes.statusCode).toBe(200);
    expect(['High', 'Critical']).toContain(highRes.body.riskCategory);

    listRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${token}`);
    expect(listRes.statusCode).toBe(200);
    expect(listRes.body.total).toBe(3); // 1 from lowRes + 2 from highRes (analysis_completed + high_risk)
    expect(listRes.body.unreadCount).toBe(3);

    const highRiskNotif = listRes.body.notifications.find((n) => n.type === 'high_risk');
    expect(highRiskNotif).toBeDefined();
    expect(highRiskNotif.walletAddress).toBe(HIGH_RISK_WALLET);
    expect(highRiskNotif.metadata.riskCategory).toBe(highRes.body.riskCategory);
    expect(Array.isArray(highRiskNotif.metadata.indicators)).toBe(true);
    expect(highRiskNotif.metadata.indicators.length).toBeGreaterThan(0);
    expect(highRiskNotif.metadata.link).toBe(`/results/${highRes.body.analysisId}`);

    // 3. Deduplication guard on repeated call for same analysis
    const savedDoc = await WalletAnalysis.findById(highRes.body.analysisId);
    await handleAnalysisNotifications({ userId: user.id, analysis: savedDoc });
    const countAfterDup = await Notification.countDocuments({ userId: user.id });
    expect(countAfterDup).toBe(3);
  });

  test('does not create notifications for failed or unauthenticated analyses', async () => {
    const { token } = await registerUser('Failure Check', 'failcheck@example.com');

    // Invalid address -> 400
    const badAddr = await request(app)
      .post('/api/wallet/analyze')
      .set('Authorization', `Bearer ${token}`)
      .send({ wallet_address: 'invalid-addr', chain: 'ethereum' });
    expect(badAddr.statusCode).toBe(400);

    // Upstream failure -> 502
    axios.get.mockRejectedValueOnce(new Error('Upstream timeout'));
    const upstreamErr = await request(app)
      .post('/api/wallet/analyze')
      .set('Authorization', `Bearer ${token}`)
      .send({ wallet_address: SAMPLE_WALLET, chain: 'ethereum' });
    expect(upstreamErr.statusCode).toBe(502);

    // Missing keys -> 503
    env.ETHERSCAN_API_KEY = '';
    env.ALCHEMY_API_KEY = '';
    const missingKey = await request(app)
      .post('/api/wallet/analyze')
      .set('Authorization', `Bearer ${token}`)
      .send({ wallet_address: SAMPLE_WALLET, chain: 'ethereum' });
    expect(missingKey.statusCode).toBe(503);

    const count = await Notification.countDocuments();
    expect(count).toBe(0);
  });

  test('creates report_generated notification only on successful PDF generation and prevents duplicates', async () => {
    const owner = await registerUser('Report Owner', 'repnotif@example.com');
    const other = await registerUser('Other User', 'repother@example.com');

    axios.get.mockResolvedValueOnce(makeLowRiskTxs(SAMPLE_WALLET));
    const analyzeRes = await request(app)
      .post('/api/wallet/analyze')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ wallet_address: SAMPLE_WALLET, chain: 'ethereum' });

    const analysisId = analyzeRes.body.analysisId;

    // Failed report access (403 by another user) creates no notification
    const forbiddenPdf = await request(app)
      .get(`/api/wallet/report/${analysisId}`)
      .set('Authorization', `Bearer ${other.token}`);
    expect(forbiddenPdf.statusCode).toBe(403);
    expect(await Notification.countDocuments({ type: 'report_generated' })).toBe(0);

    // Non-existent analysis (404) creates no notification
    const notFoundPdf = await request(app)
      .get('/api/wallet/report/507f1f77bcf86cd799439011')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(notFoundPdf.statusCode).toBe(404);
    expect(await Notification.countDocuments({ type: 'report_generated' })).toBe(0);

    // Successful PDF download
    const pdfRes = await request(app)
      .get(`/api/wallet/report/${analysisId}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(pdfRes.statusCode).toBe(200);

    const reportDoc = await Report.findOne({ analysisId });
    expect(reportDoc).not.toBeNull();
    createdFiles.push(reportDoc.filePath);

    let reportNotifs = await Notification.find({
      userId: owner.user.id,
      type: 'report_generated',
    });
    expect(reportNotifs).toHaveLength(1);
    expect(reportNotifs[0].reportId.toString()).toBe(reportDoc._id.toString());
    expect(reportNotifs[0].analysisId.toString()).toBe(analysisId);
    expect(reportNotifs[0].metadata.reportType).toBe('pdf');
    expect(reportNotifs[0].metadata.downloadUrl).toBe(`/api/wallet/report/${analysisId}`);

    // Repeated PDF download for same report does not duplicate notification
    const secondPdfRes = await request(app)
      .get(`/api/wallet/report/${analysisId}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(secondPdfRes.statusCode).toBe(200);

    reportNotifs = await Notification.find({
      userId: owner.user.id,
      type: 'report_generated',
    });
    expect(reportNotifs).toHaveLength(1);
  });

  test('supports pagination, filtering, mark-read, mark-all-read, delete, clear-all, and strict ownership', async () => {
    const userA = await registerUser('User A', 'notif_a@example.com');
    const userB = await registerUser('User B', 'notif_b@example.com');

    axios.get.mockResolvedValueOnce(makeHighRiskTxs(HIGH_RISK_WALLET));
    const analyzeA = await request(app)
      .post('/api/wallet/analyze')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ wallet_address: HIGH_RISK_WALLET, chain: 'ethereum' });

    const pdfA = await request(app)
      .get(`/api/wallet/report/${analyzeA.body.analysisId}`)
      .set('Authorization', `Bearer ${userA.token}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(pdfA.statusCode).toBe(200);
    const reportDoc = await Report.findOne({ analysisId: analyzeA.body.analysisId });
    if (reportDoc?.filePath) createdFiles.push(reportDoc.filePath);

    // User A has 3 unread notifications: analysis_completed, high_risk, report_generated
    const countA = await request(app)
      .get('/api/notifications/unread-count')
      .set('Authorization', `Bearer ${userA.token}`);
    expect(countA.statusCode).toBe(200);
    expect(countA.body.unreadCount).toBe(3);

    // User B sees 0 notifications
    const listB = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${userB.token}`);
    expect(listB.statusCode).toBe(200);
    expect(listB.body.total).toBe(0);
    expect(listB.body.unreadCount).toBe(0);

    // Pagination & type filter for User A
    const page1 = await request(app)
      .get('/api/notifications?page=1&limit=2')
      .set('Authorization', `Bearer ${userA.token}`);
    expect(page1.statusCode).toBe(200);
    expect(page1.body.notifications).toHaveLength(2);
    expect(page1.body.total).toBe(3);
    expect(page1.body.hasMore).toBe(true);

    const highFilter = await request(app)
      .get('/api/notifications?type=high_risk')
      .set('Authorization', `Bearer ${userA.token}`);
    expect(highFilter.statusCode).toBe(200);
    expect(highFilter.body.total).toBe(1);
    const targetId = highFilter.body.notifications[0].id;

    // User B cannot mark read or delete User A's notification
    const forbiddenRead = await request(app)
      .patch(`/api/notifications/${targetId}/read`)
      .set('Authorization', `Bearer ${userB.token}`);
    expect(forbiddenRead.statusCode).toBe(403);

    const forbiddenDelete = await request(app)
      .delete(`/api/notifications/${targetId}`)
      .set('Authorization', `Bearer ${userB.token}`);
    expect(forbiddenDelete.statusCode).toBe(403);

    // User A marks one notification as read
    const readRes = await request(app)
      .patch(`/api/notifications/${targetId}/read`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(readRes.statusCode).toBe(200);
    expect(readRes.body.notification.isRead).toBe(true);
    expect(readRes.body.unreadCount).toBe(2);

    // Filter by unread/read status
    const unreadList = await request(app)
      .get('/api/notifications?status=unread')
      .set('Authorization', `Bearer ${userA.token}`);
    expect(unreadList.body.total).toBe(2);

    const readList = await request(app)
      .get('/api/notifications?status=read')
      .set('Authorization', `Bearer ${userA.token}`);
    expect(readList.body.total).toBe(1);

    // Mark all read
    const markAllRes = await request(app)
      .patch('/api/notifications/mark-all-read')
      .set('Authorization', `Bearer ${userA.token}`);
    expect(markAllRes.statusCode).toBe(200);
    expect(markAllRes.body.unreadCount).toBe(0);

    // Delete single notification
    const delOneRes = await request(app)
      .delete(`/api/notifications/${targetId}`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(delOneRes.statusCode).toBe(200);
    expect(await Notification.countDocuments({ userId: userA.user.id })).toBe(2);

    // Clear all notifications
    const clearRes = await request(app)
      .delete('/api/notifications')
      .set('Authorization', `Bearer ${userA.token}`);
    expect(clearRes.statusCode).toBe(200);
    expect(clearRes.body.deletedCount).toBe(2);
    expect(await Notification.countDocuments({ userId: userA.user.id })).toBe(0);
  });

  test('respects notification preferences and preserves existing notifications when disabled', async () => {
    const { token, user } = await registerUser('Pref User', 'prefs@example.com');

    // Initial preferences all true
    const initPrefs = await request(app)
      .get('/api/notifications/preferences')
      .set('Authorization', `Bearer ${token}`);
    expect(initPrefs.statusCode).toBe(200);
    expect(initPrefs.body.preferences).toEqual({
      analysisCompleted: true,
      highRisk: true,
      reportGenerated: true,
    });

    // Generate 1 high-risk analysis -> creates analysis_completed + high_risk (2 notifications)
    axios.get.mockResolvedValueOnce(makeHighRiskTxs(HIGH_RISK_WALLET));
    const firstAnalyze = await request(app)
      .post('/api/wallet/analyze')
      .set('Authorization', `Bearer ${token}`)
      .send({ wallet_address: HIGH_RISK_WALLET, chain: 'ethereum' });
    expect(firstAnalyze.statusCode).toBe(200);
    expect(await Notification.countDocuments({ userId: user.id })).toBe(2);

    // Disable highRisk and reportGenerated
    const updPrefs = await request(app)
      .put('/api/notifications/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({ highRisk: false, reportGenerated: false });
    expect(updPrefs.statusCode).toBe(200);
    expect(updPrefs.body.preferences).toEqual({
      analysisCompleted: true,
      highRisk: false,
      reportGenerated: false,
    });

    // Existing high_risk notification must NOT be deleted
    expect(await Notification.countDocuments({ userId: user.id, type: 'high_risk' })).toBe(1);

    // Run another high-risk analysis -> only analysis_completed should be created (total = 3)
    axios.get.mockResolvedValueOnce(makeHighRiskTxs(HIGH_RISK_WALLET));
    const secondAnalyze = await request(app)
      .post('/api/wallet/analyze')
      .set('Authorization', `Bearer ${token}`)
      .send({ wallet_address: HIGH_RISK_WALLET, chain: 'ethereum' });
    expect(secondAnalyze.statusCode).toBe(200);

    expect(await Notification.countDocuments({ userId: user.id })).toBe(3);
    expect(await Notification.countDocuments({ userId: user.id, type: 'analysis_completed' })).toBe(2);
    expect(await Notification.countDocuments({ userId: user.id, type: 'high_risk' })).toBe(1);

    // Generate PDF report -> reportGenerated is disabled so 0 report_generated notifications created
    const pdfRes = await request(app)
      .get(`/api/wallet/report/${secondAnalyze.body.analysisId}`)
      .set('Authorization', `Bearer ${token}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(pdfRes.statusCode).toBe(200);
    const reportDoc = await Report.findOne({ analysisId: secondAnalyze.body.analysisId });
    if (reportDoc?.filePath) createdFiles.push(reportDoc.filePath);

    expect(await Notification.countDocuments({ userId: user.id, type: 'report_generated' })).toBe(0);
  });
});
