import {
  AnalysisHistoryItem,
  DashboardMetrics,
  NetworkGraphEdge,
  NetworkGraphNode,
  ReportRecord,
  TimelinePoint,
  TransactionRecord,
  WalletAnalysisResult,
} from '@/types/wallet';

export const DEMO_BANNER_TEXT =
  'DEMO DATA — This result is illustrative and is not a live blockchain analysis.';

export const PRIMARY_DEMO_WALLET = '0x7a3d91b4c2e8f0519a6d33b8472e1c4095f1e28a';
export const SECONDARY_DEMO_WALLET = '0x4b92c810e7d1a5532c90f61238a4b7c9d01e345f';
export const LOW_RISK_DEMO_WALLET = '0x1f8e7d6c5b4a392817263544536271809abcdef1';

function buildDerivedGraph(
  mainWallet: string,
  transactions: TransactionRecord[]
): { nodes: NetworkGraphNode[]; edges: NetworkGraphEdge[] } {
  const mainLower = mainWallet.toLowerCase();
  const cpMap = new Map<
    string,
    {
      address: string;
      inCount: number;
      outCount: number;
      totalVol: number;
      flagged: boolean;
      label?: string;
    }
  >();

  let totalMainVol = 0;

  for (const tx of transactions) {
    totalMainVol += tx.valueEth;
    const isIncoming = tx.direction === 'incoming';
    const counterparty = (isIncoming ? tx.from : tx.to).toLowerCase();
    const existing = cpMap.get(counterparty) ?? {
      address: isIncoming ? tx.from : tx.to,
      inCount: 0,
      outCount: 0,
      totalVol: 0,
      flagged: Boolean(tx.flaggedCounterparty),
      label: tx.counterpartyLabel,
    };

    if (isIncoming) {
      existing.inCount += 1;
    } else {
      existing.outCount += 1;
    }
    existing.totalVol += tx.valueEth;
    if (tx.flaggedCounterparty) existing.flagged = true;
    if (tx.counterpartyLabel && !existing.label) existing.label = tx.counterpartyLabel;

    cpMap.set(counterparty, existing);
  }

  const nodes: NetworkGraphNode[] = [
    {
      id: mainLower,
      label: `${mainWallet.slice(0, 6)}...${mainWallet.slice(-4)} (Target)`,
      role: 'analyzed',
      txCount: transactions.length,
      totalVolumeEth: Number(totalMainVol.toFixed(4)),
    },
  ];

  const edges: NetworkGraphEdge[] = [];

  for (const [cpKey, cp] of cpMap.entries()) {
    nodes.push({
      id: cpKey,
      label: cp.label
        ? `${cp.label} (${cp.address.slice(0, 6)}...${cp.address.slice(-4)})`
        : `${cp.address.slice(0, 6)}...${cp.address.slice(-4)}`,
      role: cp.flagged ? 'flagged' : 'ordinary',
      txCount: cp.inCount + cp.outCount,
      totalVolumeEth: Number(cp.totalVol.toFixed(4)),
      riskTag: cp.flagged ? 'Illustrative Flagged Entity' : undefined,
    });

    if (cp.inCount > 0 && cp.outCount > 0) {
      edges.push({
        id: `${cpKey}->${mainLower}-bi`,
        source: cpKey,
        target: mainLower,
        direction: 'bidirectional',
        txCount: cp.inCount + cp.outCount,
        totalVolumeEth: Number(cp.totalVol.toFixed(4)),
      });
    } else if (cp.inCount > 0) {
      edges.push({
        id: `${cpKey}->${mainLower}`,
        source: cpKey,
        target: mainLower,
        direction: 'incoming',
        txCount: cp.inCount,
        totalVolumeEth: Number(cp.totalVol.toFixed(4)),
      });
    } else {
      edges.push({
        id: `${mainLower}->${cpKey}`,
        source: mainLower,
        target: cpKey,
        direction: 'outgoing',
        txCount: cp.outCount,
        totalVolumeEth: Number(cp.totalVol.toFixed(4)),
      });
    }
  }

  return { nodes, edges };
}

