const axios = require('axios');
const env = require('../config/environment');
const { AppError } = require('../middleware/errorMiddleware');
const { isLiveChainSupported, isValidWalletAddress } = require('../utils/validators');
const {
  formatUnitsToNumber,
  normalizeEtherscanNativeTx,
  normalizeEtherscanErc20Tx,
  normalizeAlchemyAssetTransfer,
  deduplicateTransactions,
} = require('../utils/transactionNormalizer');

const PROVIDER_TIMEOUT_MS = 12000;

/**
 * Scrub API keys, tokens, and sensitive URL paths from diagnostic logs & error messages.
 */
function sanitizeDiagnosticText(text) {
  let out = String(text || '');
  if (env.ETHERSCAN_API_KEY) {
    out = out.split(env.ETHERSCAN_API_KEY).join('[REDACTED]');
  }
  if (env.ALCHEMY_API_KEY) {
    out = out.split(env.ALCHEMY_API_KEY).join('[REDACTED]');
  }
  out = out.replace(/apikey=[^&\s]+/gi, 'apikey=[REDACTED]');
  out = out.replace(/\/v2\/[A-Za-z0-9_-]{8,}/g, '/v2/[REDACTED]');
  return out;
}

function logProviderDiagnostic(level, message, meta = {}) {
  if (env.NODE_ENV === 'test') return;
  const safeMeta = {};
  for (const [k, v] of Object.entries(meta)) {
    safeMeta[k] = typeof v === 'string' ? sanitizeDiagnosticText(v) : v;
  }
  const logger = level === 'error' ? console.error : console.warn;
  logger(`[BlockchainProvider] ${sanitizeDiagnosticText(message)}`, safeMeta);
}

/**
 * Classify Axios / provider HTTP failures into safe, user-facing AppError instances.
 */
function classifyProviderError(err, providerLabel) {
  const status = err?.response?.status;
  const code = err?.code || '';
  const safeMsg = sanitizeDiagnosticText(err?.message || 'Unknown provider error');

  if (status === 429) {
    logProviderDiagnostic('warn', `${providerLabel} HTTP 429 rate limit`, { status, code });
    return new AppError(
      `Blockchain provider rate limit reached (${providerLabel}). Please retry shortly.`,
      429
    );
  }

  if (status === 401 || status === 403) {
    logProviderDiagnostic('error', `${providerLabel} authentication rejected`, { status });
    return new AppError(
      `Configured API key was rejected by ${providerLabel} (HTTP ${status}). Verify your backend provider credentials.`,
      502
    );
  }

  if (code === 'ECONNABORTED' || code === 'ETIMEDOUT' || /timeout/i.test(safeMsg)) {
    logProviderDiagnostic('warn', `${providerLabel} request timed out`, { code });
    return new AppError(
      `Request to ${providerLabel} timed out. The blockchain provider may be slow or unreachable; please retry.`,
      504
    );
  }

  if (['ENOTFOUND', 'ECONNREFUSED', 'ECONNRESET', 'EAI_AGAIN', 'ENETUNREACH'].includes(code)) {
    logProviderDiagnostic('error', `${providerLabel} network connection failed`, { code });
    return new AppError(
      `Unable to connect to ${providerLabel} (${code}). Please check network connectivity and try again.`,
      502
    );
  }

  if (status >= 500) {
    logProviderDiagnostic('error', `${providerLabel} service error`, { status });
    return new AppError(
      `${providerLabel} is currently experiencing a service error (HTTP ${status}). Please try again later.`,
      502
    );
  }

  logProviderDiagnostic('error', `${providerLabel} request failed`, { status, code, message: safeMsg });
  return new AppError(
    `Failed to fetch transactions from ${providerLabel}: ${safeMsg}`,
    502
  );
}

function parseWeiToEth(weiValue) {
  return formatUnitsToNumber(weiValue, 18, 8);
}

function normalizeEtherscanTx(tx, walletLower) {
  return normalizeEtherscanNativeTx(tx, walletLower, 'ethereum');
}

