const request = require('supertest');
const app = require('../src/app');

describe('ML Evaluation & Registry API Routes', () => {
  test('GET /api/ml/evaluation/summary responds honestly when ML service is disabled', async () => {
    const res = await request(app).get('/api/ml/evaluation/summary');
    expect([200, 503]).toContain(res.status);
    expect(res.body).toHaveProperty('available', false);
    expect(res.body).toHaveProperty('message');
  });

  test('GET /api/ml/evaluation/confusion-matrix responds honestly without fabricated metrics', async () => {
    const res = await request(app).get('/api/ml/evaluation/confusion-matrix');
    expect([200, 503]).toContain(res.status);
    expect(res.body).toHaveProperty('available', false);
  });

  test('GET /api/ml/models rejects invalid version path traversal characters', async () => {
    const res = await request(app).get('/api/ml/models/bad!version');
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  test('POST /api/ml/train strictly requires authentication', async () => {
    const res = await request(app)
      .post('/api/ml/train')
      .send({ data_dir: '/some/path' });
    expect(res.status).toBe(401);
  });
});