function buildTimeline(transactions: TransactionRecord[]): TimelinePoint[] {
  const byDay = new Map<string, TimelinePoint>();

  const sorted = [...transactions].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );

  for (const tx of sorted) {
    const day = tx.timestamp.slice(0, 10);
    const pt = byDay.get(day) ?? {
      date: day,
      txCount: 0,
      volumeEth: 0,
      incomingCount: 0,
      outgoingCount: 0,
      incomingEth: 0,
      outgoingEth: 0,
    };
    pt.txCount += 1;
    pt.volumeEth = Number((pt.volumeEth + tx.valueEth).toFixed(4));
    if (tx.direction === 'incoming') {
      pt.incomingCount += 1;
      pt.incomingEth = Number((pt.incomingEth + tx.valueEth).toFixed(4));
    } else {
      pt.outgoingCount += 1;
      pt.outgoingEth = Number((pt.outgoingEth + tx.valueEth).toFixed(4));
    }
    byDay.set(day, pt);
  }

  return Array.from(byDay.values());
}

const primaryTransactions: TransactionRecord[] = [
  {
    hash: '0x91a4f38d1c2e7b9055a2d4c81e04b77c89103f12e84a90b7d112a5c8f32e1001',
    timestamp: '2026-11-18T09:14:22Z',
    from: '0x3c91a8b7d4e2100f9821a77c45e012b9a4f83310',
    to: PRIMARY_DEMO_WALLET,
    valueEth: 14.5,
    direction: 'incoming',
    blockNumber: 21245102,
    status: 'confirmed',
    counterpartyLabel: 'Bridge Pool',
  },
  {
    hash: '0x91a4f38d1c2e7b9055a2d4c81e04b77c89103f12e84a90b7d112a5c8f32e1002',
    timestamp: '2026-11-18T09:17:05Z',
    from: PRIMARY_DEMO_WALLET,
    to: '0x88f2d10a44b92c7e13d090a11b22c33d44e55f66',
    valueEth: 14.35,
    direction: 'outgoing',
    blockNumber: 21245115,
    status: 'confirmed',
    counterpartyLabel: 'Flagged Relay',
    flaggedCounterparty: true,
  },
  {
    hash: '0x91a4f38d1c2e7b9055a2d4c81e04b77c89103f12e84a90b7d112a5c8f32e1003',
    timestamp: '2026-11-20T14:02:41Z',
    from: '0x5a12b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4',
    to: PRIMARY_DEMO_WALLET,
    valueEth: 8.2,
    direction: 'incoming',
    blockNumber: 21261400,
    status: 'confirmed',
  },
  {
    hash: '0x91a4f38d1c2e7b9055a2d4c81e04b77c89103f12e84a90b7d112a5c8f32e1004',
    timestamp: '2026-11-20T14:06:18Z',
    from: PRIMARY_DEMO_WALLET,
    to: '0x88f2d10a44b92c7e13d090a11b22c33d44e55f66',
    valueEth: 4.05,
    direction: 'outgoing',
    blockNumber: 21261418,
    status: 'confirmed',
    counterpartyLabel: 'Flagged Relay',
    flaggedCounterparty: true,
  },
  {
    hash: '0x91a4f38d1c2e7b9055a2d4c81e04b77c89103f12e84a90b7d112a5c8f32e1005',
    timestamp: '2026-11-20T14:09:50Z',
    from: PRIMARY_DEMO_WALLET,
    to: '0xd411c9e822b3a4f50192837465aabbccddeeff01',
    valueEth: 4.1,
    direction: 'outgoing',
    blockNumber: 21261436,
    status: 'confirmed',
    counterpartyLabel: 'Fresh Wallet B',
  },
  {
    hash: '0x91a4f38d1c2e7b9055a2d4c81e04b77c89103f12e84a90b7d112a5c8f32e1006',
    timestamp: '2026-11-23T22:41:12Z',
    from: '0x6b22e910f4c3d821a7b6c5d4e3f2a1b0c9d8e7f6',
    to: PRIMARY_DEMO_WALLET,
    valueEth: 21.0,
    direction: 'incoming',
    blockNumber: 21285910,
    status: 'confirmed',
    counterpartyLabel: 'DEX Router',
  },
  {
    hash: '0x91a4f38d1c2e7b9055a2d4c81e04b77c89103f12e84a90b7d112a5c8f32e1007',
    timestamp: '2026-11-23T22:43:01Z',
    from: PRIMARY_DEMO_WALLET,
    to: '0xaa99bb88cc77dd66ee55ff4433221100aabbccdd',
    valueEth: 10.4,
    direction: 'outgoing',
    blockNumber: 21285919,
    status: 'confirmed',
    counterpartyLabel: 'Mixer Contract',
    flaggedCounterparty: true,
  },
  {
    hash: '0x91a4f38d1c2e7b9055a2d4c81e04b77c89103f12e84a90b7d112a5c8f32e1008',
    timestamp: '2026-11-23T22:44:19Z',
    from: PRIMARY_DEMO_WALLET,
    to: '0xd411c9e822b3a4f50192837465aabbccddeeff01',
    valueEth: 10.45,
    direction: 'outgoing',
    blockNumber: 21285925,
    status: 'confirmed',
    counterpartyLabel: 'Fresh Wallet B',
  },
  {
    hash: '0x91a4f38d1c2e7b9055a2d4c81e04b77c89103f12e84a90b7d112a5c8f32e1009',
    timestamp: '2026-11-26T03:12:08Z',
    from: '0x1234567890abcdef1234567890abcdef12345678',
    to: PRIMARY_DEMO_WALLET,
    valueEth: 2.75,
    direction: 'incoming',
    blockNumber: 21303100,
    status: 'confirmed',
  },
  {
    hash: '0x91a4f38d1c2e7b9055a2d4c81e04b77c89103f12e84a90b7d112a5c8f32e1010',
    timestamp: '2026-11-26T03:15:40Z',
    from: PRIMARY_DEMO_WALLET,
    to: '0x7777111122223333444455556666777788889999',
    valueEth: 2.6,
    direction: 'outgoing',
    blockNumber: 21303118,
    status: 'failed',
  },
  {
    hash: '0x91a4f38d1c2e7b9055a2d4c81e04b77c89103f12e84a90b7d112a5c8f32e1011',
    timestamp: '2026-11-26T03:16:12Z',
    from: PRIMARY_DEMO_WALLET,
    to: '0x7777111122223333444455556666777788889999',
    valueEth: 2.6,
    direction: 'outgoing',
    blockNumber: 21303121,
    status: 'confirmed',
  },
  {
    hash: '0x91a4f38d1c2e7b9055a2d4c81e04b77c89103f12e84a90b7d112a5c8f32e1012',
    timestamp: '2026-11-29T18:55:03Z',
    from: '0x3c91a8b7d4e2100f9821a77c45e012b9a4f83310',
    to: PRIMARY_DEMO_WALLET,
    valueEth: 5.15,
    direction: 'incoming',
    blockNumber: 21329440,
    status: 'confirmed',
    counterpartyLabel: 'Bridge Pool',
  },
];

