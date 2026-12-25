const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const env = require('../config/environment');

const SHA256_HEX_REGEX = /^[a-f0-9]{64}$/i;

const ALLOWED_EVIDENCE_TYPES = Object.freeze({
  '.pdf': {
    mimeType: 'application/pdf',
    label: 'PDF',
    validateHeader: (buf) => buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-',
  },
  '.txt': {
    mimeType: 'text/plain',
    label: 'TXT',
    validateHeader: (buf) => !isExecutableSignature(buf) && !hasExcessiveNullBytes(buf),
  },
  '.csv': {
    mimeType: 'text/csv',
    label: 'CSV',
    validateHeader: (buf) => !isExecutableSignature(buf) && !hasExcessiveNullBytes(buf),
  },
  '.json': {
    mimeType: 'application/json',
    label: 'JSON',
    validateHeader: (buf) => {
      if (isExecutableSignature(buf) || hasExcessiveNullBytes(buf)) return false;
      const trimmed = buf.toString('utf8').trimStart();
      if (!trimmed) return false;
      const first = trimmed[0];
      return ['{', '[', '"', '-', 't', 'f', 'n', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'].includes(first);
    },
  },
  '.png': {
    mimeType: 'image/png',
    label: 'PNG',
    validateHeader: (buf) =>
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a,
  },
  '.jpg': {
    mimeType: 'image/jpeg',
    label: 'JPG',
    validateHeader: (buf) =>
      buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
  },
  '.jpeg': {
    mimeType: 'image/jpeg',
    label: 'JPEG',
    validateHeader: (buf) =>
      buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
  },
  '.docx': {
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    label: 'DOCX',
    validateHeader: (buf) => isZipSignature(buf),
  },
  '.xlsx': {
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    label: 'XLSX',
    validateHeader: (buf) => isZipSignature(buf),
  },
});

const ALLOWED_EXTENSIONS = Object.freeze(Object.keys(ALLOWED_EVIDENCE_TYPES));

const BLOCKED_EXTENSIONS = new Set([
  '.exe', '.dll', '.so', '.dylib', '.bat', '.cmd', '.sh', '.bash', '.ps1', '.psm1',
  '.js', '.mjs', '.cjs', '.ts', '.php', '.phtml', '.py', '.rb', '.pl', '.jar',
  '.html', '.htm', '.xhtml', '.svg', '.xml', '.vbs', '.msi', '.app', '.scr', '.com',
]);

function isExecutableSignature(buf) {
  if (!buf || buf.length < 2) return false;
  // Windows PE (MZ)
  if (buf[0] === 0x4d && buf[1] === 0x5a) return true;
  // ELF binary
  if (buf.length >= 4 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) {
    return true;
  }
  // Mach-O / Java class
  if (
    buf.length >= 4 &&
    ((buf[0] === 0xca && buf[1] === 0xfe && buf[2] === 0xba && buf[3] === 0xbe) ||
      (buf[0] === 0xfe && buf[1] === 0xed && buf[2] === 0xfa && (buf[3] === 0xce || buf[3] === 0xcf)))
  ) {
    return true;
  }
  // Shebang script (#!)
  if (buf[0] === 0x23 && buf[1] === 0x21) return true;
  return false;
}

function isZipSignature(buf) {
  if (!buf || buf.length < 4) return false;
  return (
    buf[0] === 0x50 &&
    buf[1] === 0x4b &&
    ((buf[2] === 0x03 && buf[3] === 0x04) ||
      (buf[2] === 0x05 && buf[3] === 0x06) ||
      (buf[2] === 0x07 && buf[3] === 0x08))
  );
}

function hasExcessiveNullBytes(buf) {
  if (!buf || buf.length === 0) return false;
  let nulls = 0;
  for (let i = 0; i < buf.length; i += 1) {
    if (buf[i] === 0x00) nulls += 1;
  }
  return nulls > 0;
}

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
  return dirPath;
}

function ensureEvidenceStorageDirs() {
  const baseDir = ensureDir(path.resolve(env.EVIDENCE_STORAGE_DIR));
  const filesDir = ensureDir(path.join(baseDir, 'files'));
  const tempDir = ensureDir(path.join(baseDir, '.tmp'));
  return { baseDir, filesDir, tempDir };
}

function assertPathInsideDir(baseDir, targetPath) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  if (
    resolvedTarget !== resolvedBase &&
    !resolvedTarget.startsWith(resolvedBase + path.sep)
  ) {
    throw new Error('Unsafe file storage path detected (path traversal blocked).');
  }
  return resolvedTarget;
}

function assertPathInsideManagedStorage(targetPath) {
  const evidenceBase = path.resolve(env.EVIDENCE_STORAGE_DIR);
  const reportsBase = path.resolve(env.REPORTS_STORAGE_DIR);
  const resolved = path.resolve(targetPath);

  if (resolved.startsWith(evidenceBase + path.sep)) {
    return resolved;
  }
  if (resolved.startsWith(reportsBase + path.sep)) {
    return resolved;
  }
  throw new Error('File path lies outside managed storage directories.');
}

