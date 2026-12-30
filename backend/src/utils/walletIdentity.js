const path = require('path');
const { isValidObjectId, isValidWalletAddress, SUPPORTED_CHAINS } = require('./validators');

const CHAIN_NATIVE_SYMBOLS = Object.freeze({
  ethereum: 'ETH',
  polygon: 'POL',
  arbitrum: 'ETH',
  bsc: 'BNB',
});

/**
 * Return the canonical native asset symbol for a supported blockchain network.
 */
function getNativeSymbol(blockchain = 'ethereum') {
  const chain = String(blockchain || 'ethereum').trim().toLowerCase();
  return CHAIN_NATIVE_SYMBOLS[chain] || 'ETH';
}

/**
 * Return a canonical wallet identity tuple: { address, blockchain, key }.
 * Throws nothing; returns { valid: false, error } when invalid.
 */
function normalizeWalletIdentity(walletAddress, blockchain = 'ethereum') {
  const chain = String(blockchain || 'ethereum').trim().toLowerCase();
  const check = isValidWalletAddress(walletAddress, chain);
  if (!check.valid) {
    return { valid: false, error: check.error };
  }
  return {
    valid: true,
    address: check.normalized,
    blockchain: chain,
    key: `${chain}:${check.normalized}`,
    nativeSymbol: getNativeSymbol(chain),
  };
}

/**
 * Build a deterministic canonical wallet key from an already-normalized address and chain.
 */
function buildWalletKey(walletAddress, blockchain = 'ethereum') {
  const chain = String(blockchain || 'ethereum').trim().toLowerCase();
  const address = String(walletAddress || '').trim().toLowerCase();
  return `${chain}:${address}`;
}

/**
 * Verify that a resolved file path resides strictly within the allowed storage directory.
 */
function assertPathInsideStorage(filePath, storageDir) {
  const resolvedBase = path.resolve(storageDir);
  const resolvedTarget = path.resolve(filePath);
  return resolvedTarget.startsWith(resolvedBase + path.sep);
}

/**
 * Format a timestamp consistently as UTC ISO string (or null when unavailable).
 */
function toUtcIso(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

module.exports = {
  SUPPORTED_CHAINS,
  CHAIN_NATIVE_SYMBOLS,
  getNativeSymbol,
  normalizeWalletIdentity,
  buildWalletKey,
  assertPathInsideStorage,
  isValidObjectId,
  toUtcIso,
};