const secondaryTransactions: TransactionRecord[] = [
  {
    hash: '0x4b01a11c22d33e44f55006611772288339944aa55bb66cc77dd88ee99ff00112',
    timestamp: '2026-11-12T11:20:00Z',
    from: '0x21a1b2c3d4e5f60718293a4b5c6d7e8f90123456',
    to: SECONDARY_DEMO_WALLET,
    valueEth: 6.4,
    direction: 'incoming',
    blockNumber: 21198200,
    status: 'confirmed',
    counterpartyLabel: 'CEX Hot Wallet',
  },
  {
    hash: '0x4b01a11c22d33e44f55006611772288339944aa55bb66cc77dd88ee99ff00113',
    timestamp: '2026-11-14T16:45:12Z',
    from: SECONDARY_DEMO_WALLET,
    to: '0x6b22e910f4c3d821a7b6c5d4e3f2a1b0c9d8e7f6',
    valueEth: 3.1,
    direction: 'outgoing',
    blockNumber: 21213840,
    status: 'confirmed',
    counterpartyLabel: 'DEX Router',
  },
  {
    hash: '0x4b01a11c22d33e44f55006611772288339944aa55bb66cc77dd88ee99ff00114',
    timestamp: '2026-11-19T08:11:30Z',
    from: SECONDARY_DEMO_WALLET,
    to: '0x99e8d7c6b5a49382716059483726150493827160',
    valueEth: 2.25,
    direction: 'outgoing',
    blockNumber: 21250211,
    status: 'confirmed',
    counterpartyLabel: 'Staking Contract',
  },
  {
    hash: '0x4b01a11c22d33e44f55006611772288339944aa55bb66cc77dd88ee99ff00115',
    timestamp: '2026-11-24T19:05:44Z',
    from: '0x88f2d10a44b92c7e13d090a11b22c33d44e55f66',
    to: SECONDARY_DEMO_WALLET,
    valueEth: 1.8,
    direction: 'incoming',
    blockNumber: 21291502,
    status: 'confirmed',
    counterpartyLabel: 'Indirect Relay',
    flaggedCounterparty: true,
  },
  {
    hash: '0x4b01a11c22d33e44f55006611772288339944aa55bb66cc77dd88ee99ff00116',
    timestamp: '2026-11-27T12:30:10Z',
    from: SECONDARY_DEMO_WALLET,
    to: '0x21a1b2c3d4e5f60718293a4b5c6d7e8f90123456',
    valueEth: 2.1,
    direction: 'outgoing',
    blockNumber: 21312800,
    status: 'confirmed',
    counterpartyLabel: 'CEX Hot Wallet',
  },
];

