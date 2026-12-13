const {
  SUPPORTED_CHAINS,
  isValidWalletAddress,
  isValidObjectId,
} = require('./validators');
const {
  CASE_PRIORITIES,
  CASE_STATUSES,
  WALLET_LABELS,
  NOTE_CATEGORIES,
  EVIDENCE_TYPES,
} = require('../models/InvestigationCase');

const EVM_TX_HASH_REGEX = /^0x[a-fA-F0-9]{64}$/;
const CASE_ID_REGEX = /^WRA-\d{4}-\d{4,}$/i;

function sanitizeText(value, maxLength = 2000) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, (ch) => (ch === '<' ? '&lt;' : '&gt;'))
    .trim()
    .slice(0, maxLength);
}

function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isValidTransactionHash(txHash, chain = 'ethereum') {
  if (typeof txHash !== 'string') {
    return { valid: false, error: 'Transaction hash must be a string.' };
  }
  const trimmed = txHash.trim();
  if (!trimmed) {
    return { valid: false, error: 'Transaction hash is required.' };
  }
  if (!SUPPORTED_CHAINS.includes(chain)) {
    return { valid: false, error: `Unsupported blockchain network: ${chain}` };
  }
  if (!trimmed.startsWith('0x')) {
    return { valid: false, error: 'EVM transaction hashes must begin with "0x".' };
  }
  if (!EVM_TX_HASH_REGEX.test(trimmed)) {
    return {
      valid: false,
      error:
        'Invalid transaction hash format. Expected "0x" followed by 64 hexadecimal characters.',
    };
  }
  return { valid: true, normalized: trimmed.toLowerCase() };
}

function normalizeBlockchainNetworks(input) {
  const arr = Array.isArray(input) ? input : typeof input === 'string' ? [input] : [];
  const normalized = [];
  for (const item of arr) {
    if (typeof item !== 'string') continue;
    const chain = item.trim().toLowerCase();
    if (!SUPPORTED_CHAINS.includes(chain)) {
      return {
        valid: false,
        error: `Unsupported blockchain network "${item}". Supported: ${SUPPORTED_CHAINS.join(', ')}`,
      };
    }
    if (!normalized.includes(chain)) {
      normalized.push(chain);
    }
  }
  if (normalized.length === 0) {
    return { valid: false, error: 'At least one supported blockchain network must be selected.' };
  }
  return { valid: true, networks: normalized };
}

function isValidCaseIdentifier(param) {
  if (typeof param !== 'string') return false;
  const trimmed = param.trim();
  return CASE_ID_REGEX.test(trimmed) || isValidObjectId(trimmed);
}

module.exports = {
  CASE_PRIORITIES,
  CASE_STATUSES,
  WALLET_LABELS,
  NOTE_CATEGORIES,
  EVIDENCE_TYPES,
  EVM_TX_HASH_REGEX,
  CASE_ID_REGEX,
  sanitizeText,
  escapeRegex,
  isValidWalletAddress,
  isValidTransactionHash,
  isValidObjectId,
  isValidCaseIdentifier,
  normalizeBlockchainNetworks,
};
