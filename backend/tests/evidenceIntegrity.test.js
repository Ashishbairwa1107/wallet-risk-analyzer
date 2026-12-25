const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const request = require('supertest');
const app = require('../src/app');
const env = require('../src/config/environment');
const EvidenceIntegrityRecord = require('../src/models/EvidenceIntegrityRecord');
const EvidenceVerificationHistory = require('../src/models/EvidenceVerificationHistory');
const EvidenceAuditLog = require('../src/models/EvidenceAuditLog');
const WalletAnalysis = require('../src/models/WalletAnalysis');
const Transaction = require('../src/models/Transaction');
const InvestigationCase = require('../src/models/InvestigationCase');
const {
  computeFileSha256,
  hashesEqualConstantTime,
  sanitizeOriginalFilename,
} = require('../src/utils/evidenceCrypto');

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex').toLowerCase();
}

function makeMinimalPdf(text = 'Investigation Report 102') {
  return Buffer.from(
    `%PDF-1.4\n1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n3 0 obj<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>endobj\n4 0 obj<< /Length ${text.length} >>stream\n${text}\nendstream\nendobj\ntrailer<< /Root 1 0 R >>\n%%EOF\n`,
    'utf8'
  );
}

function binaryParser(res, cb) {
  const chunks = [];
  res.on('data', (chunk) => chunks.push(chunk));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
}

