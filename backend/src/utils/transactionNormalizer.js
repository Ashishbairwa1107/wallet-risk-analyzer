const { SUPPORTED_CHAINS } = require('./validators');

const NATIVE_SYMBOL_BY_CHAIN = {
  ethereum: 'ETH',
  polygon: 'POL',
  arbitrum: 'ETH',
  bsc: 'BNB',
};

const MAX_DECIMALS = 36;
const DEFAULT_OUTPUT_PRECISION = 8;

/**
 * Safely convert an integer base-unit value (wei, token base units, or hex) to a decimal number
 * using BigInt arithmetic to avoid IEEE-754 precision loss on large integers.
 */
function formatUnitsToNumber(rawValue, decimals = 18, precision = DEFAULT_OUTPUT_PRECISION) {
  if (rawValue === undefined || rawValue === null || rawValue === '') return 0;

  const safeDecimals = Math.min(Math.max(Number.parseInt(decimals, 10) || 0, 0), MAX_DECIMALS);
  const safePrecision = Math.min(Math.max(precision, 0), 18);

  if (typeof rawValue === 'number') {
    if (!Number.isFinite(rawValue)) return 0;
    return Number((rawValue / 10 ** safeDecimals).toFixed(safePrecision));
  }

  const trimmed = String(rawValue).trim();
  if (!trimmed) return 0;

  // Handle decimal strings directly (rare for wei, common for already-scaled RPC values)
  if (/^-?\d+\.\d+$/.test(trimmed)) {
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return 0;
    return Number((parsed / 10 ** safeDecimals).toFixed(safePrecision));
  }

  // Handle hex (0x...) or integer decimal strings with BigInt
  if (/^0x[0-9a-fA-F]+$/.test(trimmed) || /^-?\d+$/.test(trimmed)) {
    try {
      const negative = trimmed.startsWith('-');
      const unsignedStr = negative ? trimmed.slice(1) : trimmed;
      const valueBig = BigInt(unsignedStr);

      if (safeDecimals === 0) {
        const num = Number(negative ? -valueBig : valueBig);
        return Number.isFinite(num) ? num : 0;
      }

      const divisor = 10n ** BigInt(safeDecimals);
      const integerPart = valueBig / divisor;
      const remainderPart = valueBig % divisor;
      const fracPadded = remainderPart.toString().padStart(safeDecimals, '0');
      const fracTruncated = fracPadded.slice(0, safePrecision);
      const decimalStr = `${negative ? '-' : ''}${integerPart.toString()}.${fracTruncated}`;
      const result = Number(decimalStr);
      return Number.isFinite(result) ? Number(result.toFixed(safePrecision)) : 0;
    } catch {
      return 0;
    }
  }

  const fallback = Number(trimmed);
  if (!Number.isFinite(fallback)) return 0;
  return Number((fallback / 10 ** safeDecimals).toFixed(safePrecision));
}

/**
 * Safely parse an already-scaled decimal transfer value (e.g. Alchemy `transfer.value`).
 */
function parseScaledDecimal(rawValue, precision = DEFAULT_OUTPUT_PRECISION) {
  if (rawValue === undefined || rawValue === null || rawValue === '') return 0;
  const num = Number(rawValue);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Number(num.toFixed(precision));
}

function normalizeAddress(addr) {
  if (typeof addr !== 'string') return '';
  return addr.trim().toLowerCase();
}