function normalizeEtherscanTokenTx(tx, walletLower) {
  return normalizeEtherscanErc20Tx(tx, walletLower, 'ethereum');
}

function normalizeAlchemyTransfer(transfer, direction) {
  return normalizeAlchemyAssetTransfer(transfer, direction, 'ethereum');
}

async function fetchFromEtherscan(walletAddress, maxLimit) {
  const walletLower = walletAddress.toLowerCase();
  const pageSize = Math.min(100, maxLimit);
  const maxPages = Math.ceil(maxLimit / pageSize);
  const collected = [];
  let incomplete = false;

  for (let page = 1; page <= maxPages; page += 1) {
    let response;
    try {
      response = await axios.get('https://api.etherscan.io/v2/api', {
        params: {
          chainid: 1,
          module: 'account',
          action: 'txlist',
          address: walletAddress,
          startblock: 0,
          endblock: 99999999,
          page,
          offset: pageSize,
          sort: 'desc',
          apikey: env.ETHERSCAN_API_KEY,
        },
        timeout: PROVIDER_TIMEOUT_MS,
      });
    } catch (err) {
      throw classifyProviderError(err, 'Etherscan');
    }

    const data = response?.data;
    if (!data || typeof data !== 'object') {
      throw new AppError('Received invalid response payload from Etherscan API.', 502);
    }

    if (data.status === '0') {
      const msg = String(data.message || '').toLowerCase();
      const resStr = String(data.result || '').toLowerCase();
      if (msg.includes('no transactions found') || resStr.includes('no transactions found')) {
        break;
      }
      if (resStr.includes('rate limit') || msg.includes('rate limit') || resStr.includes('max calls per sec')) {
        logProviderDiagnostic('warn', 'Etherscan API-level rate limit hit', { page });
        throw new AppError(
          'Etherscan API rate limit reached. Please retry after a moment.',
          429
        );
      }
      if (resStr.includes('invalid api key') || resStr.includes('missing') && resStr.includes('api key')) {
        logProviderDiagnostic('error', 'Etherscan rejected API key');
        throw new AppError('Configured ETHERSCAN_API_KEY was rejected by Etherscan.', 502);
      }
      const safeDetail = sanitizeDiagnosticText(data.result || data.message || 'Unknown error');
      logProviderDiagnostic('error', 'Etherscan API returned status=0 error', { page, detail: safeDetail });
      throw new AppError(`Etherscan API error: ${safeDetail}`, 502);
    }

    const rows = Array.isArray(data.result) ? data.result : [];
    for (const tx of rows) {
      collected.push(normalizeEtherscanNativeTx(tx, walletLower, 'ethereum'));
    }

    if (rows.length < pageSize || collected.length >= maxLimit) {
      if (rows.length >= pageSize && collected.length >= maxLimit) {
        incomplete = true;
      }
      break;
    }
  }

  const deduped = deduplicateTransactions(collected);
  const capped = deduped.transactions.slice(0, maxLimit);

  return {
    provider: 'etherscan',
    transactions: capped,
    truncated: incomplete || deduped.transactions.length > maxLimit,
    duplicatesRemoved: deduped.duplicatesRemoved,
    invalidSkipped: deduped.invalidSkipped,
  };
}

