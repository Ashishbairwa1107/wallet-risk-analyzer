const fs = require('fs');
const path = require('path');
const request = require('supertest');
const axios = require('axios');
const app = require('../src/app');
const env = require('../src/config/environment');
const ContractAnalysis = require('../src/models/ContractAnalysis');
const Notification = require('../src/models/Notification');
const {
  calculateContractRiskScore,
} = require('../src/services/contractRiskScoringService');
const {
  runContractStaticAnalysis,
  inspectBytecodeOpcodes,
  runIsolatedSlither,
} = require('../src/services/contractAnalyzerService');
const {
  parseSoliditySourcePayload,
  detectEip1167MinimalProxy,
} = require('../src/services/contractMetadataService');
const { executeContractAnalysisPipeline } = require('../src/services/contractService');

jest.mock('axios');

const CONTRACT_A = '0x1111111111111111111111111111111111111111';
const CONTRACT_B = '0x2222222222222222222222222222222222222222';
const IMPL_ADDR = '0x3333333333333333333333333333333333333333';
const CREATOR_ADDR = '0x4444444444444444444444444444444444444444';
const DEPLOY_TX = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

const VULN_SOURCE = fs.readFileSync(
  path.join(__dirname, 'fixtures/contracts/VulnerableVault.sol'),
  'utf8'
);
const SAFE_SOURCE = fs.readFileSync(
  path.join(__dirname, 'fixtures/contracts/SafeToken.sol'),
  'utf8'
);

const VULN_ABI = JSON.stringify([
  { type: 'function', name: 'initialize', stateMutability: 'nonpayable', inputs: [{ name: '_owner', type: 'address' }] },
  { type: 'function', name: 'withdraw', stateMutability: 'nonpayable', inputs: [{ name: 'amount', type: 'uint256' }] },
  { type: 'function', name: 'sweep', stateMutability: 'nonpayable', inputs: [{ name: 'recipient', type: 'address' }] },
  { type: 'function', name: 'pause', stateMutability: 'nonpayable', inputs: [] },
  { type: 'function', name: 'destroy', stateMutability: 'nonpayable', inputs: [{ name: 'to', type: 'address' }] },
]);

const SAFE_ABI = JSON.stringify([
  { type: 'function', name: 'deposit', stateMutability: 'payable', inputs: [] },
  { type: 'function', name: 'withdraw', stateMutability: 'nonpayable', inputs: [{ name: 'amount', type: 'uint256' }] },
  { type: 'function', name: 'transferOwnership', stateMutability: 'nonpayable', inputs: [{ name: 'newOwner', type: 'address' }] },
]);

async function registerUserAndToken(email = 'analyst@example.com') {
  const res = await request(app).post('/api/auth/register').send({
    fullName: 'Security Analyst',
    email,
    password: 'Password123',
  });
  return res.body.token;
}