const lowRiskTransactions: TransactionRecord[] = [
  {
    hash: '0x1f00e11d22c33b44a5599668877554433221100ffeeddccbbaa9988776655441',
    timestamp: '2026-11-05T10:00:00Z',
    from: '0x21a1b2c3d4e5f60718293a4b5c6d7e8f90123456',
    to: LOW_RISK_DEMO_WALLET,
    valueEth: 1.5,
    direction: 'incoming',
    blockNumber: 21145000,
    status: 'confirmed',
    counterpartyLabel: 'Exchange Withdraw',
  },
  {
    hash: '0x1f00e11d22c33b44a5599668877554433221100ffeeddccbbaa9988776655442',
    timestamp: '2026-11-12T15:24:19Z',
    from: LOW_RISK_DEMO_WALLET,
    to: '0x99e8d7c6b5a49382716059483726150493827160',
    valueEth: 0.75,
    direction: 'outgoing',
    blockNumber: 21199120,
    status: 'confirmed',
    counterpartyLabel: 'Staking Pool',
  },
  {
    hash: '0x1f00e11d22c33b44a5599668877554433221100ffeeddccbbaa9988776655443',
    timestamp: '2026-11-21T17:45:00Z',
    from: LOW_RISK_DEMO_WALLET,
    to: '0x3344556677889900aabbccddeeff112233445566',
    valueEth: 0.22,
    direction: 'outgoing',
    blockNumber: 21270344,
    status: 'confirmed',
    counterpartyLabel: 'ENS Registrar',
  },
  {
    hash: '0x1f00e11d22c33b44a5599668877554433221100ffeeddccbbaa9988776655444',
    timestamp: '2026-11-28T09:10:05Z',
    from: '0x21a1b2c3d4e5f60718293a4b5c6d7e8f90123456',
    to: LOW_RISK_DEMO_WALLET,
    valueEth: 0.95,
    direction: 'incoming',
    blockNumber: 21321009,
    status: 'confirmed',
    counterpartyLabel: 'Exchange Withdraw',
  },
];

function computeStats(transactions: TransactionRecord[]) {
  const incoming = transactions.filter((t) => t.direction === 'incoming');
  const outgoing = transactions.filter((t) => t.direction === 'outgoing');
  const inVol = incoming.reduce((acc, t) => acc + t.valueEth, 0);
  const outVol = outgoing.reduce((acc, t) => acc + t.valueEth, 0);
  const counterparties = new Set(
    transactions.map((t) => (t.direction === 'incoming' ? t.from : t.to).toLowerCase())
  );
  return {
    totalIncomingTx: incoming.length,
    totalOutgoingTx: outgoing.length,
    totalIncomingValueEth: Number(inVol.toFixed(4)),
    totalOutgoingValueEth: Number(outVol.toFixed(4)),
    averageTxValueEth: Number(((inVol + outVol) / Math.max(1, transactions.length)).toFixed(4)),
    uniqueCounterparties: counterparties.size,
  };
}

