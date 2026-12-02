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
  const timestamp = Number.isNaN(tsSeconds)
    ? new Date().toISOString()
    : new Date(tsSeconds * 1000).toISOString();

  return {
    hash: tx.hash,
    timestamp,
    from,
    to,
    valueEth: parseWeiToEth(tx.value),
    direction,
    blockNumber: Number.parseInt(tx.blockNumber, 10) || 0,
    status: tx.isError === '1' || tx.txreceipt_status === '0' ? 'failed' : 'confirmed',
  };
}

function normalizeAlchemyTransfer(transfer, direction) {
  const blockNum = transfer.blockNum
    ? Number.parseInt(transfer.blockNum, 16) || 0
    : 0;
  const timestamp =
    transfer.metadata?.blockTimestamp || new Date().toISOString();

  return {
    hash: transfer.hash,
    timestamp,
    from: (transfer.from || '').toLowerCase(),
    to: (transfer.to || '').toLowerCase(),
    valueEth: Number(Number(transfer.value || 0).toFixed(8)),
    direction,
    blockNumber: blockNum,
    status: 'confirmed',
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

module.exports = {
  fetchWalletTransactions,
  normalizeEtherscanTx,
  normalizeAlchemyTransfer,
  parseWeiToEth,
};
