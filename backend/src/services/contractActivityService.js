const crypto = require('crypto');
const { fetchWalletTransactionsDetailed } = require('./blockchainService');

function makeActivityFinding({
  seed,
  activityName,
  txHash = null,
  timestamp = null,
  involvedWalletAddress = null,
  transactionValue = null,
  asset = 'ETH',
  explanation,
  severity = 'Informational',
}) {
  const id = `act-${crypto.createHash('sha1').update(seed).digest('hex').slice(0, 12)}`;
  return {
    id,
    activityName,
    findingOrigin: 'On-Chain Behavioral Observation',
    transactionHash: txHash,
    timestamp,
    involvedWalletAddress,
    transactionValue,
    asset,
    explanation,
    severity,
  };
}

/**
 * Inspect recent on-chain interactions with the contract for unusual behavioral signals.
 * Never claims that unusual activity proves malicious intent.
 */
async function analyzeContractOnChainBehavior({ contractAddress, blockchain = 'ethereum', ownershipDetails = {} }) {
  let txResult;
  try {
    txResult = await fetchWalletTransactionsDetailed(contractAddress, blockchain, {
      includeTokenTransfers: true,
    });
  } catch (err) {
    return {
      activityAvailable: false,
      provider: null,
      totalObservedTx: 0,
      failedTxCount: 0,
      uniqueInteractors: 0,
      tokenTransferCount: 0,
      timeline: [],
      observations: [],
      statusNote: `On-chain transaction history could not be retrieved: ${err.message}`,
    };
  }

  const transactions = Array.isArray(txResult.transactions) ? txResult.transactions : [];
  const tokenTransfers = Array.isArray(txResult.tokenTransfers) ? txResult.tokenTransfers : [];
  const contractLower = contractAddress.toLowerCase();
  const observations = [];

  if (transactions.length === 0 && tokenTransfers.length === 0) {
    return {
      activityAvailable: true,
      provider: txResult.provider,
      totalObservedTx: 0,
      failedTxCount: 0,
      uniqueInteractors: 0,
      tokenTransferCount: 0,
      timeline: [],
      observations: [
        makeActivityFinding({
          seed: `no-activity:${contractLower}`,
          activityName: 'No Recent On-Chain Transactions Observed',
          explanation:
            'No recent normal transactions or ERC-20 transfers were returned in the queried history window.',
          severity: 'Informational',
        }),
      ],
      statusNote: 'Contract has 0 recent normal or ERC-20 transfers in the queried provider window.',
    };
  }

  const sorted = [...transactions].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );

  const interactors = new Map();
  let failedCount = 0;
  let totalIncomingEth = 0;
  let totalOutgoingEth = 0;
  let maxTx = null;

  const ownerLower = ownershipDetails.ownerAddress ? ownershipDetails.ownerAddress.toLowerCase() : null;
  const adminLower = ownershipDetails.proxyAdminAddress
    ? ownershipDetails.proxyAdminAddress.toLowerCase()
    : null;
  let privilegedTxCount = 0;
  let latestPrivilegedTx = null;

  for (const tx of sorted) {
    const val = Number(tx.valueEth) || 0;
    if (tx.status === 'failed') failedCount += 1;
    if (tx.direction === 'incoming') totalIncomingEth += val;
    else totalOutgoingEth += val;

    if (!maxTx || val > (Number(maxTx.valueEth) || 0)) {
      maxTx = tx;
    }

    const cp = (tx.direction === 'incoming' ? tx.from : tx.to || '').toLowerCase();
    if (cp && cp !== contractLower) {
      interactors.set(cp, (interactors.get(cp) || 0) + 1);
    }

    const fromLower = (tx.from || '').toLowerCase();
    if ((ownerLower && fromLower === ownerLower) || (adminLower && fromLower === adminLower)) {
      privilegedTxCount += 1;
      latestPrivilegedTx = tx;
    }
  }

  const firstMs = sorted.length > 0 ? new Date(sorted[0].timestamp).getTime() : Date.now();
  const lastMs = sorted.length > 0 ? new Date(sorted[sorted.length - 1].timestamp).getTime() : Date.now();
  const spanDays = Math.max(1, (lastMs - firstMs) / (1000 * 60 * 60 * 24));
  const txPerDay = Number((transactions.length / spanDays).toFixed(2));

  // 1. High transaction frequency burst
  if (txPerDay >= 25 && transactions.length >= 20) {
    const latest = sorted[sorted.length - 1];
    observations.push(
      makeActivityFinding({
        seed: `high-freq:${contractLower}`,
        activityName: 'High-Frequency Contract Interaction Burst',
        txHash: latest?.hash || null,
        timestamp: latest?.timestamp || null,
        involvedWalletAddress: latest?.from || null,
        transactionValue: latest?.valueEth ?? null,
        asset: 'ETH',
        explanation: `Observed ${txPerDay} transactions/day across ${transactions.length} transactions over ${spanDays.toFixed(1)} days. High frequency may reflect active protocol usage, bot arbitrage, or automated probing.`,
        severity: 'Low',
      })
    );
  }

  // 2. Large-value ETH transfer
  const avgVal = transactions.length > 0 ? (totalIncomingEth + totalOutgoingEth) / transactions.length : 0;
  if (maxTx && Number(maxTx.valueEth) >= 10 && (avgVal === 0 || Number(maxTx.valueEth) >= avgVal * 5)) {
    observations.push(
      makeActivityFinding({
        seed: `large-tx:${maxTx.hash}`,
        activityName: 'Large-Value Native Transfer Observed',
        txHash: maxTx.hash,
        timestamp: maxTx.timestamp,
        involvedWalletAddress: maxTx.direction === 'incoming' ? maxTx.from : maxTx.to,
        transactionValue: Number(maxTx.valueEth),
        asset: 'ETH',
        explanation: `Transfer of ${maxTx.valueEth} ETH is significantly higher than the observed average (${avgVal.toFixed(4)} ETH). Large transfers require context (treasury rebalance, liquidity provision, or withdrawal).`,
        severity: Number(maxTx.valueEth) >= 100 ? 'Medium' : 'Low',
      })
    );
  }

  // 3. Repeated failed transactions
  const failedRatio = transactions.length > 0 ? failedCount / transactions.length : 0;
  if (failedCount >= 5 && failedRatio >= 0.2) {
    const lastFailed = [...sorted].reverse().find((t) => t.status === 'failed');
    observations.push(
      makeActivityFinding({
        seed: `failed-txs:${contractLower}`,
        activityName: 'Elevated Failed Transaction Ratio',
        txHash: lastFailed?.hash || null,
        timestamp: lastFailed?.timestamp || null,
        involvedWalletAddress: lastFailed?.from || null,
        transactionValue: lastFailed?.valueEth ?? null,
        asset: 'ETH',
        explanation: `${failedCount} of ${transactions.length} observed transactions (${(failedRatio * 100).toFixed(1)}%) reverted or failed. Repeated reverts can indicate contested state, revert-based probing, or misconfigured integrations.`,
        severity: failedRatio >= 0.45 ? 'Medium' : 'Low',
      })
    );
  }

  // 4. Sudden balance drain / net outflow skew
  if (totalOutgoingEth > 5 && totalOutgoingEth > totalIncomingEth * 2.5 && sorted.length >= 4) {
    const lastOut = [...sorted].reverse().find((t) => t.direction === 'outgoing');
    observations.push(
      makeActivityFinding({
        seed: `outflow-skew:${contractLower}`,
        activityName: 'Net Outgoing Balance Drain / Outflow Concentration',
        txHash: lastOut?.hash || null,
        timestamp: lastOut?.timestamp || null,
        involvedWalletAddress: lastOut?.to || null,
        transactionValue: Number(totalOutgoingEth.toFixed(4)),
        asset: 'ETH',
        explanation: `Observed outgoing ETH (${totalOutgoingEth.toFixed(4)} ETH) exceeds observed incoming ETH (${totalIncomingEth.toFixed(4)} ETH) by >2.5x in the queried window.`,
        severity: 'Medium',
      })
    );
  }

  // 5. High concentration of interactions from single caller
  let topCaller = null;
  let topCallerCount = 0;
  for (const [addr, cnt] of interactors.entries()) {
    if (cnt > topCallerCount) {
      topCallerCount = cnt;
      topCaller = addr;
    }
  }
  if (transactions.length >= 10 && topCaller && topCallerCount / transactions.length >= 0.7) {
    const sampleTx = sorted.find((t) => (t.from || '').toLowerCase() === topCaller);
    observations.push(
      makeActivityFinding({
        seed: `caller-conc:${topCaller}`,
        activityName: 'High Caller / Counterparty Concentration',
        txHash: sampleTx?.hash || null,
        timestamp: sampleTx?.timestamp || null,
        involvedWalletAddress: topCaller,
        transactionValue: sampleTx?.valueEth ?? null,
        asset: 'ETH',
        explanation: `Single address ${topCaller} accounts for ${topCallerCount} of ${transactions.length} interactions (${((topCallerCount / transactions.length) * 100).toFixed(1)}%).`,
        severity: 'Informational',
      })
    );
  }

  // 6. Privileged / admin address activity
  if (privilegedTxCount > 0 && latestPrivilegedTx) {
    observations.push(
      makeActivityFinding({
        seed: `privileged-act:${latestPrivilegedTx.hash}`,
        activityName: 'Privileged Owner / Proxy Admin Activity Observed',
        txHash: latestPrivilegedTx.hash,
        timestamp: latestPrivilegedTx.timestamp,
        involvedWalletAddress: latestPrivilegedTx.from,
        transactionValue: latestPrivilegedTx.valueEth,
        asset: 'ETH',
        explanation: `Detected ${privilegedTxCount} transaction(s) initiated by the detected owner or proxy admin address. Administrative calls should be verified for expected governance actions.`,
        severity: 'Informational',
      })
    );
  }

  // 7. Unusual ERC-20 token transfer bursts
  if (tokenTransfers.length >= 40) {
    const latestTok = tokenTransfers[0];
    observations.push(
      makeActivityFinding({
        seed: `token-burst:${contractLower}`,
        activityName: 'High ERC-20 Token Transfer Activity',
        txHash: latestTok?.hash || null,
        timestamp: latestTok?.timestamp || null,
        involvedWalletAddress: latestTok?.from || null,
        transactionValue: latestTok?.tokenValue ?? null,
        asset: latestTok?.tokenSymbol || 'ERC20',
        explanation: `${tokenTransfers.length} ERC-20 token transfers involving this contract were recorded in the recent window.`,
        severity: 'Informational',
      })
    );
  }

  // Build daily timeline for frontend visualization
  const timelineMap = new Map();
  for (const tx of sorted) {
    const day = String(tx.timestamp).slice(0, 10);
    const entry = timelineMap.get(day) || {
      date: day,
      txCount: 0,
      failedCount: 0,
      volumeEth: 0,
    };
    entry.txCount += 1;
    if (tx.status === 'failed') entry.failedCount += 1;
    entry.volumeEth = Number((entry.volumeEth + (Number(tx.valueEth) || 0)).toFixed(6));
    timelineMap.set(day, entry);
  }

  return {
    activityAvailable: true,
    provider: txResult.provider,
    totalObservedTx: transactions.length,
    failedTxCount: failedCount,
    uniqueInteractors: interactors.size,
    tokenTransferCount: tokenTransfers.length,
    timeline: Array.from(timelineMap.values()),
    observations,
    statusNote: `Inspected ${transactions.length} normal transaction(s) and ${tokenTransfers.length} ERC-20 transfer(s) via ${txResult.provider}. Behavioral patterns are observational and do not prove malicious intent.`,
  };
}

module.exports = {
  analyzeContractOnChainBehavior,
};