export const DEMO_ANALYSES: Record<string, WalletAnalysisResult> = {
  [PRIMARY_DEMO_WALLET.toLowerCase()]: {
    analysisId: 'demo-anl-001',
    walletAddress: PRIMARY_DEMO_WALLET,
    chain: 'ethereum',
    dataSource: 'demo',
    analyzedAt: '2026-12-01T10:15:00Z',
    firstTransactionDate: primaryTransactions[0].timestamp,
    lastTransactionDate: primaryTransactions[primaryTransactions.length - 1].timestamp,
    totalTransactions: primaryTransactions.length,
    uniqueCounterparties: computeStats(primaryTransactions).uniqueCounterparties,
    riskScore: 76,
    riskCategory: 'High',
    modelConfidence: null,
    modelVersion: 'Illustrative Heuristic & ML Demo Profile',
    summaryNote:
      'Illustrative analysis indicates elevated potential risk driven by rapid pass-through outflows shortly after deposits and interactions with two flagged counterparties in the sample dataset.',
    insights: [
      {
        id: 'ins-1',
        title: 'Rapid Movement of Funds (Pass-Through Pattern)',
        severity: 'high',
        description:
          'Incoming deposits were forwarded to external addresses within 2 to 4 minutes, leaving minimal resting balance.',
        evidence:
          '14.50 ETH received (tx 0x91a4...1001) followed 2m43s later by 14.35 ETH outgoing (tx 0x91a4...1002); 21.00 ETH received (tx 0x91a4...1006) split within 3m07s across two outgoing transfers.',
        observedPeriod: 'Nov 18 – Nov 23, 2026',
      },
      {
        id: 'ins-2',
        title: 'Connections to Flagged Counterparties',
        severity: 'critical',
        description:
          'Direct outgoing value transfers observed toward addresses carrying illustrative risk labels in the reference watchlist.',
        evidence:
          '3 outgoing transactions totaling 28.80 ETH sent to Flagged Relay (0x88f2...5f66) and Mixer Contract (0xaa99...ccdd).',
        observedPeriod: 'Nov 18 – Nov 23, 2026',
      },
      {
        id: 'ins-3',
        title: 'Bursty Off-Peak Transaction Timing',
        severity: 'medium',
        description:
          'Clustered multi-hop transfers occurred in tight block windows during late-night UTC hours, including a retry after a failed transfer.',
        evidence:
          '3 transfers executed within 4 minutes on Nov 26 (03:12–03:16 UTC) across blocks 21303100–21303121.',
        observedPeriod: 'Nov 26, 2026',
      },
    ],
    statistics: computeStats(primaryTransactions),
    timeline: buildTimeline(primaryTransactions),
    transactions: primaryTransactions,
    networkGraph: buildDerivedGraph(PRIMARY_DEMO_WALLET, primaryTransactions),
    riskBreakdown: [
      {
        factor: 'Transaction Frequency & Burstiness',
        category: 'Temporal Behavior',
        observation: 'Short inter-transaction intervals (2–4 min pass-through)',
        status: 'high_attention',
        explanation:
          'Multiple incoming-to-outgoing pairs occurred within a few blocks, which is characteristic of automated forwarding or layering behavior.',
      },
      {
        factor: 'Transaction Volume Patterns',
        category: 'Value Flow',
        observation: '98.4% net outflow ratio on major deposits',
        status: 'elevated',
        explanation:
          'Large inflows were nearly fully depleted immediately after receipt rather than held or used in routine contract interactions.',
      },
      {
        factor: 'Counterparty Diversity',
        category: 'Graph Topology',
        observation: '7 unique addresses across 12 transfers',
        status: 'normal',
        explanation:
          'Counterparty count is moderate, though repeated routing to specific relay addresses concentrates flow.',
      },
      {
        factor: 'Transaction Timing',
        category: 'Activity Window',
        observation: 'Clustered UTC activity bursts (03:12 and 22:41 UTC)',
        status: 'elevated',
        explanation:
          'Tightly grouped execution timestamps suggest scripted or coordinated dispatch windows.',
      },
      {
        factor: 'Network Relationships',
        category: 'Entity Exposure',
        observation: '2 direct counterparties with illustrative risk labels',
        status: 'high_attention',
        explanation:
          'Exposure to flagged relay/mixer entities in the sample graph is a primary driver of this illustrative High Potential Risk classification.',
      },
    ],
  },

  [SECONDARY_DEMO_WALLET.toLowerCase()]: {
    analysisId: 'demo-anl-002',
    walletAddress: SECONDARY_DEMO_WALLET,
    chain: 'ethereum',
    dataSource: 'demo',
    analyzedAt: '2026-11-30T16:40:00Z',
    firstTransactionDate: secondaryTransactions[0].timestamp,
    lastTransactionDate: secondaryTransactions[secondaryTransactions.length - 1].timestamp,
    totalTransactions: secondaryTransactions.length,
    uniqueCounterparties: computeStats(secondaryTransactions).uniqueCounterparties,
    riskScore: 44,
    riskCategory: 'Medium',
    modelConfidence: null,
    modelVersion: 'Illustrative Heuristic & ML Demo Profile',
    summaryNote:
      'Illustrative analysis indicates moderate potential risk: most activity reflects routine exchange and staking interactions, with one indirect incoming transfer from a flagged relay.',
    insights: [
      {
        id: 'ins-sec-1',
        title: 'Single Indirect Flagged Counterparty Exposure',
        severity: 'medium',
        description:
          'Received one incoming transfer from an address marked as an indirect relay in the illustrative reference set.',
        evidence:
          '1.80 ETH incoming transfer (tx 0x4b01...0115) from 0x88f2...5f66 on Nov 24, 2026.',
        observedPeriod: 'Nov 24, 2026',
      },
      {
        id: 'ins-sec-2',
        title: 'Standard DeFi & Staking Cadence',
        severity: 'low',
        description:
          'Remaining transfers interact with recognized exchange and staking endpoints over multi-day intervals.',
        evidence: '4 of 5 transfers span 15 days across CEX Hot Wallet, DEX Router, and Staking.',
        observedPeriod: 'Nov 12 – Nov 27, 2026',
      },
    ],
    statistics: computeStats(secondaryTransactions),
    timeline: buildTimeline(secondaryTransactions),
    transactions: secondaryTransactions,
    networkGraph: buildDerivedGraph(SECONDARY_DEMO_WALLET, secondaryTransactions),
    riskBreakdown: [
      {
        factor: 'Transaction Frequency & Burstiness',
        category: 'Temporal Behavior',
        observation: 'Multi-day intervals between transfers',
        status: 'normal',
        explanation: 'No rapid pass-through bursts observed in the sample window.',
      },
      {
        factor: 'Transaction Volume Patterns',
        category: 'Value Flow',
        observation: 'Balanced 1.8–6.4 ETH transfers',
        status: 'normal',
        explanation: 'Transfer sizes remain consistent across the observed period.',
      },
      {
        factor: 'Counterparty Diversity',
        category: 'Graph Topology',
        observation: '4 unique counterparties across 5 transfers',
        status: 'normal',
        explanation: 'Typical distribution across exchange and protocol addresses.',
      },
      {
        factor: 'Transaction Timing',
        category: 'Activity Window',
        observation: 'Spread across daytime/evening intervals',
        status: 'normal',
        explanation: 'No automated sub-minute batching observed.',
      },
      {
        factor: 'Network Relationships',
        category: 'Entity Exposure',
        observation: '1 incoming transfer from an indirect flagged address',
        status: 'elevated',
        explanation:
          'Receiving funds from a flagged relay raises the illustrative score into the Medium tier.',
      },
    ],
  },

  [LOW_RISK_DEMO_WALLET.toLowerCase()]: {
    analysisId: 'demo-anl-003',
    walletAddress: LOW_RISK_DEMO_WALLET,
    chain: 'ethereum',
    dataSource: 'demo',
    analyzedAt: '2026-11-29T11:05:00Z',
    firstTransactionDate: lowRiskTransactions[0].timestamp,
    lastTransactionDate: lowRiskTransactions[lowRiskTransactions.length - 1].timestamp,
    totalTransactions: lowRiskTransactions.length,
    uniqueCounterparties: computeStats(lowRiskTransactions).uniqueCounterparties,
    riskScore: 14,
    riskCategory: 'Low',
    modelConfidence: null,
    modelVersion: 'Illustrative Heuristic & ML Demo Profile',
    summaryNote:
      'Illustrative analysis indicates low potential risk: steady transaction pacing, modest transfer sizes, and zero flagged counterparty interactions in the sample dataset.',
    insights: [
      {
        id: 'ins-low-1',
        title: 'Low-Anomaly Transaction Profile',
        severity: 'low',
        description:
          'Observed transfers follow regular intervals across standard exchange, staking, and naming service contracts.',
        evidence: '4 confirmed transfers over 23 days; 0 flagged counterparties.',
        observedPeriod: 'Nov 05 – Nov 28, 2026',
      },
    ],
    statistics: computeStats(lowRiskTransactions),
    timeline: buildTimeline(lowRiskTransactions),
    transactions: lowRiskTransactions,
    networkGraph: buildDerivedGraph(LOW_RISK_DEMO_WALLET, lowRiskTransactions),
    riskBreakdown: [
      {
        factor: 'Transaction Frequency & Burstiness',
        category: 'Temporal Behavior',
        observation: 'Weekly spacing between transactions',
        status: 'normal',
        explanation: 'Calm, human-paced transaction cadence.',
      },
      {
        factor: 'Transaction Volume Patterns',
        category: 'Value Flow',
        observation: 'Small, consistent transfers (0.22–1.50 ETH)',
        status: 'normal',
        explanation: 'No sudden high-value sweeps or anomalous spikes.',
      },
      {
        factor: 'Counterparty Diversity',
        category: 'Graph Topology',
        observation: '3 standard protocol/exchange counterparties',
        status: 'normal',
        explanation: 'All counterparties represent ordinary infrastructure endpoints.',
      },
      {
        factor: 'Transaction Timing',
        category: 'Activity Window',
        observation: 'Routine daytime UTC hours',
        status: 'normal',
        explanation: 'No clustered off-peak automation detected.',
      },
      {
        factor: 'Network Relationships',
        category: 'Entity Exposure',
        observation: '0 flagged counterparty connections',
        status: 'normal',
        explanation: 'No links to elevated-risk clusters in the illustrative dataset.',
      },
    ],
  },
};