describe('Evidence Integrity Verification Module (SHA-256)', () => {
  const createdTempFiles = [];

  afterEach(async () => {
    while (createdTempFiles.length > 0) {
      const f = createdTempFiles.pop();
      try {
        if (f && fs.existsSync(f)) fs.unlinkSync(f);
      } catch {
        // ignore
      }
    }
    // Clean up stored files under EVIDENCE_STORAGE_DIR/files and .tmp
    for (const sub of ['files', '.tmp']) {
      const dir = path.join(env.EVIDENCE_STORAGE_DIR, sub);
      if (fs.existsSync(dir)) {
        for (const entry of fs.readdirSync(dir)) {
          try {
            fs.unlinkSync(path.join(dir, entry));
          } catch {
            // ignore
          }
        }
      }
    }
  });

  async function registerUser(email = 'alice@example.com', fullName = 'Alice Investigator') {
    const res = await request(app).post('/api/auth/register').send({
      fullName,
      email,
      password: 'Password123!',
    });
    return { token: res.body.token, userId: res.body.user.id || res.body.user._id };
  }

  test('1. Generates actual SHA-256 digest for an uploaded PDF file & ignores client-supplied hash', async () => {
    const { token } = await registerUser('pdf-owner@example.com');
    const pdfBuf = makeMinimalPdf('Wallet Risk Analyzer — Evidence PDF Fixture');
    const expectedHash = sha256(pdfBuf);

    const res = await request(app)
      .post('/api/evidence-integrity/register')
      .set('Authorization', `Bearer ${token}`)
      .field('title', 'Investigation Report 102')
      .field('description', 'Final exported PDF')
      .field('category', 'Investigation Report')
      .field('originalHash', '0'.repeat(64)) // spoofed client hash must be ignored!
      .attach('file', pdfBuf, {
        filename: 'investigation-report-102.pdf',
        contentType: 'application/octet-stream', // spoofed MIME must be ignored!
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.evidence.originalHash).toBe(expectedHash);
    expect(res.body.evidence.originalHash).not.toBe('0'.repeat(64));
    expect(res.body.evidence.hashAlgorithm).toBe('SHA-256');
    expect(res.body.evidence.mimeType).toBe('application/pdf');
    expect(res.body.evidence.fileSize).toBe(pdfBuf.length);
    expect(res.body.evidence.latestVerificationStatus).toBe('pending');
    // Internal paths must NEVER be exposed to the frontend
    expect(res.body.evidence.storedFilePath).toBeUndefined();
    expect(res.body.evidence.storageKey).toBeUndefined();
    expect(res.body.evidence.storageScope).toBeUndefined();
  });

  test('2. Generates actual SHA-256 digest for a text file and associates with an investigation case', async () => {
    const { token } = await registerUser('txt-owner@example.com');
    const caseRes = await request(app)
      .post('/api/investigations')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Suspicious Flow Case',
        description: 'Investigating outbound rapid burst transactions',
        investigationObjective: 'Verify digital evidence files attached to case',
        blockchainNetworks: ['ethereum'],
        priority: 'High',
      });
    const caseId = caseRes.body.case.caseId;

    const txtBuf = Buffer.from('Case notes: wallet 0xabc transferred 4.2 ETH to 0xdef.\n', 'utf8');
    const expectedHash = sha256(txtBuf);

    const res = await request(app)
      .post('/api/evidence-integrity/register')
      .set('Authorization', `Bearer ${token}`)
      .field('title', 'Analyst Notes TXT')
      .field('category', 'Supporting Document')
      .field('caseId', caseId)
      .attach('file', txtBuf, { filename: 'analyst-notes.txt', contentType: 'text/plain' });

    expect(res.status).toBe(201);
    expect(res.body.evidence.originalHash).toBe(expectedHash);
    expect(res.body.evidence.caseId).toBe(caseId);
    expect(res.body.evidence.mimeType).toBe('text/plain');
  });

  test('3. Verifies an unchanged file and returns INTEGRITY VERIFIED', async () => {
    const { token } = await registerUser('verify-ok@example.com');
    const pdfBuf = makeMinimalPdf('Unchanged PDF Evidence Bytes');
    const expectedHash = sha256(pdfBuf);

    const reg = await request(app)
      .post('/api/evidence-integrity/register')
      .set('Authorization', `Bearer ${token}`)
      .field('title', 'Original PDF')
      .field('category', 'Investigation Report')
      .attach('file', pdfBuf, { filename: 'original.pdf', contentType: 'application/pdf' });

    const evidenceId = reg.body.evidence.evidenceId;

    const verify = await request(app)
      .post(`/api/evidence-integrity/${evidenceId}/verify`)
      .set('Authorization', `Bearer ${token}`)
      .field('notes', 'Routine integrity audit')
      .attach('file', pdfBuf, { filename: 'original.pdf', contentType: 'application/pdf' });

    expect(verify.status).toBe(200);
    const vr = verify.body.verificationResult;
    expect(vr.status).toBe('verified');
    expect(vr.badge).toBe('INTEGRITY VERIFIED');
    expect(vr.matched).toBe(true);
    expect(vr.originalHash).toBe(expectedHash);
    expect(vr.calculatedHash).toBe(expectedHash);
    expect(vr.evidence.latestVerificationStatus).toBe('verified');
    expect(vr.evidence.verificationCount).toBe(1);
    expect(vr.disclaimer).toMatch(/does not independently prove/i);
  });

  test('4. Modifying a single byte triggers INTEGRITY MISMATCH while preserving originalHash', async () => {
    const { token } = await registerUser('one-byte@example.com');
    const originalBuf = Buffer.from('Critical blockchain evidence payload: 100.00 ETH\n', 'utf8');
    const tamperedBuf = Buffer.from(originalBuf);
    const idx = tamperedBuf.indexOf(Buffer.from('100.00'));
    tamperedBuf[idx + 2] = '1'.charCodeAt(0); // Change a single byte: 100 -> 101

    const reg = await request(app)
      .post('/api/evidence-integrity/register')
      .set('Authorization', `Bearer ${token}`)
      .field('title', 'One-Byte Tamper Test')
      .field('category', 'Blockchain Evidence')
      .attach('file', originalBuf, { filename: 'payload.txt', contentType: 'text/plain' });

    const originalHash = reg.body.evidence.originalHash;
    const evidenceId = reg.body.evidence.evidenceId;

    const verify = await request(app)
      .post(`/api/evidence-integrity/${evidenceId}/verify`)
      .set('Authorization', `Bearer ${token}`)
      .attach('file', tamperedBuf, { filename: 'payload.txt', contentType: 'text/plain' });

    expect(verify.status).toBe(200);
    const vr = verify.body.verificationResult;
    expect(vr.status).toBe('mismatch');
    expect(vr.badge).toBe('INTEGRITY MISMATCH');
    expect(vr.matched).toBe(false);
    expect(vr.originalHash).toBe(originalHash);
    expect(vr.calculatedHash).toBe(sha256(tamperedBuf));
    expect(vr.calculatedHash).not.toBe(originalHash);
    // Original hash MUST NEVER change
    expect(vr.evidence.originalHash).toBe(originalHash);
  });

  test('5. Verifying a renamed file with identical contents returns INTEGRITY VERIFIED', async () => {
    const { token } = await registerUser('renamed@example.com');
    const content = makeMinimalPdf('Identical content regardless of filename');

    const reg = await request(app)
      .post('/api/evidence-integrity/register')
      .set('Authorization', `Bearer ${token}`)
      .field('title', 'Filename Independence Test')
      .field('category', 'Investigation Report')
      .attach('file', content, { filename: 'original-report.pdf', contentType: 'application/pdf' });

    const evidenceId = reg.body.evidence.evidenceId;

    const verify = await request(app)
      .post(`/api/evidence-integrity/${evidenceId}/verify`)
      .set('Authorization', `Bearer ${token}`)
      .attach('file', content, { filename: 'completely-different-name-copy.pdf', contentType: 'application/pdf' });

    expect(verify.status).toBe(200);
    expect(verify.body.verificationResult.status).toBe('verified');
    expect(verify.body.verificationResult.matched).toBe(true);
    expect(verify.body.verificationResult.comparedFileName).toBe('completely-different-name-copy.pdf');

    // Hash lookup mode should also locate renamed file by content hash
    const lookup = await request(app)
      .post('/api/evidence-integrity/verify-lookup')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', content, { filename: 'another-copy.pdf', contentType: 'application/pdf' });

    expect(lookup.status).toBe(200);
    expect(lookup.body.verificationResult.status).toBe('verified');
    expect(lookup.body.verificationResult.evidence.evidenceId).toBe(evidenceId);
  });

  test('6. Verifying a file with completely different contents returns INTEGRITY MISMATCH', async () => {
    const { token } = await registerUser('different@example.com');
    const original = Buffer.from('Original wallet export A\n', 'utf8');
    const different = Buffer.from('Completely unrelated file B\n', 'utf8');

    const reg = await request(app)
      .post('/api/evidence-integrity/register')
      .set('Authorization', `Bearer ${token}`)
      .field('title', 'Different Content Test')
      .field('category', 'Dataset / Export')
      .attach('file', original, { filename: 'export-a.csv', contentType: 'text/csv' });

    const verify = await request(app)
      .post(`/api/evidence-integrity/${reg.body.evidence.evidenceId}/verify`)
      .set('Authorization', `Bearer ${token}`)
      .attach('file', different, { filename: 'export-a.csv', contentType: 'text/csv' });

    expect(verify.status).toBe(200);
    expect(verify.body.verificationResult.status).toBe('mismatch');
    expect(verify.body.verificationResult.badge).toBe('INTEGRITY MISMATCH');
  });

  test('7. Verifying an unregistered file returns EVIDENCE NOT FOUND and does NOT auto-register', async () => {
    const { token } = await registerUser('unregistered@example.com');
    const unknownBuf = Buffer.from('Never registered evidence content\n', 'utf8');

    const lookup = await request(app)
      .post('/api/evidence-integrity/verify-lookup')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', unknownBuf, { filename: 'mystery.txt', contentType: 'text/plain' });

    expect(lookup.status).toBe(200);
    expect(lookup.body.verificationResult.status).toBe('not_found');
    expect(lookup.body.verificationResult.badge).toBe('EVIDENCE NOT FOUND');
    expect(lookup.body.verificationResult.evidence).toBeNull();
    expect(lookup.body.verificationResult.calculatedHash).toBe(sha256(unknownBuf));

    // Confirm zero records were auto-created
    const count = await EvidenceIntegrityRecord.countDocuments({});
    expect(count).toBe(0);

    // Also verify missing explicit ID returns not_found and logs history
    const explicit = await request(app)
      .post('/api/evidence-integrity/EVID-20990101-DEAD/verify')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', unknownBuf, { filename: 'mystery.txt', contentType: 'text/plain' });

    expect(explicit.status).toBe(200);
    expect(explicit.body.verificationResult.status).toBe('not_found');
    expect(await EvidenceIntegrityRecord.countDocuments({})).toBe(0);
    expect(await EvidenceVerificationHistory.countDocuments({ verificationStatus: 'not_found' })).toBe(2);
  });

  test('8. Large file streaming calculates exact SHA-256 without loading entire file into memory', async () => {
    const { token } = await registerUser('large-file@example.com');
    // 5 MB deterministic buffer (> TCP chunk size, crosses multiple stream chunks & multipart boundaries)
    const size = 5 * 1024 * 1024;
    const header = Buffer.from('%PDF-1.4\n');
    const payload = Buffer.alloc(size - header.length, 0x41);
    payload.write('STREAM_CHECK_END', payload.length - 16);
    const largePdf = Buffer.concat([header, payload]);
    const expectedHash = sha256(largePdf);

    // Verify helper stream function directly on disk
    const tempPath = path.join(env.EVIDENCE_STORAGE_DIR, 'fixture-large.pdf');
    fs.mkdirSync(path.dirname(tempPath), { recursive: true });
    fs.writeFileSync(tempPath, largePdf);
    createdTempFiles.push(tempPath);
    expect(await computeFileSha256(tempPath)).toBe(expectedHash);

    const reg = await request(app)
      .post('/api/evidence-integrity/register')
      .set('Authorization', `Bearer ${token}`)
      .field('title', 'Large 5MB Stream Test PDF')
      .field('category', 'Investigation Report')
      .attach('file', largePdf, { filename: 'large-report.pdf', contentType: 'application/pdf' });

    expect(reg.status).toBe(201);
    expect(reg.body.evidence.originalHash).toBe(expectedHash);
    expect(reg.body.evidence.fileSize).toBe(size);

    const verify = await request(app)
      .post(`/api/evidence-integrity/${reg.body.evidence.evidenceId}/verify`)
      .set('Authorization', `Bearer ${token}`)
      .attach('file', largePdf, { filename: 'large-report.pdf', contentType: 'application/pdf' });

    expect(verify.status).toBe(200);
    expect(verify.body.verificationResult.status).toBe('verified');
    expect(verify.body.verificationResult.calculatedHash).toBe(expectedHash);
  });

  test('9. Rejects invalid, spoofed, dangerous, double-extension, empty, and invalid-JSON uploads', async () => {
    const { token } = await registerUser('security@example.com');

    // Disallowed executable extension
    const exeRes = await request(app)
      .post('/api/evidence-integrity/register')
      .set('Authorization', `Bearer ${token}`)
      .field('title', 'Bad EXE')
      .attach('file', Buffer.from('MZfakeexe'), { filename: 'malware.exe', contentType: 'application/pdf' });
    expect(exeRes.status).toBe(400);

    // Dangerous double extension
    const dblRes = await request(app)
      .post('/api/evidence-integrity/register')
      .set('Authorization', `Bearer ${token}`)
      .field('title', 'Double Ext')
      .attach('file', makeMinimalPdf('hi'), { filename: 'report.exe.pdf', contentType: 'application/pdf' });
    expect(dblRes.status).toBe(400);

    // Spoofed PDF containing Windows MZ executable header bytes
    const spoofRes = await request(app)
      .post('/api/evidence-integrity/register')
      .set('Authorization', `Bearer ${token}`)
      .field('title', 'Spoofed PDF')
      .attach('file', Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]), {
        filename: 'innocent.pdf',
        contentType: 'application/pdf',
      });
    expect(spoofRes.status).toBe(400);

    // Invalid JSON content in .json file
    const badJsonRes = await request(app)
      .post('/api/evidence-integrity/register')
      .set('Authorization', `Bearer ${token}`)
      .field('title', 'Malformed JSON')
      .attach('file', Buffer.from('{not valid json'), { filename: 'data.json', contentType: 'application/json' });
    expect(badJsonRes.status).toBe(400);

    // Empty 0-byte file
    const emptyRes = await request(app)
      .post('/api/evidence-integrity/register')
      .set('Authorization', `Bearer ${token}`)
      .field('title', 'Empty File')
      .attach('file', Buffer.alloc(0), { filename: 'empty.txt', contentType: 'text/plain' });
    expect(emptyRes.status).toBe(400);

    // Path traversal filename sanitization
    expect(sanitizeOriginalFilename('../../etc/passwd')).toBe('passwd');
    expect(sanitizeOriginalFilename('..\\..\\Windows\\system32\\evil.pdf')).toBe('evil.pdf');

    // No invalid records stored
    expect(await EvidenceIntegrityRecord.countDocuments({})).toBe(0);
  });

  test('10. Rejects unauthenticated registration and verification attempts with 401', async () => {
    const buf = makeMinimalPdf('unauth');

    const reg = await request(app)
      .post('/api/evidence-integrity/register')
      .attach('file', buf, { filename: 'test.pdf', contentType: 'application/pdf' });
    expect(reg.status).toBe(401);

    const list = await request(app).get('/api/evidence-integrity');
    expect(list.status).toBe(401);

    const verify = await request(app)
      .post('/api/evidence-integrity/EVID-20261225-0001/verify')
      .attach('file', buf, { filename: 'test.pdf', contentType: 'application/pdf' });
    expect(verify.status).toBe(401);

    const stats = await request(app).get('/api/evidence-integrity/stats');
    expect(stats.status).toBe(401);
  });

  test('11. Enforces cross-user authorization (User B cannot access User A evidence)', async () => {
    const alice = await registerUser('alice-iso@example.com', 'Alice');
    const bob = await registerUser('bob-iso@example.com', 'Bob');
    const pdfBuf = makeMinimalPdf('Alice confidential dossier');

    const reg = await request(app)
      .post('/api/evidence-integrity/register')
      .set('Authorization', `Bearer ${alice.token}`)
      .field('title', 'Alice Private Evidence')
      .field('category', 'Investigation Report')
      .attach('file', pdfBuf, { filename: 'alice-secret.pdf', contentType: 'application/pdf' });

    const evidenceId = reg.body.evidence.evidenceId;

    const getRes = await request(app)
      .get(`/api/evidence-integrity/${evidenceId}`)
      .set('Authorization', `Bearer ${bob.token}`);
    expect(getRes.status).toBe(403);

    const verifyRes = await request(app)
      .post(`/api/evidence-integrity/${evidenceId}/verify`)
      .set('Authorization', `Bearer ${bob.token}`)
      .attach('file', pdfBuf, { filename: 'alice-secret.pdf', contentType: 'application/pdf' });
    expect(verifyRes.status).toBe(403);

    const dlRes = await request(app)
      .get(`/api/evidence-integrity/${evidenceId}/download`)
      .set('Authorization', `Bearer ${bob.token}`);
    expect(dlRes.status).toBe(403);

    const histRes = await request(app)
      .get(`/api/evidence-integrity/${evidenceId}/history`)
      .set('Authorization', `Bearer ${bob.token}`);
    expect(histRes.status).toBe(403);

    const auditRes = await request(app)
      .get(`/api/evidence-integrity/${evidenceId}/audit`)
      .set('Authorization', `Bearer ${bob.token}`);
    expect(auditRes.status).toBe(403);

    const archiveRes = await request(app)
      .patch(`/api/evidence-integrity/${evidenceId}/archive`)
      .set('Authorization', `Bearer ${bob.token}`);
    expect(archiveRes.status).toBe(403);

    // Bob's hash lookup must NOT leak Alice's evidence
    const bobLookup = await request(app)
      .post('/api/evidence-integrity/verify-lookup')
      .set('Authorization', `Bearer ${bob.token}`)
      .attach('file', pdfBuf, { filename: 'guess.pdf', contentType: 'application/pdf' });
    expect(bobLookup.status).toBe(200);
    expect(bobLookup.body.verificationResult.status).toBe('not_found');
  });

  test('12. Report Center export automatically registers SHA-256 hash of final PDF & versions on regenerate', async () => {
    const { token, userId } = await registerUser('rpt-integ@example.com', 'Report Tester');

    const wa = await WalletAnalysis.create({
      userId,
      walletAddress: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      blockchain: 'ethereum',
      riskScore: 68,
      riskLevel: 'HIGH',
      riskCategory: 'High',
      confidence: null,
      analysisSource: 'live',
      totalTransactions: 1,
      incomingTransactions: 1,
      outgoingTransactions: 0,
      incomingValue: 1.5,
      outgoingValue: 0,
      averageTransactionValue: 1.5,
      uniqueCounterparties: 1,
      suspiciousIndicators: [],
      modelVersion: 'rule-based-baseline-v1',
      mlStatus: 'disabled',
    });

    await Transaction.create({
      analysisId: wa._id,
      transactionHash: '0x1111111111111111111111111111111111111111111111111111111111111111',
      fromAddress: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      toAddress: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      value: 1.5,
      timestamp: new Date('2026-01-01T10:00:00.000Z'),
      blockNumber: 19000001,
      direction: 'incoming',
      status: 'confirmed',
    });

    // Generate Report v1
    const genRes = await request(app)
      .post('/api/reports/generate')
      .set('Authorization', `Bearer ${token}`)
      .send({
        reportType: 'wallet_analysis',
        sourceId: wa._id.toString(),
        blockchain: 'ethereum',
        registerIntegrity: true,
      });

    expect(genRes.status).toBe(201);
    expect(genRes.body.report.evidenceId).toBeTruthy();
    expect(genRes.body.report.sha256Hash).toMatch(/^[a-f0-9]{64}$/);
    const v1ReportId = genRes.body.report.id;
    const v1EvidenceId = genRes.body.report.evidenceId;
    const v1Hash = genRes.body.report.sha256Hash;

    // Track PDF for cleanup
    createdTempFiles.push(path.join(env.REPORTS_STORAGE_DIR, 'center', genRes.body.report.fileName));

    // Download the exported PDF bytes and verify they match the registered SHA-256 hash
    const dl = await request(app)
      .get(`/api/reports/${v1ReportId}/download`)
      .set('Authorization', `Bearer ${token}`)
      .buffer(true)
      .parse(binaryParser);

    expect(dl.status).toBe(200);
    expect(sha256(dl.body)).toBe(v1Hash);
    expect(dl.headers['x-report-sha256']).toBe(v1Hash);

    // Downloading does NOT overwrite or change the original hash
    const evAfterDownload = await request(app)
      .get(`/api/evidence-integrity/${v1EvidenceId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(evAfterDownload.status).toBe(200);
    expect(evAfterDownload.body.evidence.originalHash).toBe(v1Hash);

    // Regenerate Report v2 -> registers a NEW evidence version with its own hash & links previousEvidenceId
    const regen = await request(app)
      .post(`/api/reports/${v1ReportId}/regenerate`)
      .set('Authorization', `Bearer ${token}`);

    expect(regen.status).toBe(201);
    expect(regen.body.report.version).toBe(2);
    expect(regen.body.report.evidenceId).toBeTruthy();
    expect(regen.body.report.evidenceId).not.toBe(v1EvidenceId);
    createdTempFiles.push(path.join(env.REPORTS_STORAGE_DIR, 'center', regen.body.report.fileName));

    const v2Ev = await request(app)
      .get(`/api/evidence-integrity/${regen.body.report.evidenceId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(v2Ev.status).toBe(200);
    expect(v2Ev.body.evidence.previousEvidenceId).toBe(v1EvidenceId);
    expect(v2Ev.body.evidence.version).toBe(2);
  });

  test('13 & 14. Original hash is immutable, every verification creates history & audit logs are append-only', async () => {
    const { token } = await registerUser('immutable@example.com');
    const original = Buffer.from('Immutable baseline test content\n', 'utf8');
    const tampered = Buffer.from('Tampered baseline test content!\n', 'utf8');

    const reg = await request(app)
      .post('/api/evidence-integrity/register')
      .set('Authorization', `Bearer ${token}`)
      .field('title', 'Immutability Test')
      .field('category', 'Supporting Document')
      .attach('file', original, { filename: 'baseline.txt', contentType: 'text/plain' });

    const evidenceId = reg.body.evidence.evidenceId;
    const originalHash = reg.body.evidence.originalHash;

    // Attempt 1: verified
    await request(app)
      .post(`/api/evidence-integrity/${evidenceId}/verify`)
      .set('Authorization', `Bearer ${token}`)
      .field('notes', 'First check — intact')
      .attach('file', original, { filename: 'baseline.txt', contentType: 'text/plain' });

    // Attempt 2: mismatch
    await request(app)
      .post(`/api/evidence-integrity/${evidenceId}/verify`)
      .set('Authorization', `Bearer ${token}`)
      .field('notes', 'Second check — altered')
      .attach('file', tampered, { filename: 'baseline.txt', contentType: 'text/plain' });

    // Attempt 3: verified again
    await request(app)
      .post(`/api/evidence-integrity/${evidenceId}/verify`)
      .set('Authorization', `Bearer ${token}`)
      .field('notes', 'Third check — restored')
      .attach('file', original, { filename: 'baseline.txt', contentType: 'text/plain' });

    // Check originalHash never changed
    const details = await request(app)
      .get(`/api/evidence-integrity/${evidenceId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(details.status).toBe(200);
    expect(details.body.evidence.originalHash).toBe(originalHash);
    expect(details.body.evidence.verificationCount).toBe(3);
    expect(details.body.verificationHistory).toHaveLength(3);

    // Check audit events were recorded
    const eventTypes = details.body.auditLogs.map((l) => l.eventType);
    expect(eventTypes).toContain('evidence_registered');
    expect(eventTypes).toContain('original_hash_generated');
    expect(eventTypes).toContain('file_verified');
    expect(eventTypes).toContain('integrity_mismatch_detected');

    // Verify stats counts reflect real DB data
    const statsRes = await request(app)
      .get('/api/evidence-integrity/stats')
      .set('Authorization', `Bearer ${token}`);
    expect(statsRes.body.stats.totalRegistered).toBe(1);
    expect(statsRes.body.stats.totalVerified).toBe(1);
    expect(statsRes.body.stats.totalMismatches).toBe(0);
    expect(statsRes.body.stats.totalVerificationAttempts).toBe(3);
    expect(statsRes.body.stats.totalHashesGenerated).toBe(4); // 1 original + 3 verification checks

    // Verify Mongoose rejects direct mutation of originalHash
    await expect(
      EvidenceIntegrityRecord.updateOne({ evidenceId }, { $set: { originalHash: 'f'.repeat(64) } })
    ).rejects.toThrow(/immutable/i);

    // Verify Mongoose rejects modifying/deleting append-only verification history
    await expect(
      EvidenceVerificationHistory.updateOne({ evidenceId }, { $set: { notes: 'altered' } })
    ).rejects.toThrow(/append-only/i);
    await expect(
      EvidenceVerificationHistory.deleteOne({ evidenceId })
    ).rejects.toThrow(/append-only/i);

    // Verify Mongoose rejects modifying/deleting append-only audit logs
    await expect(
      EvidenceAuditLog.updateOne({ evidenceId }, { $set: { eventType: 'file_verified' } })
    ).rejects.toThrow(/append-only/i);
    await expect(
      EvidenceAuditLog.deleteOne({ evidenceId })
    ).rejects.toThrow(/append-only/i);

    // Constant-time comparison helper sanity checks
    expect(hashesEqualConstantTime(originalHash, originalHash.toUpperCase())).toBe(true);
    expect(hashesEqualConstantTime(originalHash, sha256(tampered))).toBe(false);
    expect(hashesEqualConstantTime('short', originalHash)).toBe(false);
  });
});