async function fetchAlchemyDirection(url, params, direction, maxPerDirection) {
  const items = [];
  let pageKey;

  do {
    const rpcPayload = {
      id: 1,
      jsonrpc: '2.0',
      method: 'alchemy_getAssetTransfers',
      params: [
        {
          ...params,
          category: ['external'],
          withMetadata: true,
          excludeZeroValue: false,
          maxCount: `0x${Math.min(100, maxPerDirection - items.length).toString(16)}`,
          order: 'desc',
          ...(pageKey ? { pageKey } : {}),
        },
      ],
    };

    let response;
    try {
      response = await axios.post(url, rpcPayload, { timeout: PROVIDER_TIMEOUT_MS });
    } catch (err) {
      throw classifyProviderError(err, 'Alchemy');
    }

    if (response?.data?.error) {
      const rpcMsg = sanitizeDiagnosticText(response.data.error.message || 'Unknown RPC error');
      const rpcCode = response.data.error.code;
      if (rpcCode === 429 || /rate limit|compute unit|throughput/i.test(rpcMsg)) {
        throw new AppError(
          'Blockchain provider rate limit reached (Alchemy). Please retry shortly.',
          429
        );
      }
      if (rpcCode === -32600 && /api key|unauthorized|invalid/i.test(rpcMsg)) {
        throw new AppError('Configured ALCHEMY_API_KEY was rejected by Alchemy.', 502);
      }
      logProviderDiagnostic('error', 'Alchemy RPC returned error', { rpcCode, rpcMsg });
      throw new AppError(`Alchemy RPC error: ${rpcMsg}`, 502);
    }

    const result = response?.data?.result || {};
    const transfers = Array.isArray(result.transfers) ? result.transfers : [];
    for (const tr of transfers) {
      items.push(normalizeAlchemyAssetTransfer(tr, direction, 'ethereum'));
      if (items.length >= maxPerDirection) break;
    }
    pageKey = result.pageKey;
  } while (pageKey && items.length < maxPerDirection);

  return items;
}

async function fetchFromAlchemy(walletAddress, maxLimit) {
  const url = `https://eth-mainnet.g.alchemy.com/v2/${env.ALCHEMY_API_KEY}`;
  const half = Math.ceil(maxLimit / 2);

  const [incoming, outgoing] = await Promise.all([
    fetchAlchemyDirection(url, { toAddress: walletAddress }, 'incoming', half),
    fetchAlchemyDirection(url, { fromAddress: walletAddress }, 'outgoing', half),
  ]);

  const deduped = deduplicateTransactions([...incoming, ...outgoing]);

  const sorted = deduped.transactions
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, maxLimit);

  return {
    provider: 'alchemy',
    transactions: sorted,
    truncated: incoming.length >= half || outgoing.length >= half || deduped.transactions.length > maxLimit,
    duplicatesRemoved: deduped.duplicatesRemoved,
    invalidSkipped: deduped.invalidSkipped,
  };
}

/**
 * Fetch normalized public blockchain transactions for a validated address.
 */
async function fetchWalletTransactions(walletAddress, chain = 'ethereum') {
  const validation = isValidWalletAddress(walletAddress, chain);
  if (!validation.valid) {
    throw new AppError(validation.error, 400);
  }

  if (!isLiveChainSupported(chain)) {
    throw new AppError(
      `Live transaction indexing is currently implemented for Ethereum Mainnet only; "${chain}" is not yet connected to a live provider.`,
      400
    );
  }

  const maxLimit = env.BLOCKCHAIN_MAX_TX_LIMIT;

  if (env.ETHERSCAN_API_KEY) {
    return fetchFromEtherscan(validation.normalized, maxLimit);
  }

  if (env.ALCHEMY_API_KEY) {
    return fetchFromAlchemy(validation.normalized, maxLimit);
  }

  throw new AppError(
    'No live blockchain data provider is configured. Set ETHERSCAN_API_KEY or ALCHEMY_API_KEY in backend/.env.',
    503
  );
}