export function createDemoResultForAddress(
  address: string,
  chain: WalletAnalysisResult['chain'] = 'ethereum'
): WalletAnalysisResult {
  const key = address.trim().toLowerCase();
  const exact = DEMO_ANALYSES[key];
  if (exact) {
    return { ...exact, chain };
  }

  // Deterministic mapping to an illustrative preview template bound to the requested address
  const hashByte = parseInt(key.slice(2, 4) || '2a', 16);
  const template =
    hashByte % 3 === 0
      ? DEMO_ANALYSES[PRIMARY_DEMO_WALLET.toLowerCase()]
      : hashByte % 3 === 1
        ? DEMO_ANALYSES[SECONDARY_DEMO_WALLET.toLowerCase()]
        : DEMO_ANALYSES[LOW_RISK_DEMO_WALLET.toLowerCase()];

  const mappedTransactions = template.transactions.map((tx) => ({
    ...tx,
    from:
      tx.direction === 'outgoing'
        ? address.trim()
        : tx.from,
    to:
      tx.direction === 'incoming'
        ? address.trim()
        : tx.to,
  }));

  return {
    ...template,
    analysisId: `demo-${key.slice(2, 10)}`,
    walletAddress: address.trim(),
    chain,
    analyzedAt: new Date().toISOString(),
    transactions: mappedTransactions,
    networkGraph: buildDerivedGraph(address.trim(), mappedTransactions),
    summaryNote: `${template.summaryNote} (Displayed using illustrative demo pattern because live backend API is not connected.)`,
  };
}

