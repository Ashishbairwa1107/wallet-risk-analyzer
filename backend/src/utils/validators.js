const mongoose = require('mongoose');

const SUPPORTED_CHAINS = ['ethereum', 'polygon', 'arbitrum', 'bsc'];
const LIVE_SUPPORTED_CHAINS = ['ethereum'];
const EVM_ADDRESS_REGEX = /^0x[a-fA-F0-9]{40}$/;

function isValidWalletAddress(address, chain = 'ethereum') {
  if (typeof address !== 'string') {
    return { valid: false, error: 'Wallet address must be a string.' };
  }
  const trimmed = address.trim();
  if (!trimmed) {
    return { valid: false, error: 'Wallet address is required.' };
  }
  if (!SUPPORTED_CHAINS.includes(chain)) {
    return { valid: false, error: `Unsupported blockchain network: ${chain}` };
  }
  if (!trimmed.startsWith('0x')) {
    return { valid: false, error: 'EVM wallet addresses must begin with "0x".' };
  }
  if (!EVM_ADDRESS_REGEX.test(trimmed)) {
    return {
      valid: false,
      error: 'Invalid wallet address format. Expected "0x" followed by 40 hexadecimal characters.',
    };
  }
  return { valid: true, normalized: trimmed.toLowerCase() };
}

function isLiveChainSupported(chain) {
  return LIVE_SUPPORTED_CHAINS.includes(chain);
}

const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;

function isValidObjectId(id) {
  return (
    typeof id === 'string' &&
    OBJECT_ID_REGEX.test(id) &&
    mongoose.Types.ObjectId.isValid(id)
  );
}

module.exports = {
  SUPPORTED_CHAINS,
  LIVE_SUPPORTED_CHAINS,
  EVM_ADDRESS_REGEX,
  isValidWalletAddress,
  isLiveChainSupported,
  isValidObjectId,
};
