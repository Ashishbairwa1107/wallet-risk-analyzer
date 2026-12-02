const request = require('supertest');
const axios = require('axios');
const app = require('../src/app');
const env = require('../src/config/environment');
const WalletAnalysis = require('../src/models/WalletAnalysis');
const Transaction = require('../src/models/Transaction');

jest.mock('axios');

const SAMPLE_WALLET = '0x7a3d91b4c2e8f0519a6d33b8472e1c4095f1e28a';
const COUNTERPARTY_1 = '0x1111111111111111111111111111111111111111';
const COUNTERPARTY_2 = '0x2222222222222222222222222222222222222222';

function makeEtherscanTxList() {
  const baseTs = Math.floor(Date.now() / 1000) - 86400;
  return {
    data: {
      status: '1',
      message: 'OK',
      result: [
        {
          hash: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          timeStamp: String(baseTs),
          from: COUNTERPARTY_1,
          to: SAMPLE_WALLET,
          value: '2500000000000000000',
          blockNumber: '19000001',
          isError: '0',
          txreceipt_status: '1',
        },
        {
          hash: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
          timeStamp: String(baseTs + 600),
          from: SAMPLE_WALLET,
          to: COUNTERPARTY_2,
          value: '2400000000000000000',
          blockNumber: '19000005',
          isError: '0',
          txreceipt_status: '1',
        },
      ],
    },
  };
}

describe('Wallet Analysis, Blockchain Failures & ML Unavailability', () => {
  const originalEtherscanKey = env.ETHERSCAN_API_KEY;
  const originalAlchemyKey = env.ALCHEMY_API_KEY;
  const originalMlEnabled = env.ML_SERVICE_ENABLED;

  afterEach(() => {
    env.ETHERSCAN_API_KEY = originalEtherscanKey;
    env.ALCHEMY_API_KEY = originalAlchemyKey;
    env.ML_SERVICE_ENABLED = originalMlEnabled;
    jest.resetAllMocks();
  });

  test('rejects invalid wallet addresses with 400', async () => {
    const res = await request(app).post('/api/wallet/analyze').send({
      wallet_address: 'not-an-address',
      chain: 'ethereum',
    });
    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
  });

  test('returns 503 when no blockchain API key is configured', async () => {
    env.ETHERSCAN_API_KEY = '';
    env.ALCHEMY_API_KEY = '';

    const res = await request(app).post('/api/wallet/analyze').send({
      wallet_address: SAMPLE_WALLET,
      chain: 'ethereum',
    });

    expect(res.statusCode).toBe(503);
    expect(res.body.message).toMatch(/No live blockchain data provider/i);
  });

  test('handles upstream blockchain API failures gracefully', async () => {
    env.ETHERSCAN_API_KEY = 'dummy-key';
    axios.get.mockRejectedValueOnce(new Error('ECONNRESET'));

    const res = await request(app).post('/api/wallet/analyze').send({
      wallet_address: SAMPLE_WALLET,
      chain: 'ethereum',
    });

    expect(res.statusCode).toBe(502);
    expect(res.body.success).toBe(false);
  });

  test('handles ML service unavailability honestly and persists analysis for authenticated user', async () => {
    env.ETHERSCAN_API_KEY = 'dummy-key';
    env.ML_SERVICE_ENABLED = true;

    axios.get.mockResolvedValueOnce(makeEtherscanTxList());
    axios.post.mockRejectedValueOnce(new Error('connect ECONNREFUSED 127.0.0.1:8000'));

    const reg = await request(app).post('/api/auth/register').send({
      fullName: 'Analyst User',
      email: 'analyst@example.com',
      password: 'Password123',
    });

    const res = await request(app)
      .post('/api/wallet/analyze')
      .set('Authorization', `Bearer ${reg.body.token}`)
      .send({
        wallet_address: SAMPLE_WALLET,
        chain: 'ethereum',
      });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.mlStatus).toBe('error');
    expect(res.body.modelVersion).toBe('rule-based-baseline-v1');
    expect(res.body.modelConfidence).toBeNull();
    expect(res.body.totalTransactions).toBe(2);
    expect(res.body.incomingTransactions).toBe(1);
    expect(res.body.outgoingTransactions).toBe(1);
    expect(res.body.networkGraph.nodes.length).toBeGreaterThanOrEqual(2);

    const savedCount = await WalletAnalysis.countDocuments();
    const txCount = await Transaction.countDocuments();
    expect(savedCount).toBe(1);
    expect(txCount).toBe(2);
  });
});