export const DEMO_HISTORY_ITEMS: AnalysisHistoryItem[] = [
  {
    analysisId: 'demo-anl-001',
    walletAddress: PRIMARY_DEMO_WALLET,
    chain: 'ethereum',
    riskScore: 76,
    riskCategory: 'High',
    analyzedAt: '2026-12-01T10:15:00Z',
    totalTransactions: 12,
    dataSource: 'demo',
  },
  {
    analysisId: 'demo-anl-002',
    walletAddress: SECONDARY_DEMO_WALLET,
    chain: 'ethereum',
    riskScore: 44,
    riskCategory: 'Medium',
    analyzedAt: '2026-11-30T16:40:00Z',
    totalTransactions: 5,
    dataSource: 'demo',
  },
  {
    analysisId: 'demo-anl-003',
    walletAddress: LOW_RISK_DEMO_WALLET,
    chain: 'ethereum',
    riskScore: 14,
    riskCategory: 'Low',
    analyzedAt: '2026-11-29T11:05:00Z',
    totalTransactions: 4,
    dataSource: 'demo',
  },
  {
    analysisId: 'demo-anl-004',
    walletAddress: '0x9b44c1d2e3f4a5b6c7d8e9f01122334455667788',
    chain: 'ethereum',
    riskScore: 86,
    riskCategory: 'Critical',
    analyzedAt: '2026-11-28T09:20:00Z',
    totalTransactions: 29,
    dataSource: 'demo',
  },
  {
    analysisId: 'demo-anl-005',
    walletAddress: '0x2d77a8b9c0d1e2f3a4b5c6d7e8f90123456789ab',
    chain: 'ethereum',
    riskScore: 22,
    riskCategory: 'Low',
    analyzedAt: '2026-11-27T14:50:00Z',
    totalTransactions: 18,
    dataSource: 'demo',
  },
  {
    analysisId: 'demo-anl-006',
    walletAddress: '0x6e11f2a3b4c5d6e7f8091a2b3c4d5e6f708192a3',
    chain: 'ethereum',
    riskScore: 63,
    riskCategory: 'High',
    analyzedAt: '2026-11-25T20:10:00Z',
    totalTransactions: 41,
    dataSource: 'demo',
  },
];