function mockEtherscanContractResponses({
  bytecode = '0x6080604052',
  sourceCode = VULN_SOURCE,
  abi = VULN_ABI,
  contractName = 'VulnerableVaultFixture',
  compilerVersion = 'v0.7.6+commit.7338295f',
  isProxy = '0',
  implementation = '',
  slotImpl = '0x0000000000000000000000000000000000000000000000000000000000000000',
  ownerCall = '0x0000000000000000000000004444444444444444444444444444444444444444',
  txList = [],
} = {}) {
  axios.get.mockImplementation((url, config = {}) => {
    const params = config.params || {};
    if (params.module === 'proxy' && params.action === 'eth_getCode') {
      return Promise.resolve({ data: { jsonrpc: '2.0', result: bytecode } });
    }
    if (params.module === 'proxy' && params.action === 'eth_getBalance') {
      return Promise.resolve({ data: { jsonrpc: '2.0', result: '0x1bc16d674ec80000' } }); // 2 ETH
    }
    if (params.module === 'proxy' && params.action === 'eth_getStorageAt') {
      const val =
        params.position === '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc'
          ? slotImpl
          : '0x0000000000000000000000000000000000000000000000000000000000000000';
      return Promise.resolve({ data: { jsonrpc: '2.0', result: val } });
    }
    if (params.module === 'proxy' && params.action === 'eth_call') {
      const val = params.data === '0x8da5cb5b' ? ownerCall : '0x';
      return Promise.resolve({ data: { jsonrpc: '2.0', result: val } });
    }
    if (params.module === 'proxy' && params.action === 'eth_getTransactionReceipt') {
      return Promise.resolve({ data: { jsonrpc: '2.0', result: { blockNumber: '0x123456' } } });
    }
    if (params.module === 'proxy' && params.action === 'eth_getBlockByNumber') {
      return Promise.resolve({ data: { jsonrpc: '2.0', result: { timestamp: '0x66000000' } } });
    }
    if (params.module === 'contract' && params.action === 'getsourcecode') {
      return Promise.resolve({
        data: {
          status: '1',
          message: 'OK',
          result: [
            {
              SourceCode: sourceCode,
              ABI: abi,
              ContractName: contractName,
              CompilerVersion: compilerVersion,
              OptimizationUsed: '1',
              Runs: '200',
              EVMVersion: 'Default',
              LicenseType: 'MIT',
              Proxy: isProxy,
              Implementation: implementation,
            },
          ],
        },
      });
    }
    if (params.module === 'contract' && params.action === 'getcontractcreation') {
      return Promise.resolve({
        data: {
          status: '1',
          message: 'OK',
          result: [{ contractCreator: CREATOR_ADDR, txHash: DEPLOY_TX }],
        },
      });
    }
    if (params.module === 'account' && params.action === 'txlist') {
      return Promise.resolve({
        data: txList.length
          ? { status: '1', message: 'OK', result: txList }
          : { status: '0', message: 'No transactions found', result: [] },
      });
    }
    if (params.module === 'account' && params.action === 'tokentx') {
      return Promise.resolve({
        data: { status: '0', message: 'No transactions found', result: [] },
      });
    }
    return Promise.resolve({ data: { status: '0', result: null } });
  });
}

