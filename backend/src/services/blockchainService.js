const axios = require('axios');
const env = require('../config/environment');
const { AppError } = require('../middleware/errorMiddleware');
const { isLiveChainSupported, isValidWalletAddress } = require('../utils/validators');

const WEI_PER_ETH = 1e18;

function parseWeiToEth(weiValue) {
  if (weiValue === undefined || weiValue === null || weiValue === '') return 0;
  const numeric = Number(weiValue);
  if (Number.isNaN(numeric)) return 0;
  return Number((numeric / WEI_PER_ETH).toFixed(8));
}

function normalizeEtherscanTx(tx, walletLower) {
  const from = (tx.from || '').toLowerCase();
  const to = (tx.to || tx.contractAddress || '').toLowerCase();
  const direction = to === walletLower && from !== walletLower ? 'incoming' : 'outgoing';
  const tsSeconds = Number.parseInt(tx.timeStamp, 10);
  const timestampMissing = Number.isNaN(tsSeconds) || tsSeconds <= 0;
  const parsedIso = timestampMissing ? null : new Date(tsSeconds * 1000).toISOString();
  const timestamp = parsedIso || new Date().toISOString();
  const input = typeof tx.input === 'string' ? tx.input.trim() : '';
  const hasCalldata = Boolean(input && input !== '0x' && input.length > 2);
  const isContractDeployment = Boolean((!tx.to || tx.to === '') && tx.contractAddress);
  const hasMethod = Boolean((tx.methodId && tx.methodId !== '0x') || (tx.functionName && tx.functionName.trim()));

  return {
    hash: tx.hash,
    timestamp,
    rawTimestamp: parsedIso,
    timestampMissing,
    from,
    to,
    valueEth: parseWeiToEth(tx.value),
    direction,
    blockNumber: Number.parseInt(tx.blockNumber, 10) || 0,
    status: tx.isError === '1' || tx.txreceipt_status === '0' ? 'failed' : 'confirmed',
    assetType: 'native',
    tokenSymbol: 'ETH',
    isContractInteraction: hasCalldata || isContractDeployment || hasMethod,
    isContractDeployment,
  };
}

function normalizeAlchemyTransfer(transfer, direction) {
  const blockNum = transfer.blockNum
    ? Number.parseInt(transfer.blockNum, 16) || 0
    : 0;
  const rawTimestamp = transfer.metadata?.blockTimestamp || null;
  const timestampMissing = !rawTimestamp || Number.isNaN(new Date(rawTimestamp).getTime());
  const timestamp = timestampMissing ? new Date().toISOString() : rawTimestamp;
  const isErc20 = transfer.category === 'erc20';

  return {
    hash: transfer.hash,
    timestamp,
    rawTimestamp: timestampMissing ? null : rawTimestamp,
    timestampMissing,
    from: (transfer.from || '').toLowerCase(),
    to: (transfer.to || '').toLowerCase(),
    valueEth: isErc20 ? 0 : Number(Number(transfer.value || 0).toFixed(8)),
    tokenValue: isErc20 ? Number(Number(transfer.value || 0).toFixed(8)) : undefined,
    tokenSymbol: transfer.asset || (isErc20 ? 'ERC20' : 'ETH'),
    tokenAddress: transfer.rawContract?.address ? transfer.rawContract.address.toLowerCase() : undefined,
    direction,
    blockNumber: blockNum,
    status: 'confirmed',
    assetType: isErc20 ? 'erc20' : 'native',
    uniqueId: transfer.uniqueId || undefined,
    isContractInteraction: Boolean(isErc20 || transfer.category === 'internal' || transfer.rawContract?.address),
    isContractDeployment: false,
  };
}

