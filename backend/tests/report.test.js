const fs = require('fs');
const request = require('supertest');
const axios = require('axios');
const app = require('../src/app');
const env = require('../src/config/environment');
const Report = require('../src/models/Report');

jest.mock('axios');

const SAMPLE_WALLET = '0x7a3d91b4c2e8f0519a6d33b8472e1c4095f1e28a';
const COUNTERPARTY = '0x4444444444444444444444444444444444444444';

describe('PDF Report Generation & Listing', () => {
  const originalKey = env.ETHERSCAN_API_KEY;
  const createdFiles = [];

  beforeEach(() => {
    env.ETHERSCAN_API_KEY = 'dummy-key';
    env.ML_SERVICE_ENABLED = false;
  });

  afterEach(() => {
    env.ETHERSCAN_API_KEY = originalKey;
    jest.resetAllMocks();
    while (createdFiles.length > 0) {
      const f = createdFiles.pop();
      if (f && fs.existsSync(f)) fs.unlinkSync(f);
    }
  });

  test('generates a genuine PDF report and enforces owner access', async () => {
    axios.get.mockResolvedValueOnce({
      data: {
        status: '1',
        message: 'OK',
        result: [
          {
            hash: '0xcccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc',
            timeStamp: String(Math.floor(Date.now() / 1000) - 7200),
            from: COUNTERPARTY,
            to: SAMPLE_WALLET,
            value: '500000000000000000',
            blockNumber: '19000200',
            isError: '0',
            txreceipt_status: '1',
          },
        ],
      },
    });

    const owner = await request(app).post('/api/auth/register').send({
      fullName: 'Report Owner',
      email: 'reportowner@example.com',
      password: 'Password123',
    });
    const otherUser = await request(app).post('/api/auth/register').send({
      fullName: 'Other User',
      email: 'other@example.com',
      password: 'Password123',
    });

    const analyzeRes = await request(app)
      .post('/api/wallet/analyze')
      .set('Authorization', `Bearer ${owner.body.token}`)
      .send({ wallet_address: SAMPLE_WALLET, chain: 'ethereum' });

    const analysisId = analyzeRes.body.analysisId;

    // Unauthorized user blocked
    const forbiddenPdf = await request(app)
      .get(`/api/wallet/report/${analysisId}`)
      .set('Authorization', `Bearer ${otherUser.body.token}`);
    expect(forbiddenPdf.statusCode).toBe(403);

    // Owner generates PDF
    const pdfRes = await request(app)
      .get(`/api/wallet/report/${analysisId}`)
      .set('Authorization', `Bearer ${owner.body.token}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });

    expect(pdfRes.statusCode).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(pdfRes.body.slice(0, 5).toString('utf8')).toBe('%PDF-');

    const reportRecord = await Report.findOne({ analysisId });
    expect(reportRecord).not.toBeNull();
    expect(fs.existsSync(reportRecord.filePath)).toBe(true);
    createdFiles.push(reportRecord.filePath);

    const listRes = await request(app)
      .get('/api/wallet/reports')
      .set('Authorization', `Bearer ${owner.body.token}`);
    expect(listRes.statusCode).toBe(200);
    expect(listRes.body).toHaveLength(1);
  });
});