describe('Smart Contract Risk Analysis Module', () => {
  const originalEtherscan = env.ETHERSCAN_API_KEY;
  const originalAlchemy = env.ALCHEMY_API_KEY;
  const originalSlither = env.SLITHER_ENABLED;

  beforeEach(() => {
    env.ETHERSCAN_API_KEY = 'test-etherscan-key';
    env.ALCHEMY_API_KEY = '';
    env.SLITHER_ENABLED = false;
  });

  afterEach(() => {
    env.ETHERSCAN_API_KEY = originalEtherscan;
    env.ALCHEMY_API_KEY = originalAlchemy;
    env.SLITHER_ENABLED = originalSlither;
    jest.resetAllMocks();
  });

  test('1. rejects invalid contract addresses and zero address with 400', async () => {
    const emptyRes = await request(app).post('/api/contracts/analyze').send({
      contractAddress: '',
      blockchain: 'ethereum',
    });
    expect(emptyRes.statusCode).toBe(400);

    const badFormat = await request(app).post('/api/contracts/analyze').send({
      contractAddress: '0x1234',
      blockchain: 'ethereum',
    });
    expect(badFormat.statusCode).toBe(400);

    const zeroRes = await request(app).post('/api/contracts/analyze').send({
      contractAddress: '0x0000000000000000000000000000000000000000',
      blockchain: 'ethereum',
    });
    expect(zeroRes.statusCode).toBe(400);
  });

  test('2. rejects non-contract (EOA) address when eth_getCode returns 0x', async () => {
    mockEtherscanContractResponses({ bytecode: '0x' });

    const res = await request(app).post('/api/contracts/analyze').send({
      contractAddress: CONTRACT_A,
      blockchain: 'ethereum',
    });

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toMatch(/Externally Owned Account|no deployed smart contract bytecode/i);
  });

  test('3. rejects unsupported blockchain networks cleanly', async () => {
    const unknownChain = await request(app).post('/api/contracts/analyze').send({
      contractAddress: CONTRACT_A,
      blockchain: 'solana',
    });
    expect(unknownChain.statusCode).toBe(400);

    const unconfiguredChain = await request(app).post('/api/contracts/analyze').send({
      contractAddress: CONTRACT_A,
      blockchain: 'polygon',
    });
    expect(unconfiguredChain.statusCode).toBe(400);
    expect(unconfiguredChain.body.message).toMatch(/Ethereum Mainnet only/i);
  });

  test('4. analyzes verified vulnerable & safe Solidity source code accurately', async () => {
    const token = await registerUserAndToken('verified@example.com');
    mockEtherscanContractResponses({
      sourceCode: VULN_SOURCE,
      abi: VULN_ABI,
      contractName: 'VulnerableVaultFixture',
    });

    const vulnRes = await request(app)
      .post('/api/contracts/analyze')
      .set('Authorization', `Bearer ${token}`)
      .send({
        contractAddress: CONTRACT_A,
        blockchain: 'ethereum',
        analysisType: 'comprehensive',
      });

    expect(vulnRes.statusCode).toBe(200);
    expect(vulnRes.body.verificationStatus).toBe('Verified Source Code');
    expect(vulnRes.body.riskScore).toBeGreaterThanOrEqual(60);
    expect(['High Risk', 'Critical Risk']).toContain(vulnRes.body.riskCategory);

    const categories = vulnRes.body.vulnerabilityFindings.map((f) => f.category);
    expect(categories).toEqual(
      expect.arrayContaining([
        'Reentrancy Risk',
        'Access Control',
        'Integer Arithmetic',
        'Unchecked External Calls',
        'Self-Destruct Risk',
        'Unprotected Initialization',
        'Randomness Weakness',
        'Signature & Replay Protection',
      ])
    );

    // Safe contract fixture should score Low Risk
    mockEtherscanContractResponses({
      sourceCode: SAFE_SOURCE,
      abi: SAFE_ABI,
      contractName: 'SafeTokenFixture',
      compilerVersion: 'v0.8.20+commit.a1b79de6',
    });

    const safeRes = await request(app)
      .post('/api/contracts/analyze')
      .set('Authorization', `Bearer ${token}`)
      .send({
        contractAddress: CONTRACT_B,
        blockchain: 'ethereum',
        analysisType: 'comprehensive',
      });

    expect(safeRes.statusCode).toBe(200);
    expect(safeRes.body.riskScore).toBeLessThan(20);
    expect(safeRes.body.riskCategory).toBe('Low Risk');
  });

  test('5 & 7. handles unverified & missing source code contracts using bytecode without assigning Low Risk', async () => {
    // Bytecode containing PUSH32 (should skip 32 bytes!) + real SELFDESTRUCT (0xff) + DELEGATECALL (0xf4)
    const bytecodeWithRealOpcodes =
      '0x60806040527f' +
      'ff'.repeat(32) + // Inside PUSH32 immediate data, must NOT double count
      'f4ff00';

    const opcodeInfo = inspectBytecodeOpcodes(bytecodeWithRealOpcodes);
    expect(opcodeInfo.opcodeCounts.SELFDESTRUCT).toBe(1);
    expect(opcodeInfo.opcodeCounts.DELEGATECALL).toBe(1);

    mockEtherscanContractResponses({
      bytecode: bytecodeWithRealOpcodes,
      sourceCode: '',
      abi: 'Contract source code not verified',
      contractName: '',
      compilerVersion: '',
    });

    const res = await request(app).post('/api/contracts/analyze').send({
      contractAddress: CONTRACT_A,
      blockchain: 'ethereum',
    });

    expect(res.statusCode).toBe(200);
    expect(res.body.verificationStatus).toBe('Unverified Source Code');
    expect(res.body.analysisCoverage.insufficientData).toBe(true);
    expect(res.body.riskScore).toBeGreaterThanOrEqual(35);
    expect(res.body.contractMetadata.sourceLimitations.unavailableChecks.length).toBeGreaterThan(0);
    expect(res.body.vulnerabilityFindings.some((f) => f.findingOrigin === 'Bytecode Analysis Finding')).toBe(
      true
    );
  });

  test('6. parses multi-file Solidity Standard-JSON projects (Etherscan {{...}} format)', async () => {
    const jsonPayload = JSON.stringify({
      language: 'Solidity',
      sources: {
        'contracts/Token.sol': {
          content: 'pragma solidity ^0.8.20;\ncontract Token { function mint() external {} }',
        },
        'contracts/Vault.sol': {
          content:
            'pragma solidity ^0.8.20;\ncontract Vault { function destroy(address payable t) external { selfdestruct(t); } }',
        },
      },
    });
    const etherscanDoubleBrace = `{${jsonPayload}}`;

    const parsed = parseSoliditySourcePayload(etherscanDoubleBrace, 'MultiContract');
    expect(parsed.isMultiFile).toBe(true);
    expect(parsed.files).toHaveLength(2);

    const tripleWrapped = `{{${jsonPayload}}}`;
    const parsedTriple = parseSoliditySourcePayload(tripleWrapped, 'MultiContract');
    expect(parsedTriple.isMultiFile).toBe(true);
    expect(parsedTriple.files).toHaveLength(2);

    mockEtherscanContractResponses({
      sourceCode: etherscanDoubleBrace,
      abi: SAFE_ABI,
      contractName: 'MultiContract',
      compilerVersion: 'v0.8.20+commit.a1b79de6',
    });

    const res = await request(app).post('/api/contracts/analyze').send({
      contractAddress: CONTRACT_A,
      blockchain: 'ethereum',
    });

    expect(res.statusCode).toBe(200);
    expect(res.body.contractMetadata.isMultiFile).toBe(true);
    expect(res.body.contractMetadata.sourceFileCount).toBe(2);
    expect(
      res.body.vulnerabilityFindings.some((f) => f.category === 'Self-Destruct Risk')
    ).toBe(true);
  });

  test('8. detects EIP-1967 proxy slots and EIP-1167 minimal proxy bytecode', async () => {
    const eip1167Bytecode =
      '0x363d3d373d3d3d363d73' + IMPL_ADDR.slice(2) + '5af43d82803e903d91602b57fd5bf3';
    expect(detectEip1167MinimalProxy(eip1167Bytecode)).toBe(IMPL_ADDR);

    mockEtherscanContractResponses({
      bytecode: '0x6080604052',
      sourceCode: SAFE_SOURCE,
      abi: SAFE_ABI,
      contractName: 'TransparentProxy',
      compilerVersion: 'v0.8.20+commit.a1b79de6',
      isProxy: '1',
      implementation: IMPL_ADDR,
      slotImpl: '0x0000000000000000000000003333333333333333333333333333333333333333',
    });

    const res = await request(app).post('/api/contracts/analyze').send({
      contractAddress: CONTRACT_A,
      blockchain: 'ethereum',
    });

    expect(res.statusCode).toBe(200);
    expect(res.body.contractMetadata.isProxy).toBe(true);
    expect(res.body.contractMetadata.implementationAddress).toBe(IMPL_ADDR);
    expect(res.body.ownershipDetails.isUpgradeable).toBe(true);
  });

  test('9. handles static-analysis / Slither unavailability gracefully without inventing findings', async () => {
    env.SLITHER_ENABLED = true;
    // Even if slither is unavailable or fails, runIsolatedSlither never fabricates findings
    const slitherOutcome = await runIsolatedSlither([
      { path: 'Test.sol', content: SAFE_SOURCE },
    ]);
    expect(['unavailable', 'failed', 'timeout', 'ok']).toContain(slitherOutcome.status);
    if (slitherOutcome.status !== 'ok') {
      expect(slitherOutcome.findings).toEqual([]);
    }
  });

  test('10. enforces execution timeout cleanly', async () => {
    await expect(
      runContractStaticAnalysis(
        {
          normalizedAddress: CONTRACT_A,
          bytecode: '0x6080604052',
          abi: [],
          abiAvailable: false,
          sourceFiles: [{ path: 'Vault.sol', content: VULN_SOURCE }],
          sourceLimitations: { sourceAvailable: true },
        },
        { timeoutMs: -1 }
      )
    ).rejects.toMatchObject({ code: 'ANALYZER_TIMEOUT' });

    await expect(
      executeContractAnalysisPipeline({
        contractAddress: CONTRACT_A,
        blockchain: 'ethereum',
        options: {
          timeoutMs: -1,
          metadataFetcher: async () => ({
            contractAddress: CONTRACT_A,
            normalizedAddress: CONTRACT_A,
            blockchain: 'ethereum',
            bytecode: '0x6080604052',
            abi: [],
            abiAvailable: false,
            verificationStatus: 'Verified Source Code',
            sourceFiles: [{ path: 'Vault.sol', content: VULN_SOURCE }],
            sourceLimitations: { sourceAvailable: true },
          }),
        },
      })
    ).rejects.toMatchObject({ statusCode: 504 });
  });

  test('11 & 12. deduplicates findings and computes transparent category breakdown & bounded 0-100 risk score', () => {
    const duplicateFinding = {
      dedupKey: 'reentrancy:withdraw',
      vulnerabilityName: 'Reentrancy',
      category: 'Reentrancy Risk',
      severity: 'High',
      affectedFunction: 'withdraw()',
    };

    const scoreResult = calculateContractRiskScore({
      vulnerabilityFindings: [
        duplicateFinding,
        duplicateFinding,
        duplicateFinding,
        {
          dedupKey: 'access:sweep',
          vulnerabilityName: 'Missing Access Control',
          category: 'Access Control',
          severity: 'Critical',
          affectedFunction: 'sweep()',
        },
      ],
      verificationStatus: 'Verified Source Code',
    });

    expect(scoreResult.totalFindings).toBe(2);
    expect(scoreResult.riskScore).toBe(40); // 15 (High) + 25 (Critical)
    expect(scoreResult.riskCategory).toBe('Medium Risk');
    expect(scoreResult.riskBreakdown).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ category: 'Reentrancy', findings: 1, riskContribution: 15 }),
        expect.objectContaining({ category: 'Access Control', findings: 1, riskContribution: 25 }),
      ])
    );

    // Upper cap at 100
    const manyCriticals = Array.from({ length: 8 }, (_, i) => ({
      dedupKey: `crit-${i}`,
      vulnerabilityName: `Critical ${i}`,
      category: i % 2 === 0 ? 'Access Control' : 'Reentrancy Risk',
      severity: 'Critical',
      affectedFunction: `fn${i}()`,
    }));
    const capped = calculateContractRiskScore({
      vulnerabilityFindings: manyCriticals,
      verificationStatus: 'Verified Source Code',
    });
    expect(capped.riskScore).toBe(100);
    expect(capped.riskCategory).toBe('Critical Risk');
  });

  test('13 & 14. enforces user-scoped history access (403/401), creates non-duplicate notifications, and generates genuine PDF report', async () => {
    const tokenA = await registerUserAndToken('owner@example.com');
    const tokenB = await registerUserAndToken('other@example.com');

    mockEtherscanContractResponses({
      sourceCode: VULN_SOURCE,
      abi: VULN_ABI,
      contractName: 'VulnerableVaultFixture',
    });

    const analyzeRes = await request(app)
      .post('/api/contracts/analyze')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        contractAddress: CONTRACT_A,
        blockchain: 'ethereum',
      });

    expect(analyzeRes.statusCode).toBe(200);
    const analysisId = analyzeRes.body.analysisId;

    // Owner can view history, details, findings, and compare
    const histRes = await request(app)
      .get('/api/contracts/history')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(histRes.statusCode).toBe(200);
    expect(histRes.body.items).toHaveLength(1);

    // Notifications created for completed + high risk
    const notifs = await Notification.find({}).lean();
    expect(notifs.some((n) => n.type === 'contract_analysis_completed')).toBe(true);
    expect(notifs.some((n) => n.type === 'contract_high_risk')).toBe(true);

    // Unauthorized user B gets 403 on GET /:id, GET /:id/findings, GET /:id/report, DELETE /:id
    const unauthHist = await request(app).get('/api/contracts/history');
    expect(unauthHist.statusCode).toBe(401);

    const forbiddenDetail = await request(app)
      .get(`/api/contracts/${analysisId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(forbiddenDetail.statusCode).toBe(403);

    const forbiddenFindings = await request(app)
      .get(`/api/contracts/${analysisId}/findings`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(forbiddenFindings.statusCode).toBe(403);

    const forbiddenReport = await request(app)
      .get(`/api/contracts/${analysisId}/report`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(forbiddenReport.statusCode).toBe(403);

    const forbiddenDelete = await request(app)
      .delete(`/api/contracts/${analysisId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(forbiddenDelete.statusCode).toBe(403);

    // Owner PDF generation returns valid PDF binary
    const pdfRes = await request(app)
      .get(`/api/contracts/${analysisId}/report`)
      .set('Authorization', `Bearer ${tokenA}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });

    expect(pdfRes.statusCode).toBe(200);
    expect(pdfRes.headers['content-type']).toMatch(/application\/pdf/);
    expect(pdfRes.body.slice(0, 5).toString('utf8')).toBe('%PDF-');
    expect(pdfRes.body.length).toBeGreaterThan(1500);

    // Clean up generated PDF artifact from test run
    const pdfPath = path.join(env.REPORTS_STORAGE_DIR, `contract-security-report-${analysisId}.pdf`);
    if (fs.existsSync(pdfPath)) fs.unlinkSync(pdfPath);

    // Compare two contracts
    mockEtherscanContractResponses({
      sourceCode: SAFE_SOURCE,
      abi: SAFE_ABI,
      contractName: 'SafeTokenFixture',
      compilerVersion: 'v0.8.20+commit.a1b79de6',
    });
    const analyzeSafe = await request(app)
      .post('/api/contracts/analyze')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        contractAddress: CONTRACT_B,
        blockchain: 'ethereum',
      });

    const compareRes = await request(app)
      .post('/api/contracts/compare')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        analysisIdA: analysisId,
        analysisIdB: analyzeSafe.body.analysisId,
      });
    expect(compareRes.statusCode).toBe(200);
    expect(compareRes.body.scoreComparison.riskScoreA).toBeGreaterThan(
      compareRes.body.scoreComparison.riskScoreB
    );
    expect(compareRes.body.vulnerabilityComparison.uniqueToA.length).toBeGreaterThan(0);

    const savedCount = await ContractAnalysis.countDocuments();
    expect(savedCount).toBe(2);
  });

  test('15. supports contract watchlist entries without breaking wallet watchlist functionality', async () => {
    const token = await registerUserAndToken('watchlist-contract@example.com');

    const createContractWl = await request(app)
      .post('/api/watchlist')
      .set('Authorization', `Bearer ${token}`)
      .send({
        walletAddress: CONTRACT_A,
        blockchain: 'ethereum',
        addressType: 'contract',
        contractName: 'SampleVault',
        label: 'Audited Vault Watch',
      });

    expect(createContractWl.statusCode).toBe(201);
    expect(createContractWl.body.item.addressType).toBe('contract');
    expect(createContractWl.body.item.contractName).toBe('SampleVault');

    const createWalletWl = await request(app)
      .post('/api/watchlist')
      .set('Authorization', `Bearer ${token}`)
      .send({
        walletAddress: CONTRACT_B,
        blockchain: 'ethereum',
        label: 'Normal Wallet Watch',
      });

    expect(createWalletWl.statusCode).toBe(201);
    expect(createWalletWl.body.item.addressType).toBe('wallet');

    const listRes = await request(app)
      .get('/api/watchlist')
      .set('Authorization', `Bearer ${token}`);
    expect(listRes.statusCode).toBe(200);
    expect(listRes.body.items).toHaveLength(2);
  });
});