async function fetchFromEtherscan(walletAddress, maxLimit) {
  const pageSize = Math.min(100, maxLimit);
  const maxPages = Math.ceil(maxLimit / pageSize);
  const collected = [];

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
        timeout: 12000,
      });
    } catch (err) {
      if (err.response?.status === 429) {
        throw new AppError(
          'Blockchain provider rate limit reached (Etherscan). Please retry shortly.',
          429
        );
      }
      throw new AppError(
        `Failed to fetch transactions from Etherscan: ${err.message}`,
        502
      );
    }

    const data = response.data;
    if (!data || typeof data !== 'object') {
      throw new AppError('Received invalid response from Etherscan API.', 502);
    }

    if (data.status === '0') {
      const msg = String(data.message || '').toLowerCase();
      const resStr = String(data.result || '').toLowerCase();
      if (msg.includes('no transactions found') || resStr.includes('no transactions found')) {
        break;
      }
      if (resStr.includes('rate limit') || msg.includes('rate limit')) {
        throw new AppError(
          'Etherscan API rate limit reached. Please retry after a moment.',
          429
        );
      }
      if (resStr.includes('invalid api key')) {
        throw new AppError('Configured ETHERSCAN_API_KEY was rejected by Etherscan.', 502);
      }
      throw new AppError(
        `Etherscan API error: ${data.result || data.message || 'Unknown error'}`,
        502
      );
    }

    const rows = Array.isArray(data.result) ? data.result : [];
    for (const tx of rows) {
      collected.push(normalizeEtherscanTx(tx, walletAddress.toLowerCase()));
      if (collected.length >= maxLimit) break;
    }

    if (rows.length < pageSize || collected.length >= maxLimit) {
      break;
    }
  }

  return {
    provider: 'etherscan',
    transactions: collected.slice(0, maxLimit),
    truncated: collected.length >= maxLimit,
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
      response = await axios.post(url, rpcPayload, { timeout: 12000 });
    } catch (err) {
      if (err.response?.status === 429) {
        throw new AppError(
          'Blockchain provider rate limit reached (Alchemy). Please retry shortly.',
          429
        );
      }
      throw new AppError(
        `Failed to fetch transactions from Alchemy: ${err.message}`,
        502
      );
    }

    if (response.data?.error) {
      throw new AppError(
        `Alchemy RPC error: ${response.data.error.message || 'Unknown RPC error'}`,
        502
      );
    }

    const result = response.data?.result || {};
    const transfers = Array.isArray(result.transfers) ? result.transfers : [];
    for (const tr of transfers) {
      items.push(normalizeAlchemyTransfer(tr, direction));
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

  const mergedMap = new Map();
  for (const tx of [...incoming, ...outgoing]) {
    if (!mergedMap.has(tx.hash)) {
      mergedMap.set(tx.hash, tx);
    }
  }

  const sorted = Array.from(mergedMap.values())
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, maxLimit);

  return {
    provider: 'alchemy',
    transactions: sorted,
    truncated: incoming.length >= half || outgoing.length >= half,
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

function normalizeEtherscanTokenTx(tx, walletLower) {
  const from = (tx.from || '').toLowerCase();
  const to = (tx.to || '').toLowerCase();
  const direction = to === walletLower && from !== walletLower ? 'incoming' : 'outgoing';
  const tsSeconds = Number.parseInt(tx.timeStamp, 10);
  const timestampMissing = Number.isNaN(tsSeconds) || tsSeconds <= 0;
  const parsedIso = timestampMissing ? null : new Date(tsSeconds * 1000).toISOString();
  const decimals = Math.min(Math.max(Number.parseInt(tx.tokenDecimal, 10) || 18, 0), 36);
  const rawVal = Number(tx.value || 0);
  const tokenValue = Number.isNaN(rawVal) ? 0 : Number((rawVal / 10 ** decimals).toFixed(8));

  return {
    hash: tx.hash,
    timestamp: parsedIso || new Date().toISOString(),
    rawTimestamp: parsedIso,
    timestampMissing,
    from,
    to,
    valueEth: 0, // Never mix ERC-20 quantities with ETH
    tokenValue,
    tokenSymbol: (tx.tokenSymbol || 'ERC20').trim(),
    tokenName: (tx.tokenName || '').trim(),
    tokenAddress: (tx.contractAddress || '').toLowerCase(),
    direction,
    blockNumber: Number.parseInt(tx.blockNumber, 10) || 0,
    status: 'confirmed',
    assetType: 'erc20',
    logIndex: tx.logIndex !== undefined && tx.logIndex !== null ? String(tx.logIndex) : undefined,
    isContractInteraction: true,
    isContractDeployment: false,
  };
}

async function fetchOptionalTokenTransfers(walletAddress, provider, maxLimit) {
  const walletLower = walletAddress.toLowerCase();
  try {
    if (provider === 'etherscan' && env.ETHERSCAN_API_KEY) {
      const response = await axios.get('https://api.etherscan.io/v2/api', {
        params: {
          chainid: 1,
          module: 'account',
          action: 'tokentx',
          address: walletAddress,
          startblock: 0,
          endblock: 99999999,
          page: 1,
          offset: Math.min(100, maxLimit),
          sort: 'desc',
          apikey: env.ETHERSCAN_API_KEY,
        },
        timeout: 12000,
      });

      const data = response?.data;
      if (!data || typeof data !== 'object') {
        return { tokenTransfers: [], tokenStatus: 'unavailable', tokenTruncated: false };
      }
      if (data.status === '0') {
        const msg = String(data.message || '').toLowerCase();
        const resStr = String(data.result || '').toLowerCase();
        if (msg.includes('no transactions found') || resStr.includes('no transactions found')) {
          return { tokenTransfers: [], tokenStatus: 'ok', tokenTruncated: false };
        }
        if (msg.includes('rate limit') || resStr.includes('rate limit')) {
          return { tokenTransfers: [], tokenStatus: 'rate_limited', tokenTruncated: false };
        }
        return { tokenTransfers: [], tokenStatus: 'unavailable', tokenTruncated: false };
      }

      const rows = Array.isArray(data.result) ? data.result : [];
      return {
        tokenTransfers: rows.map((tx) => normalizeEtherscanTokenTx(tx, walletLower)),
        tokenStatus: 'ok',
        tokenTruncated: rows.length >= Math.min(100, maxLimit),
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
          { timeout: 12000 }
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
          { timeout: 12000 }
        ),
      ]);

      const inTransfers = Array.isArray(inRes?.data?.result?.transfers)
        ? inRes.data.result.transfers.map((t) => normalizeAlchemyTransfer(t, 'incoming'))
        : [];
      const outTransfers = Array.isArray(outRes?.data?.result?.transfers)
        ? outRes.data.result.transfers.map((t) => normalizeAlchemyTransfer(t, 'outgoing'))
        : [];

      return {
        tokenTransfers: [...inTransfers, ...outTransfers],
        tokenStatus: 'ok',
        tokenTruncated: inTransfers.length >= half || outTransfers.length >= half,
      };
    }
  } catch (err) {
    if (err.response?.status === 429) {
      return { tokenTransfers: [], tokenStatus: 'rate_limited', tokenTruncated: false };
    }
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

      const blockNumber = tx.blockNumber ? Number.parseInt(tx.blockNumber, 16) : null;
      const weiBig = tx.value ? Number(BigInt(tx.value)) : 0;
      const value = Number.isFinite(weiBig) ? Number((weiBig / WEI_PER_ETH).toFixed(8)) : null;
      const gasLimit = tx.gas ? Number.parseInt(tx.gas, 16) : null;
      const gasUsed = receipt?.gasUsed ? Number.parseInt(receipt.gasUsed, 16) : null;
      const gasPriceWeiHex = receipt?.effectiveGasPrice || tx.gasPrice || null;
      const gasPriceWei = gasPriceWeiHex ? Number(BigInt(gasPriceWeiHex)) : null;
      const gasPriceGwei =
        gasPriceWei !== null && Number.isFinite(gasPriceWei)
          ? Number((gasPriceWei / 1e9).toFixed(4))
          : null;
      const transactionFeeEth =
        gasUsed !== null &&
        Number.isFinite(gasUsed) &&
        gasPriceWei !== null &&
        Number.isFinite(gasPriceWei)
          ? Number(((gasUsed * gasPriceWei) / WEI_PER_ETH).toFixed(8))
          : null;
      const status =
        receipt?.status === '0x0'
          ? 'failed'
          : receipt?.status === '0x1' || blockNumber
            ? 'confirmed'
            : 'unavailable';

      return {
        available: true,
        provider: 'etherscan',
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

      const blockNumber = tx.blockNumber ? Number.parseInt(tx.blockNumber, 16) : null;
      const weiBig = tx.value ? Number(BigInt(tx.value)) : 0;
      const value = Number.isFinite(weiBig) ? Number((weiBig / WEI_PER_ETH).toFixed(8)) : null;
      const gasLimit = tx.gas ? Number.parseInt(tx.gas, 16) : null;
      const gasUsed = receipt?.gasUsed ? Number.parseInt(receipt.gasUsed, 16) : null;
      const gasPriceWeiHex = receipt?.effectiveGasPrice || tx.gasPrice || null;
      const gasPriceWei = gasPriceWeiHex ? Number(BigInt(gasPriceWeiHex)) : null;
      const gasPriceGwei =
        gasPriceWei !== null && Number.isFinite(gasPriceWei)
          ? Number((gasPriceWei / 1e9).toFixed(4))
          : null;
      const transactionFeeEth =
        gasUsed !== null &&
        Number.isFinite(gasUsed) &&
        gasPriceWei !== null &&
        Number.isFinite(gasPriceWei)
          ? Number(((gasUsed * gasPriceWei) / WEI_PER_ETH).toFixed(8))
          : null;
      const status =
        receipt?.status === '0x0'
          ? 'failed'
          : receipt?.status === '0x1' || blockNumber
            ? 'confirmed'
            : 'unavailable';

      return {
        available: true,
        provider: 'alchemy',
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
  } catch (err) {
    return {
      available: false,
      reason: `Blockchain provider lookup unavailable: ${err.message}`,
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
};