function parseOptionalInt(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'string' && /^0x[0-9a-fA-F]+$/.test(value.trim())) {
    const parsed = Number.parseInt(value.trim(), 16);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function normalizeTimestamp(rawTimestamp) {
  if (rawTimestamp === undefined || rawTimestamp === null || rawTimestamp === '') {
    return {
      iso: new Date().toISOString(),
      rawTimestamp: null,
      timestampMissing: true,
    };
  }

  // Unix timestamp in seconds (string or number)
  if (typeof rawTimestamp === 'number' || /^\d+$/.test(String(rawTimestamp).trim())) {
    const tsSeconds = Number.parseInt(String(rawTimestamp).trim(), 10);
    if (!Number.isFinite(tsSeconds) || tsSeconds <= 0) {
      return {
        iso: new Date().toISOString(),
        rawTimestamp: null,
        timestampMissing: true,
      };
    }
    const iso = new Date(tsSeconds * 1000).toISOString();
    return { iso, rawTimestamp: iso, timestampMissing: false };
  }

  const parsedMs = new Date(rawTimestamp).getTime();
  if (Number.isNaN(parsedMs) || parsedMs <= 0) {
    return {
      iso: new Date().toISOString(),
      rawTimestamp: null,
      timestampMissing: true,
    };
  }

  const iso = new Date(parsedMs).toISOString();
  return { iso, rawTimestamp: iso, timestampMissing: false };
}

function getNativeSymbol(network = 'ethereum') {
  return NATIVE_SYMBOL_BY_CHAIN[network] || 'ETH';
}

/**
 * Normalize a raw Etherscan `account.txlist` native transaction.
 */
function normalizeEtherscanNativeTx(tx, walletLower, network = 'ethereum') {
  const fromAddress = normalizeAddress(tx?.from);
  const toAddress = normalizeAddress(tx?.to || tx?.contractAddress);
  const transactionDirection =
    toAddress === walletLower && fromAddress !== walletLower ? 'incoming' : 'outgoing';
  const ts = normalizeTimestamp(tx?.timeStamp);
  const nativeSymbol = getNativeSymbol(network);
  const nativeValue = formatUnitsToNumber(tx?.value, 18, 8);
  const blockNumber = parseOptionalInt(tx?.blockNumber) ?? 0;
  const gasUsed = parseOptionalInt(tx?.gasUsed);
  const gasPriceWei =
    tx?.gasPrice !== undefined && tx?.gasPrice !== null && tx?.gasPrice !== ''
      ? String(tx.gasPrice)
      : null;
  const status =
    tx?.isError === '1' || tx?.txreceipt_status === '0' ? 'failed' : 'confirmed';
  const input = typeof tx?.input === 'string' ? tx.input.trim() : '';
  const hasCalldata = Boolean(input && input !== '0x' && input.length > 2);
  const isContractDeployment = Boolean((!tx?.to || tx.to === '') && tx?.contractAddress);
  const hasMethod = Boolean(
    (tx?.methodId && tx.methodId !== '0x') || (tx?.functionName && tx.functionName.trim())
  );
  const transactionHash = typeof tx?.hash === 'string' ? tx.hash.trim().toLowerCase() : '';

  return {
    // Canonical normalized fields (Phase 3)
    transactionHash,
    network,
    fromAddress,
    toAddress,
    value: nativeValue,
    asset: nativeSymbol,
    assetType: 'native',
    timestamp: ts.iso,
    rawTimestamp: ts.rawTimestamp,
    timestampMissing: ts.timestampMissing,
    blockNumber,
    transactionStatus: status,
    transactionDirection,
    gasUsed,
    gasPriceWei,
    // Backward-compatible aliases used across existing services & frontend
    hash: transactionHash,
    from: fromAddress,
    to: toAddress,
    valueEth: nativeValue,
    tokenSymbol: nativeSymbol,
    direction: transactionDirection,
    status,
    isContractInteraction: hasCalldata || isContractDeployment || hasMethod,
    isContractDeployment,
    originalRef: {
      provider: 'etherscan',
      action: 'txlist',
      hash: transactionHash,
      blockNumber,
      rawValueWei: tx?.value !== undefined ? String(tx.value) : null,
    },
  };
}

/**
 * Normalize a raw Etherscan `account.tokentx` ERC-20 transfer.
 * Strictly keeps token quantities separated from native ETH (`value = 0`, `valueEth = 0`).
 */
function normalizeEtherscanErc20Tx(tx, walletLower, network = 'ethereum') {
  const fromAddress = normalizeAddress(tx?.from);
  const toAddress = normalizeAddress(tx?.to);
  const transactionDirection =
    toAddress === walletLower && fromAddress !== walletLower ? 'incoming' : 'outgoing';
  const ts = normalizeTimestamp(tx?.timeStamp);
  const decimals = parseOptionalInt(tx?.tokenDecimal) ?? 18;
  const tokenValue = formatUnitsToNumber(tx?.value, decimals, 8);
  const tokenSymbol = (tx?.tokenSymbol || 'ERC20').trim();
  const tokenAddress = normalizeAddress(tx?.contractAddress);
  const blockNumber = parseOptionalInt(tx?.blockNumber) ?? 0;
  const gasUsed = parseOptionalInt(tx?.gasUsed);
  const logIndex =
    tx?.logIndex !== undefined && tx?.logIndex !== null ? String(tx.logIndex) : undefined;
  const transactionHash = typeof tx?.hash === 'string' ? tx.hash.trim().toLowerCase() : '';

  return {
    transactionHash,
    network,
    fromAddress,
    toAddress,
    value: 0, // Never mix ERC-20 quantities with native currency value
    tokenValue,
    asset: tokenSymbol,
    assetType: 'erc20',
    tokenName: (tx?.tokenName || '').trim(),
    tokenAddress: tokenAddress || undefined,
    timestamp: ts.iso,
    rawTimestamp: ts.rawTimestamp,
    timestampMissing: ts.timestampMissing,
    blockNumber,
    transactionStatus: 'confirmed',
    transactionDirection,
    gasUsed,
    gasPriceWei:
      tx?.gasPrice !== undefined && tx?.gasPrice !== null && tx?.gasPrice !== ''
        ? String(tx.gasPrice)
        : null,
    logIndex,
    // Backward-compatible aliases
    hash: transactionHash,
    from: fromAddress,
    to: toAddress,
    valueEth: 0,
    tokenSymbol,
    direction: transactionDirection,
    status: 'confirmed',
    isContractInteraction: true,
    isContractDeployment: false,
    originalRef: {
      provider: 'etherscan',
      action: 'tokentx',
      hash: transactionHash,
      blockNumber,
      logIndex: logIndex ?? null,
      tokenDecimal: decimals,
      rawTokenValue: tx?.value !== undefined ? String(tx.value) : null,
    },
  };
}

/**
 * Normalize a raw Alchemy `alchemy_getAssetTransfers` entry.
 */
function normalizeAlchemyAssetTransfer(transfer, direction, network = 'ethereum') {
  const blockNumber = parseOptionalInt(transfer?.blockNum) ?? 0;
  const ts = normalizeTimestamp(transfer?.metadata?.blockTimestamp || null);
  const isErc20 = transfer?.category === 'erc20';
  const fromAddress = normalizeAddress(transfer?.from);
  const toAddress = normalizeAddress(transfer?.to);
  const nativeSymbol = getNativeSymbol(network);
  const scaledValue = parseScaledDecimal(transfer?.value, 8);
  const tokenSymbol = (transfer?.asset || (isErc20 ? 'ERC20' : nativeSymbol)).trim();
  const tokenAddress = normalizeAddress(transfer?.rawContract?.address) || undefined;
  const transactionHash =
    typeof transfer?.hash === 'string' ? transfer.hash.trim().toLowerCase() : '';
  const transactionDirection = direction === 'incoming' ? 'incoming' : 'outgoing';
  const uniqueId = transfer?.uniqueId || undefined;

  return {
    transactionHash,
    network,
    fromAddress,
    toAddress,
    value: isErc20 ? 0 : scaledValue, // Keep native and ERC-20 strictly separate
    tokenValue: isErc20 ? scaledValue : undefined,
    asset: tokenSymbol,
    assetType: isErc20 ? 'erc20' : 'native',
    tokenAddress,
    timestamp: ts.iso,
    rawTimestamp: ts.rawTimestamp,
    timestampMissing: ts.timestampMissing,
    blockNumber,
    transactionStatus: 'confirmed',
    transactionDirection,
    gasUsed: null, // alchemy_getAssetTransfers does not include gasUsed
    gasPriceWei: null,
    uniqueId,
    // Backward-compatible aliases
    hash: transactionHash,
    from: fromAddress,
    to: toAddress,
    valueEth: isErc20 ? 0 : scaledValue,
    tokenSymbol,
    direction: transactionDirection,
    status: 'confirmed',
    isContractInteraction: Boolean(
      isErc20 || transfer?.category === 'internal' || transfer?.rawContract?.address
    ),
    isContractDeployment: false,
    originalRef: {
      provider: 'alchemy',
      method: 'alchemy_getAssetTransfers',
      category: transfer?.category || 'external',
      hash: transactionHash,
      uniqueId: uniqueId ?? null,
      blockNumber,
    },
  };
}

/**
 * Validate a normalized transaction record before feature extraction or persistence.
 */
function validateNormalizedTransaction(tx) {
  if (!tx || typeof tx !== 'object') {
    return { valid: false, reason: 'Transaction record must be an object.' };
  }
  const hash = tx.transactionHash || tx.hash;
  if (!hash || typeof hash !== 'string' || hash.trim().length === 0) {
    return { valid: false, reason: 'Missing transaction hash.' };
  }
  if (tx.network && !SUPPORTED_CHAINS.includes(tx.network)) {
    return { valid: false, reason: `Unsupported network: ${tx.network}` };
  }
  const direction = tx.transactionDirection || tx.direction;
  if (direction !== 'incoming' && direction !== 'outgoing') {
    return { valid: false, reason: `Invalid transaction direction: ${direction}` };
  }
  const status = tx.transactionStatus || tx.status;
  if (status !== 'confirmed' && status !== 'failed') {
    return { valid: false, reason: `Invalid transaction status: ${status}` };
  }
  const nativeVal = tx.value !== undefined ? Number(tx.value) : Number(tx.valueEth ?? 0);
  if (!Number.isFinite(nativeVal) || nativeVal < 0) {
    return { valid: false, reason: 'Native transaction value must be a non-negative finite number.' };
  }
  if (tx.assetType === 'erc20' && tx.tokenValue !== undefined) {
    const tokenVal = Number(tx.tokenValue);
    if (!Number.isFinite(tokenVal) || tokenVal < 0) {
      return { valid: false, reason: 'Token transfer value must be a non-negative finite number.' };
    }
  }
  return { valid: true };
}

/**
 * Deduplicate normalized transactions while preserving original order.
 * Native transactions dedup by (network, hash, 'native').
 * ERC-20 transfers dedup by (network, hash, 'erc20', tokenAddress, uniqueId/logIndex/from:to:val).
 */
function deduplicateTransactions(transactions = []) {
  const seen = new Set();
  const unique = [];
  let duplicatesRemoved = 0;
  let invalidSkipped = 0;

  for (const tx of transactions) {
    const validation = validateNormalizedTransaction(tx);
    if (!validation.valid) {
      invalidSkipped += 1;
      continue;
    }

    const hash = (tx.transactionHash || tx.hash || '').toLowerCase();
    const network = (tx.network || 'ethereum').toLowerCase();
    const assetType = tx.assetType === 'erc20' ? 'erc20' : 'native';

    let dedupKey;
    if (assetType === 'erc20') {
      const tokenAddr = (tx.tokenAddress || tx.asset || '').toLowerCase();
      const disambiguator =
        tx.uniqueId ||
        tx.logIndex ||
        `${tx.fromAddress || tx.from}:${tx.toAddress || tx.to}:${tx.tokenValue ?? 0}`;
      dedupKey = `${network}:${hash}:erc20:${tokenAddr}:${disambiguator}`;
    } else {
      dedupKey = `${network}:${hash}:native`;
    }

    if (seen.has(dedupKey)) {
      duplicatesRemoved += 1;
      continue;
    }
    seen.add(dedupKey);
    unique.push(tx);
  }

  return {
    transactions: unique,
    duplicatesRemoved,
    invalidSkipped,
  };
}

/**
 * Split normalized transactions cleanly into native currency vs ERC-20 token arrays.
 */
function separateAssets(transactions = []) {
  const nativeTransactions = [];
  const tokenTransfers = [];
  for (const tx of transactions) {
    if (tx?.assetType === 'erc20') {
      tokenTransfers.push(tx);
    } else {
      nativeTransactions.push(tx);
    }
  }
  return { nativeTransactions, tokenTransfers };
}

module.exports = {
  formatUnitsToNumber,
  parseScaledDecimal,
  normalizeAddress,
  normalizeTimestamp,
  getNativeSymbol,
  normalizeEtherscanNativeTx,
  normalizeEtherscanErc20Tx,
  normalizeAlchemyAssetTransfer,
  validateNormalizedTransaction,
  deduplicateTransactions,
  separateAssets,
};