async function fetchOptionalTokenTransfers(walletAddress, provider, maxLimit) {
  const walletLower = walletAddress.toLowerCase();
  try {
    if (provider === 'etherscan' && env.ETHERSCAN_API_KEY) {
      const pageSize = Math.min(100, maxLimit);
      const maxPages = Math.min(Math.ceil(maxLimit / pageSize), 2);
      const collected = [];
      let tokenTruncated = false;

      for (let page = 1; page <= maxPages; page += 1) {
        const response = await axios.get('https://api.etherscan.io/v2/api', {
          params: {
            chainid: 1,
            module: 'account',
            action: 'tokentx',
            address: walletAddress,
            startblock: 0,
            endblock: 99999999,
            page,
            offset: pageSize,
            sort: 'desc',
            apikey: env.ETHERSCAN_API_KEY,
          },
          timeout: PROVIDER_TIMEOUT_MS,
        });

        const data = response?.data;
        if (!data || typeof data !== 'object') {
          return { tokenTransfers: [], tokenStatus: 'unavailable', tokenTruncated: false };
        }
        if (data.status === '0') {
          const msg = String(data.message || '').toLowerCase();
          const resStr = String(data.result || '').toLowerCase();
          if (msg.includes('no transactions found') || resStr.includes('no transactions found')) {
            break;
          }
          if (msg.includes('rate limit') || resStr.includes('rate limit')) {
            return {
              tokenTransfers: deduplicateTransactions(collected).transactions,
              tokenStatus: 'rate_limited',
              tokenTruncated: true,
            };
          }
          if (page === 1) {
            return { tokenTransfers: [], tokenStatus: 'unavailable', tokenTruncated: false };
          }
          tokenTruncated = true;
          break;
        }

        const rows = Array.isArray(data.result) ? data.result : [];
        for (const tx of rows) {
          collected.push(normalizeEtherscanErc20Tx(tx, walletLower, 'ethereum'));
        }
        if (rows.length < pageSize) break;
        if (page === maxPages && rows.length >= pageSize) tokenTruncated = true;
      }

      const deduped = deduplicateTransactions(collected);
      return {
        tokenTransfers: deduped.transactions.slice(0, maxLimit),
        tokenStatus: 'ok',
        tokenTruncated,
      };
    }

    if (provider === 'alchemy' && env.ALCHEMY_API_KEY) {
      const url = `https://eth-mainnet.g.alchemy.com/v2/${env.ALCHEMY_API_KEY}`;
      const half = Math.min(50, Math.ceil(maxLimit / 2));
      const [inRes, outRes] = await Promise.all([
        axios.post(
          url,
          {
            id: 1,
            jsonrpc: '2.0',
            method: 'alchemy_getAssetTransfers',
            params: [
              {
                toAddress: walletAddress,
                category: ['erc20'],
                withMetadata: true,
                excludeZeroValue: false,
                maxCount: `0x${half.toString(16)}`,
                order: 'desc',
              },
            ],
          },
          { timeout: PROVIDER_TIMEOUT_MS }
        ),
        axios.post(
          url,
          {
            id: 2,
            jsonrpc: '2.0',
            method: 'alchemy_getAssetTransfers',
            params: [
              {
                fromAddress: walletAddress,
                category: ['erc20'],
                withMetadata: true,
                excludeZeroValue: false,
                maxCount: `0x${half.toString(16)}`,
                order: 'desc',
              },
            ],
          },
          { timeout: PROVIDER_TIMEOUT_MS }
        ),
      ]);

      const inTransfers = Array.isArray(inRes?.data?.result?.transfers)
        ? inRes.data.result.transfers.map((t) => normalizeAlchemyAssetTransfer(t, 'incoming', 'ethereum'))
        : [];
      const outTransfers = Array.isArray(outRes?.data?.result?.transfers)
        ? outRes.data.result.transfers.map((t) => normalizeAlchemyAssetTransfer(t, 'outgoing', 'ethereum'))
        : [];

      const deduped = deduplicateTransactions([...inTransfers, ...outTransfers]);
      return {
        tokenTransfers: deduped.transactions,
        tokenStatus: 'ok',
        tokenTruncated: inTransfers.length >= half || outTransfers.length >= half,
      };
    }
  } catch (err) {
    if (err?.response?.status === 429) {
      logProviderDiagnostic('warn', 'Optional ERC-20 transfer lookup rate limited', { provider });
      return { tokenTransfers: [], tokenStatus: 'rate_limited', tokenTruncated: false };
    }
    logProviderDiagnostic('warn', 'Optional ERC-20 transfer lookup failed', {
      provider,
      message: err?.message || 'unknown',
    });
    return { tokenTransfers: [], tokenStatus: 'unavailable', tokenTruncated: false };
  }

  return { tokenTransfers: [], tokenStatus: 'unavailable', tokenTruncated: false };
}

