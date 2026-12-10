const {
  SUPPORTED_CHAINS,
  LIVE_SUPPORTED_CHAINS,
  EVM_ADDRESS_REGEX,
  isLiveChainSupported,
  isValidObjectId,
} = require('./validators');

const SUPPORTED_ANALYSIS_TYPES = [
  'basic',
  'vulnerability',
  'permissions',
  'comprehensive',
];

const ANALYSIS_TYPE_ALIASES = {
  basic: 'basic',
  'basic contract screening': 'basic',
  screening: 'basic',
  vulnerability: 'vulnerability',
  'security vulnerability analysis': 'vulnerability',
  security: 'vulnerability',
  permissions: 'permissions',
  'permission and ownership analysis': 'permissions',
  ownership: 'permissions',
  comprehensive: 'comprehensive',
  'comprehensive contract analysis': 'comprehensive',
};

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

/**
 * Validate smart contract address and blockchain network.
 */
function validateContractInput(address, blockchain = 'ethereum', analysisType = 'comprehensive') {
  if (typeof address !== 'string') {
    return { valid: false, error: 'Smart contract address must be a string.' };
  }

  const trimmedAddress = address.trim();
  if (!trimmedAddress) {
    return { valid: false, error: 'Smart contract address is required.' };
  }

  const normalizedChain = typeof blockchain === 'string' ? blockchain.trim().toLowerCase() : '';
  if (!normalizedChain) {
    return { valid: false, error: 'Blockchain network is required.' };
  }

  if (!SUPPORTED_CHAINS.includes(normalizedChain)) {
    return {
      valid: false,
      error: `Unsupported blockchain network: "${blockchain}". Supported networks: ${SUPPORTED_CHAINS.join(', ')}.`,
    };
  }

  if (!trimmedAddress.startsWith('0x')) {
    return { valid: false, error: 'EVM contract addresses must begin with "0x".' };
  }

  if (!EVM_ADDRESS_REGEX.test(trimmedAddress)) {
    return {
      valid: false,
      error: 'Invalid contract address format. Expected "0x" followed by 40 hexadecimal characters.',
    };
  }

  const normalizedAddress = trimmedAddress.toLowerCase();
  if (normalizedAddress === ZERO_ADDRESS) {
    return {
      valid: false,
      error: 'The zero address (0x0000...0000) is not a valid deployed smart contract.',
    };
  }

  const rawType = typeof analysisType === 'string' ? analysisType.trim().toLowerCase() : 'comprehensive';
  const normalizedType = ANALYSIS_TYPE_ALIASES[rawType];
  if (!normalizedType) {
    return {
      valid: false,
      error: `Unsupported analysisType "${analysisType}". Allowed values: ${SUPPORTED_ANALYSIS_TYPES.join(', ')}.`,
    };
  }

  return {
    valid: true,
    normalizedAddress,
    blockchain: normalizedChain,
    analysisType: normalizedType,
    liveSupported: isLiveChainSupported(normalizedChain),
  };
}

/**
 * Sanitize optional user-supplied contract label/name.
 */
function sanitizeContractName(name) {
  if (typeof name !== 'string') return '';
  return name.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, 120);
}

/**
 * Sanitize untrusted text from external explorers/source metadata before storing/rendering.
 */
function sanitizeUntrustedText(text, maxLen = 2000) {
  if (typeof text !== 'string') return '';
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

module.exports = {
  SUPPORTED_CHAINS,
  LIVE_SUPPORTED_CHAINS,
  SUPPORTED_ANALYSIS_TYPES,
  ZERO_ADDRESS,
  validateContractInput,
  sanitizeContractName,
  sanitizeUntrustedText,
  isLiveChainSupported,
  isValidObjectId,
};
