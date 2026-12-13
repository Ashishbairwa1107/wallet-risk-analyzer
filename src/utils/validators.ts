import { BlockchainNetwork, BlockchainNetworkId } from '@/types/wallet';

export const SUPPORTED_NETWORKS: BlockchainNetwork[] = [
  {
    id: 'ethereum',
    name: 'Ethereum Mainnet',
    symbol: 'ETH',
    explorerBaseUrl: 'https://etherscan.io',
    active: true,
    statusLabel: 'Active',
  },
  {
    id: 'polygon',
    name: 'Polygon PoS',
    symbol: 'POL',
    explorerBaseUrl: 'https://polygonscan.com',
    active: false,
    statusLabel: 'Extensible / Coming Soon',
  },
  {
    id: 'arbitrum',
    name: 'Arbitrum One',
    symbol: 'ETH',
    explorerBaseUrl: 'https://arbiscan.io',
    active: false,
    statusLabel: 'Extensible / Coming Soon',
  },
  {
    id: 'bsc',
    name: 'BNB Smart Chain',
    symbol: 'BNB',
    explorerBaseUrl: 'https://bscscan.com',
    active: false,
    statusLabel: 'Extensible / Coming Soon',
  },
];

export function getNetworkMeta(chain: BlockchainNetworkId): BlockchainNetwork {
  return (
    SUPPORTED_NETWORKS.find((n) => n.id === chain) ?? SUPPORTED_NETWORKS[0]
  );
}

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

const EVM_ADDRESS_REGEX = /^0x[a-fA-F0-9]{40}$/;
const EVM_TX_HASH_REGEX = /^0x[a-fA-F0-9]{64}$/;

export function validateTransactionHash(
  txHash: string,
  chain: BlockchainNetworkId = 'ethereum'
): ValidationResult {
  const trimmed = txHash.trim();
  if (!trimmed) {
    return { valid: false, error: 'Please enter a transaction hash.' };
  }
  if (['ethereum', 'polygon', 'arbitrum', 'bsc'].includes(chain)) {
    if (!trimmed.startsWith('0x')) {
      return {
        valid: false,
        error: 'EVM transaction hashes must begin with "0x".',
      };
    }
    if (!EVM_TX_HASH_REGEX.test(trimmed)) {
      return {
        valid: false,
        error:
          'Invalid transaction hash format. Expected 66 characters: "0x" followed by 64 hexadecimal characters.',
      };
    }
  }
  return { valid: true };
}

export function validateWalletAddress(
  address: string,
  chain: BlockchainNetworkId = 'ethereum'
): ValidationResult {
  const trimmed = address.trim();
  if (!trimmed) {
    return { valid: false, error: 'Please enter a public wallet address.' };
  }

  // All currently planned networks use EVM 20-byte hex addresses
  if (['ethereum', 'polygon', 'arbitrum', 'bsc'].includes(chain)) {
    if (!trimmed.startsWith('0x')) {
      return {
        valid: false,
        error: 'EVM wallet addresses must begin with "0x".',
      };
    }
    if (!EVM_ADDRESS_REGEX.test(trimmed)) {
      return {
        valid: false,
        error:
          'Invalid address format. Expected 42 characters: "0x" followed by 40 hexadecimal characters.',
      };
    }
  }

  return { valid: true };
}

export function validateEmail(email: string): ValidationResult {
  const trimmed = email.trim();
  if (!trimmed) {
    return { valid: false, error: 'Email address is required.' };
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(trimmed)) {
    return { valid: false, error: 'Please enter a valid email address.' };
  }
  return { valid: true };
}

export function validatePassword(password: string): ValidationResult {
  if (!password) {
    return { valid: false, error: 'Password is required.' };
  }
  if (password.length < 8) {
    return {
      valid: false,
      error: 'Password must be at least 8 characters long.',
    };
  }
  return { valid: true };
}