/**
 * Reuse existing transaction retrieval while optionally augmenting with ERC-20 transfers
 * kept strictly separated from native ETH transfers.
 */
async function fetchWalletTransactionsDetailed(walletAddress, chain = 'ethereum', options = {}) {
  const base = await fetchWalletTransactions(walletAddress, chain);
  const includeTokenTransfers = options.includeTokenTransfers !== false;

  if (!includeTokenTransfers) {
    return {
      ...base,
      tokenTransfers: [],
      tokenStatus: 'skipped',
      tokenTruncated: false,
    };
  }

  const tokenResult = await fetchOptionalTokenTransfers(
    walletAddress,
    base.provider,
    env.BLOCKCHAIN_MAX_TX_LIMIT
  );

  return {
    ...base,
    ...tokenResult,
  };
}

function buildSingleTxResult(provider, normalizedHash, tx, receipt, timestamp) {
  const blockNumber = tx.blockNumber ? Number.parseInt(tx.blockNumber, 16) : null;
  const value = tx.value ? formatUnitsToNumber(tx.value, 18, 8) : 0;
  const gasLimit = tx.gas ? Number.parseInt(tx.gas, 16) : null;
  const gasUsed = receipt?.gasUsed ? Number.parseInt(receipt.gasUsed, 16) : null;
  const gasPriceWeiHex = receipt?.effectiveGasPrice || tx.gasPrice || null;
  const gasPriceWeiBig = gasPriceWeiHex ? BigInt(gasPriceWeiHex) : null;
  const gasPriceGwei =
    gasPriceWeiBig !== null
      ? formatUnitsToNumber(gasPriceWeiBig.toString(), 9, 4)
      : null;
  const transactionFeeEth =
    gasUsed !== null && Number.isFinite(gasUsed) && gasPriceWeiBig !== null
      ? formatUnitsToNumber((BigInt(gasUsed) * gasPriceWeiBig).toString(), 18, 8)
      : null;
  const status =
    receipt?.status === '0x0'
      ? 'failed'
      : receipt?.status === '0x1' || blockNumber
        ? 'confirmed'
        : 'unavailable';

  return {
    available: true,
    provider,
    transaction: {
      transactionHash: normalizedHash,
      fromAddress: tx.from ? tx.from.toLowerCase() : null,
      toAddress: tx.to ? tx.to.toLowerCase() : null,
      value,
      assetSymbol: 'ETH',
      timestamp,
      status,
      blockNumber: Number.isNaN(blockNumber) ? null : blockNumber,
      gasLimit: Number.isNaN(gasLimit) ? null : gasLimit,
      gasUsed: Number.isNaN(gasUsed) ? null : gasUsed,
      gasPriceGwei,
      transactionFeeEth,
    },
  };
}

/**
 * Fetch normalized details for a single transaction hash from the configured live provider.
 * Returns { available: false, reason } instead of throwing when the provider is unavailable
 * or the transaction cannot be retrieved so callers can attach reference-only evidence.
 */
