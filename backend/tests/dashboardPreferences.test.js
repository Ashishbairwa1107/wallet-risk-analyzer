const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const WalletAnalysis = require('../src/models/WalletAnalysis');
const { DASHBOARD_WIDGET_REGISTRY } = require('../src/config/dashboardWidgets');

async function registerUser(email, fullName = 'Test Analyst') {
  const res = await request(app).post('/api/auth/register').send({
    fullName,
    email,
    password: 'Password123',
  });
  return {
    token: res.body.token,
    user: res.body.user,
  };
}

describe('Customizable Dashboard Preferences APIs', () => {
  test('rejects unauthenticated requests with 401', async () => {
    const getRes = await request(app).get('/api/dashboard/preferences');
    const putRes = await request(app).put('/api/dashboard/preferences').send({ layout: [] });
    const resetRes = await request(app).post('/api/dashboard/preferences/reset');

    expect(getRes.statusCode).toBe(401);
    expect(putRes.statusCode).toBe(401);
    expect(resetRes.statusCode).toBe(401);
  });

  test('returns default layout for a new authenticated user', async () => {
    const { token } = await registerUser('default-dash@example.com');

    const res = await request(app)
      .get('/api/dashboard/preferences')
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.isDefault).toBe(true);
    expect(res.body.layout).toHaveLength(DASHBOARD_WIDGET_REGISTRY.length);
    expect(res.body.updatedAt).toBeNull();

    const watchlistWidget = res.body.layout.find((w) => w.widgetId === 'watchlist-overview');
    const inOutWidget = res.body.layout.find((w) => w.widgetId === 'incoming-vs-outgoing');
    expect(watchlistWidget.visible).toBe(false);
    expect(inOutWidget.visible).toBe(false);
  });

  test('saves, retrieves, and persists custom layout independently per user', async () => {
    const userA = await registerUser('alice-dash@example.com', 'Alice');
    const userB = await registerUser('bob-dash@example.com', 'Bob');

    const customLayout = [
      { widgetId: 'high-risk-wallets', visible: true, order: 1, size: 'small' },
      { widgetId: 'total-wallets', visible: false, order: 2, size: 'small' },
      { widgetId: 'risk-distribution', visible: true, order: 3, size: 'large' },
      { widgetId: 'watchlist-overview', visible: true, order: 4, size: 'medium' },
      { widgetId: 'recent-investigations', visible: false, order: 5, size: 'medium' },
    ];

    const saveRes = await request(app)
      .put('/api/dashboard/preferences')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ layout: customLayout });

    expect(saveRes.statusCode).toBe(200);
    expect(saveRes.body.success).toBe(true);
    expect(saveRes.body.isDefault).toBe(false);
    expect(saveRes.body.updatedAt).toBeTruthy();

    // User A retrieves saved layout
    const aliceGet = await request(app)
      .get('/api/dashboard/preferences')
      .set('Authorization', `Bearer ${userA.token}`);

    expect(aliceGet.statusCode).toBe(200);
    expect(aliceGet.body.isDefault).toBe(false);
    expect(aliceGet.body.layout[0].widgetId).toBe('high-risk-wallets');
    expect(aliceGet.body.layout.find((w) => w.widgetId === 'total-wallets').visible).toBe(false);
    expect(aliceGet.body.layout.find((w) => w.widgetId === 'risk-distribution').size).toBe('large');
    expect(aliceGet.body.layout.find((w) => w.widgetId === 'watchlist-overview').visible).toBe(true);
    // Missing widgets should still be merged back with defaults
    expect(aliceGet.body.layout).toHaveLength(DASHBOARD_WIDGET_REGISTRY.length);

    // User B remains unaffected (default layout)
    const bobGet = await request(app)
      .get('/api/dashboard/preferences')
      .set('Authorization', `Bearer ${userB.token}`);

    expect(bobGet.statusCode).toBe(200);
    expect(bobGet.body.isDefault).toBe(true);
    expect(bobGet.body.layout[0].widgetId).toBe('total-wallets');
    expect(bobGet.body.layout.find((w) => w.widgetId === 'watchlist-overview').visible).toBe(false);
  });

  test('validates widget IDs, duplicates, visibility, and allowed sizes', async () => {
    const { token } = await registerUser('validate-dash@example.com');

    // Unknown widgetId
    const unknownRes = await request(app)
      .put('/api/dashboard/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({
        layout: [{ widgetId: 'fake-widget', visible: true, order: 1, size: 'small' }],
      });
    expect(unknownRes.statusCode).toBe(400);

    // Duplicate widgetId
    const dupRes = await request(app)
      .put('/api/dashboard/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({
        layout: [
          { widgetId: 'total-wallets', visible: true, order: 1, size: 'small' },
          { widgetId: 'total-wallets', visible: false, order: 2, size: 'small' },
        ],
      });
    expect(dupRes.statusCode).toBe(400);

    // Invalid size for KPI stat card
    const badStatSize = await request(app)
      .put('/api/dashboard/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({
        layout: [{ widgetId: 'total-wallets', visible: true, order: 1, size: 'large' }],
      });
    expect(badStatSize.statusCode).toBe(400);

    // Invalid size for Recent Wallet Analyses table
    const badTableSize = await request(app)
      .put('/api/dashboard/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({
        layout: [{ widgetId: 'recent-analyses', visible: true, order: 1, size: 'small' }],
      });
    expect(badTableSize.statusCode).toBe(400);

    // Non-boolean visible
    const badVisible = await request(app)
      .put('/api/dashboard/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({
        layout: [{ widgetId: 'total-wallets', visible: 'yes', order: 1, size: 'small' }],
      });
    expect(badVisible.statusCode).toBe(400);
  });

  test('merges outdated/invalid persisted DB layout gracefully on GET', async () => {
    const { token, user } = await registerUser('legacy-dash@example.com');

    await User.findByIdAndUpdate(user.id, {
      $set: {
        dashboardPreferences: {
          layout: [
            { widgetId: 'removed-legacy-widget', visible: true, order: 1, size: 'small' },
            { widgetId: 'risk-distribution', visible: true, order: 2, size: 'medium' },
            { widgetId: 'risk-distribution', visible: false, order: 3, size: 'small' },
          ],
          updatedAt: new Date(),
        },
      },
    });

    const res = await request(app)
      .get('/api/dashboard/preferences')
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.layout.some((w) => w.widgetId === 'removed-legacy-widget')).toBe(false);
    expect(
      res.body.layout.filter((w) => w.widgetId === 'risk-distribution')
    ).toHaveLength(1);
    expect(res.body.layout.find((w) => w.widgetId === 'risk-distribution').size).toBe('medium');
    expect(res.body.layout).toHaveLength(DASHBOARD_WIDGET_REGISTRY.length);
  });

  test('resets user dashboard preferences to default layout', async () => {
    const { token } = await registerUser('reset-dash@example.com');

    await request(app)
      .put('/api/dashboard/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({
        layout: [{ widgetId: 'total-wallets', visible: false, order: 1, size: 'small' }],
      });

    const resetRes = await request(app)
      .post('/api/dashboard/preferences/reset')
      .set('Authorization', `Bearer ${token}`);

    expect(resetRes.statusCode).toBe(200);
    expect(resetRes.body.success).toBe(true);
    expect(resetRes.body.isDefault).toBe(true);
    expect(resetRes.body.layout.find((w) => w.widgetId === 'total-wallets').visible).toBe(true);
    expect(resetRes.body.layout).toHaveLength(DASHBOARD_WIDGET_REGISTRY.length);
  });

  test('GET /api/dashboard/metrics returns incomingVsOutgoing from stored WalletAnalysis records', async () => {
    const { token, user } = await registerUser('metrics-dash@example.com');

    await WalletAnalysis.create({
      userId: user.id,
      walletAddress: '0x7a3d91b4c2e8f0519a6d33b8472e1c4095f1e28a',
      blockchain: 'ethereum',
      riskScore: 42,
      riskLevel: 'MEDIUM',
      riskCategory: 'Medium',
      analysisSource: 'demo',
      totalTransactions: 10,
      incomingTransactions: 6,
      outgoingTransactions: 4,
      incomingValue: 12.5,
      outgoingValue: 7.25,
      averageTransactionValue: 1.975,
      uniqueCounterparties: 5,
    });

    const res = await request(app)
      .get('/api/dashboard/metrics')
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.body.incomingVsOutgoing)).toBe(true);
    expect(res.body.incomingVsOutgoing).toHaveLength(1);
    expect(res.body.incomingVsOutgoing[0]).toMatchObject({
      incomingTx: 6,
      outgoingTx: 4,
      incomingEth: 12.5,
      outgoingEth: 7.25,
    });
  });
});