export const DEMO_DASHBOARD_METRICS: DashboardMetrics = {
  totalWalletsAnalyzed: 128,
  highRiskWallets: 29,
  suspiciousTransactions: 184,
  totalAnalyses: 164,
  riskDistribution: [
    { name: 'Low', value: 64, color: '#22C55E' },
    { name: 'Medium', value: 35, color: '#F59E0B' },
    { name: 'High', value: 21, color: '#F97316' },
    { name: 'Critical', value: 8, color: '#EF4444' },
  ],
  activityTrend: [
    { date: 'Nov 25', totalAnalyses: 14, flaggedIndicators: 4 },
    { date: 'Nov 26', totalAnalyses: 19, flaggedIndicators: 6 },
    { date: 'Nov 27', totalAnalyses: 17, flaggedIndicators: 3 },
    { date: 'Nov 28', totalAnalyses: 24, flaggedIndicators: 8 },
    { date: 'Nov 29', totalAnalyses: 21, flaggedIndicators: 5 },
    { date: 'Nov 30', totalAnalyses: 28, flaggedIndicators: 9 },
    { date: 'Dec 01', totalAnalyses: 31, flaggedIndicators: 7 },
  ],
  volumeByDay: [
    { day: 'Nov 25', volumeEth: 84.2, txCount: 28 },
    { day: 'Nov 26', volumeEth: 112.6, txCount: 41 },
    { day: 'Nov 27', volumeEth: 67.4, txCount: 22 },
    { day: 'Nov 28', volumeEth: 149.8, txCount: 53 },
    { day: 'Nov 29', volumeEth: 95.1, txCount: 31 },
    { day: 'Nov 30', volumeEth: 128.5, txCount: 46 },
    { day: 'Dec 01', volumeEth: 118.0, txCount: 39 },
  ],
  incomingVsOutgoing: (() => {
    const byDate = new Map<
      string,
      { date: string; incomingTx: number; outgoingTx: number; incomingEth: number; outgoingEth: number }
    >();
    for (const analysis of Object.values(DEMO_ANALYSES)) {
      for (const pt of analysis.timeline) {
        const current = byDate.get(pt.date) ?? {
          date: pt.date,
          incomingTx: 0,
          outgoingTx: 0,
          incomingEth: 0,
          outgoingEth: 0,
        };
        current.incomingTx += pt.incomingCount;
        current.outgoingTx += pt.outgoingCount;
        current.incomingEth = Number((current.incomingEth + pt.incomingEth).toFixed(4));
        current.outgoingEth = Number((current.outgoingEth + pt.outgoingEth).toFixed(4));
        byDate.set(pt.date, current);
      }
    }
    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  })(),
  dataSource: 'demo',
};

export const DEMO_REPORTS: ReportRecord[] = DEMO_HISTORY_ITEMS.slice(0, 4).map((item, idx) => ({
  reportId: `rep-00${idx + 1}`,
  analysisId: item.analysisId,
  reportName: `Risk Assessment — ${item.walletAddress.slice(0, 8)}...${item.walletAddress.slice(-4)}`,
  walletAddress: item.walletAddress,
  chain: item.chain,
  analyzedAt: item.analyzedAt,
  riskScore: item.riskScore,
  riskCategory: item.riskCategory,
  dataSource: 'demo',
}));