async function fetchTransactionByHash(txHash, chain = 'ethereum') {
  const normalizedHash = typeof txHash === 'string' ? txHash.trim().toLowerCase() : '';
  if (!/^0x[a-f0-9]{64}$/.test(normalizedHash)) {
    return { available: false, reason: 'Invalid transaction hash format.' };
  }
  if (!isLiveChainSupported(chain)) {
    return {
      available: false,
      reason: `Live transaction lookup is not yet connected for ${chain}.`,
    };
  }

  try {
    if (env.ETHERSCAN_API_KEY) {
      const txRes = await axios.get('https://api.etherscan.io/v2/api', {
        params: {
          chainid: 1,
          module: 'proxy',
          action: 'eth_getTransactionByHash',
          txhash: normalizedHash,
          apikey: env.ETHERSCAN_API_KEY,
        },
        timeout: 10000,
      });

      const tx = txRes?.data?.result;
      if (!tx || typeof tx !== 'object' || !tx.hash) {
        return { available: false, reason: 'Transaction not found via Etherscan.' };
      }

      let receipt = null;
      try {
        const recRes = await axios.get('https://api.etherscan.io/v2/api', {
          params: {
            chainid: 1,
            module: 'proxy',
            action: 'eth_getTransactionReceipt',
            txhash: normalizedHash,
            apikey: env.ETHERSCAN_API_KEY,
          },
          timeout: 10000,
        });
        if (recRes?.data?.result && typeof recRes.data.result === 'object') {
          receipt = recRes.data.result;
        }
      } catch {
        // Receipt lookup is optional; proceed with available tx fields
      }

      let timestamp = null;
      if (tx.blockNumber) {
        try {
          const blkRes = await axios.get('https://api.etherscan.io/v2/api', {
            params: {
              chainid: 1,
              module: 'proxy',
              action: 'eth_getBlockByNumber',
              tag: tx.blockNumber,
              boolean: 'false',
              apikey: env.ETHERSCAN_API_KEY,
            },
            timeout: 10000,
          });
          const hexTs = blkRes?.data?.result?.timestamp;
          if (hexTs) {
            const sec = Number.parseInt(hexTs, 16);
            if (!Number.isNaN(sec) && sec > 0) {
              timestamp = new Date(sec * 1000).toISOString();
            }
          }
        } catch {
          // Block timestamp optional
        }
      }

      return buildSingleTxResult('etherscan', normalizedHash, tx, receipt, timestamp);
    }

    if (env.ALCHEMY_API_KEY) {
      const url = `https://eth-mainnet.g.alchemy.com/v2/${env.ALCHEMY_API_KEY}`;
      const txRes = await axios.post(
        url,
        { id: 1, jsonrpc: '2.0', method: 'eth_getTransactionByHash', params: [normalizedHash] },
        { timeout: 10000 }
      );
      const tx = txRes?.data?.result;
      if (!tx || typeof tx !== 'object' || !tx.hash) {
        return { available: false, reason: 'Transaction not found via Alchemy.' };
      }

      let receipt = null;
      try {
        const recRes = await axios.post(
          url,
          { id: 2, jsonrpc: '2.0', method: 'eth_getTransactionReceipt', params: [normalizedHash] },
          { timeout: 10000 }
        );
        receipt = recRes?.data?.result || null;
      } catch {
        // optional
      }

      let timestamp = null;
      if (tx.blockNumber) {
        try {
          const blkRes = await axios.post(
            url,
            {
              id: 3,
              jsonrpc: '2.0',
              method: 'eth_getBlockByNumber',
              params: [tx.blockNumber, false],
            },
            { timeout: 10000 }
          );
          const hexTs = blkRes?.data?.result?.timestamp;
          if (hexTs) {
            const sec = Number.parseInt(hexTs, 16);
            if (!Number.isNaN(sec) && sec > 0) {
              timestamp = new Date(sec * 1000).toISOString();
            }
          }
        } catch {
          // optional
        }
      }

      return buildSingleTxResult('alchemy', normalizedHash, tx, receipt, timestamp);
    }
  } catch (err) {
    return {
      available: false,
      reason: `Blockchain provider lookup unavailable: ${sanitizeDiagnosticText(err?.message || 'unknown error')}`,
    };
  }

  return { available: false, reason: 'No live blockchain provider configured.' };
}

module.exports = {
  fetchWalletTransactions,
  fetchWalletTransactionsDetailed,
  fetchTransactionByHash,
  normalizeEtherscanTx,
  normalizeEtherscanTokenTx,
  normalizeAlchemyTransfer,
  parseWeiToEth,
  sanitizeDiagnosticText,
  classifyProviderError,
};