function sanitizeOriginalFilename(rawName) {
  if (!rawName || typeof rawName !== 'string') return 'evidence-file';
  // Strip any path separators or traversal components
  const normalized = rawName.replace(/\\/g, '/');
  const base = path.posix.basename(normalized);
  // Remove control chars, quotes, and risky characters while keeping readable chars
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return 'evidence-file';
  }
  if (cleaned.length > 180) {
    const ext = path.extname(cleaned).slice(0, 12);
    const stem = cleaned.slice(0, 180 - ext.length).trim();
    return `${stem}${ext}`;
  }
  return cleaned;
}

function extractSafeExtension(fileName) {
  const sanitized = sanitizeOriginalFilename(fileName);
  const lower = sanitized.toLowerCase();

  // Guard against double dangerous extensions like report.pdf.exe
  const ext = path.extname(lower);
  if (!ext || BLOCKED_EXTENSIONS.has(ext)) {
    return { extension: ext || '', valid: false, reason: 'Unsupported or disallowed file extension.' };
  }

  const parts = lower.split('.');
  if (parts.length > 2) {
    for (let i = 1; i < parts.length - 1; i += 1) {
      if (BLOCKED_EXTENSIONS.has(`.${parts[i]}`)) {
        return {
          extension: ext,
          valid: false,
          reason: `Potentially dangerous double extension detected (.${parts[i]}).`,
        };
      }
    }
  }

  if (!ALLOWED_EVIDENCE_TYPES[ext]) {
    return {
      extension: ext,
      valid: false,
      reason: `File type "${ext}" is not supported. Allowed types: ${ALLOWED_EXTENSIONS.join(', ')}`,
    };
  }

  return { extension: ext, valid: true, spec: ALLOWED_EVIDENCE_TYPES[ext] };
}

function validateFileHeaderBytes(extension, headerBuffer, fileSize) {
  const spec = ALLOWED_EVIDENCE_TYPES[extension];
  if (!spec) {
    return { valid: false, reason: 'Unsupported file extension.' };
  }
  if (fileSize <= 0) {
    return { valid: false, reason: 'Uploaded file is empty (0 bytes).' };
  }
  if (isExecutableSignature(headerBuffer)) {
    return { valid: false, reason: 'Executable file content detected and rejected for security.' };
  }
  if (!spec.validateHeader(headerBuffer)) {
    return {
      valid: false,
      reason: `File content does not match the expected format for ${spec.label} (${extension}).`,
    };
  }
  return { valid: true, mimeType: spec.mimeType, label: spec.label };
}

function validateJsonFileStrict(filePath, fileSize) {
  if (fileSize > 5 * 1024 * 1024) {
    // Avoid loading huge JSON files into memory during validation
    return { valid: true };
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    JSON.parse(raw);
    return { valid: true };
  } catch {
    return { valid: false, reason: 'Uploaded .json file does not contain valid JSON syntax.' };
  }
}

function generateStorageKey(extension) {
  const safeExt = ALLOWED_EVIDENCE_TYPES[extension] ? extension : '';
  const datePrefix = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `${datePrefix}-${crypto.randomUUID()}${safeExt}`;
}

function generateEvidenceId() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `EVID-${datePart}-${rand}`;
}

function generateVerificationId() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `VER-${datePart}-${rand}`;
}

function generateAuditEventId() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `AUD-${datePart}-${rand}`;
}

/**
 * Compute SHA-256 hex digest from a file on disk using Node.js streaming.
 * Safe for large files — never buffers the entire file in memory.
 */
function computeFileSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex').toLowerCase()));
    stream.on('error', reject);
  });
}

/**
 * Compute SHA-256 hex digest from a readable stream.
 */
function computeStreamSha256(readableStream) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    readableStream.on('data', (chunk) => hash.update(chunk));
    readableStream.on('end', () => resolve(hash.digest('hex').toLowerCase()));
    readableStream.on('error', reject);
  });
}

/**
 * Constant-time comparison of two SHA-256 hexadecimal digests using crypto.timingSafeEqual().
 */
function hashesEqualConstantTime(hashA, hashB) {
  if (typeof hashA !== 'string' || typeof hashB !== 'string') return false;
  const normA = hashA.trim().toLowerCase();
  const normB = hashB.trim().toLowerCase();
  if (!SHA256_HEX_REGEX.test(normA) || !SHA256_HEX_REGEX.test(normB)) {
    return false;
  }
  const bufA = Buffer.from(normA, 'hex');
  const bufB = Buffer.from(normB, 'hex');
  if (bufA.length !== bufB.length || bufA.length !== 32) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function safeUnlink(filePath) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // Ignore cleanup errors
  }
}

module.exports = {
  SHA256_HEX_REGEX,
  ALLOWED_EVIDENCE_TYPES,
  ALLOWED_EXTENSIONS,
  ensureEvidenceStorageDirs,
  assertPathInsideDir,
  assertPathInsideManagedStorage,
  sanitizeOriginalFilename,
  extractSafeExtension,
  validateFileHeaderBytes,
  validateJsonFileStrict,
  generateStorageKey,
  generateEvidenceId,
  generateVerificationId,
  generateAuditEventId,
  computeFileSha256,
  computeStreamSha256,
  hashesEqualConstantTime,
  safeUnlink,
};
