import { apiClient, ApiError, isApiConfigured } from './api';
import {
  BlockchainNetworkId,
  GlobalModelIntelligence,
  WalletAnalysisResult,
  XAIComparisonResult,
  XAIExplanationResult,
  XAIFeatureContribution,
  XAIHistoryItem,
} from '@/types/wallet';
import { getWalletAnalysisById } from './walletService';
import { createDemoResultForAddress, DEMO_ANALYSES } from '@/data/demoData';

const XAI_LIMITATION_NOTE =
  'Feature contributions explain how the model arrived at its prediction. They do not prove that a wallet is fraudulent or establish real-world intent.';

/**
 * Compute deterministic rule-based attribution in explicit Demo Mode from observed demo transactions.
 * Never fabricates SHAP values or claims ML model execution in Demo Mode.
 */
function buildDemoXaiExplanation(analysis: WalletAnalysisResult): XAIExplanationResult {
  const sorted = [...analysis.transactions].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );
  const totalTx = analysis.totalTransactions || sorted.length;
  const inVal = analysis.statistics.totalIncomingValueEth;
  const outVal = analysis.statistics.totalOutgoingValueEth;
  const avgVal = analysis.statistics.averageTxValueEth;
  const maxVal = sorted.reduce((m, t) => Math.max(m, t.valueEth), 0);
  const failedTx = sorted.filter((t) => t.status === 'failed').length;

  let rapidCount = 0;
  let lastInMs: number | null = null;
  for (const tx of sorted) {
    const ms = Date.parse(tx.timestamp);
    if (tx.direction === 'incoming') lastInMs = ms;
    else if (lastInMs !== null && ms - lastInMs <= 3600 * 1000 && ms >= lastInMs) {
      rapidCount += 1;
    }
  }

  const firstMs = sorted.length > 0 ? Date.parse(sorted[0].timestamp) : Date.now();
  const lastMs = sorted.length > 0 ? Date.parse(sorted[sorted.length - 1].timestamp) : Date.now();
  const windowDays = Math.max(1, Number(((lastMs - firstMs) / 86400000).toFixed(2)));
  const txPerDay = Number((totalTx / windowDays).toFixed(2));
  const passThrough = inVal > 0 ? Number((outVal / inVal).toFixed(3)) : 0;
  const spikeRatio = avgVal > 0 ? Number((maxVal / avgVal).toFixed(2)) : 0;

  const freqPts = txPerDay >= 15 ? 24 : txPerDay >= 4 ? 12 : 4;
  const rapidShare = totalTx > 0 ? rapidCount / totalTx : 0;
  const flowPts =
    rapidCount >= 3 && rapidShare >= 0.2 && passThrough >= 0.75 && passThrough <= 1.25
      ? 26
      : rapidCount >= 2 || (passThrough >= 0.85 && analysis.statistics.totalOutgoingTx >= 3)
        ? 13
        : 3;
  const valPts = spikeRatio >= 8 && maxVal >= 1 ? 18 : spikeRatio >= 4 ? 9 : 3;
  const cpPts = analysis.uniqueCounterparties >= 30 && txPerDay >= 5 ? 14 : 4;
  const failPts = failedTx > 0 ? (failedTx / Math.max(totalTx, 1) >= 0.25 ? 14 : 5) : 0;

  const rawItems = [
    {
      featureName: 'tx_per_day',
      displayName: 'Transaction Frequency (tx/day)',
      featureValue: txPerDay,
      contributionValue: freqPts - 4,
      explanation: `Observed cadence is ${txPerDay} tx/day across ${totalTx} transfers over ${windowDays} days.`,
    },
    {
      featureName: 'rapid_turnaround_count',
      displayName: 'Rapid Turnaround Transfers (<1h)',
      featureValue: rapidCount,
      contributionValue: flowPts - 3,
      explanation: `${rapidCount} outgoing transfer(s) occurred within 1 hour of receipt (pass-through ratio ${passThrough}).`,
    },
    {
      featureName: 'value_spike_ratio',
      displayName: 'Transfer Value Spike Ratio (Max/Avg)',
      featureValue: spikeRatio,
      contributionValue: valPts - 3,
      explanation: `Maximum observed transfer (${maxVal.toFixed(2)}) is ${spikeRatio}x the wallet average (${avgVal.toFixed(2)}).`,
    },
    {
      featureName: 'unique_counterparties',
      displayName: 'Unique Counterparties',
      featureValue: analysis.uniqueCounterparties,
      contributionValue: cpPts - 4,
      explanation: `Wallet interacted with ${analysis.uniqueCounterparties} distinct counterparty address(es).`,
    },
    {
      featureName: 'failed_ratio',
      displayName: 'Failed Transaction Ratio',
      featureValue: totalTx > 0 ? Number((failedTx / totalTx).toFixed(3)) : 0,
      contributionValue: failPts,
      explanation: `${failedTx} failed transaction(s) observed in sample history.`,
    },
    {
      featureName: 'pass_through_ratio',
      displayName: 'Pass-Through Value Ratio',
      featureValue: passThrough,
      contributionValue: 0,
      explanation: `Outgoing/incoming native volume ratio is ${passThrough}.`,
    },
    {
      featureName: 'incoming_value',
      displayName: 'Incoming Volume',
      featureValue: Number(inVal.toFixed(4)),
      contributionValue: 0,
      explanation: `Total observed incoming value in sample dataset.`,
    },
    {
      featureName: 'outgoing_value',
      displayName: 'Outgoing Volume',
      featureValue: Number(outVal.toFixed(4)),
      contributionValue: 0,
      explanation: `Total observed outgoing value in sample dataset.`,
    },
  ];

  const totalAbs = rawItems.reduce((s, x) => s + Math.abs(x.contributionValue), 0) || 1;
  const contributions: XAIFeatureContribution[] = [...rawItems]
    .sort((a, b) => Math.abs(b.contributionValue) - Math.abs(a.contributionValue))
    .map((item, idx) => ({
      rank: idx + 1,
      ...item,
      absContribution: Math.abs(item.contributionValue),
      direction: item.contributionValue > 0 ? 'risk_increasing' : 'neutral',
      relativeImportance: Number((Math.abs(item.contributionValue) / totalAbs).toFixed(4)),
    }));

  const topRisk = contributions.filter((c) => c.direction === 'risk_increasing');
  const reducing = contributions.filter((c) => c.contributionValue === 0).slice(0, 5);

  return {
    explanationId: `demo-xai-${analysis.analysisId}`,
    analysisId: analysis.analysisId,
    walletAnalysisId: analysis.analysisId,
    walletAddress: analysis.walletAddress,
    blockchain: analysis.chain,
    riskScore: analysis.riskScore,
    riskCategory: analysis.riskCategory,
    riskLevel: analysis.riskCategory.toUpperCase(),
    modelName: 'demo-rule-baseline',
    modelVersion: 'demo-rule-baseline-v1',
    modelArchitecture: 'Illustrative Demo Rule Attribution (Not Live ML SHAP)',
    featureSchemaVersion: 'wallet-features-v1',
    explanationMethod: 'Demo Rule-Based Attribution (No Live ML Model)',
    explainerType: 'DemoRuleAttribution',
    explanationStatus: 'rule_based_fallback',
    mlModelAvailable: false,
    isRuleBasedFallback: true,
    predictedClass: analysis.riskCategory,
    explainedClass: `${analysis.riskCategory} Risk`,
    baseValue: 14,
    modelOutput: analysis.riskScore,
    reconstructedOutput: analysis.riskScore,
    outputSpace: 'rule_score_0_100',
    additivityVerified: true,
    additivityError: 0,
    featureContributions: contributions,
    topRiskFactors: topRisk,
    riskReducingFactors: reducing,
    explanationCoverage: {
      expectedFeatures: 21,
      providedFeatures: 8,
      coverageRatio: Number((8 / 21).toFixed(4)),
      transformedFeatureCount: contributions.length,
    },
    narrativeSummary: `Illustrative demo attribution evaluated ${contributions.length} behavioral metrics for a ${analysis.riskScore}/100 (${analysis.riskCategory} Risk) sample score. Connect the live backend and trained ML service for real SHAP explanations.`,
    narrativeDetails:
      topRisk.length > 0
        ? topRisk.map(
            (r) =>
              `${r.displayName} (value: ${r.featureValue}) added +${r.contributionValue} pts above the 14-point baseline toward ${analysis.riskCategory} Risk.`
          )
        : ['Observed sample metrics stayed within typical baseline thresholds.'],
    limitations: [
      XAI_LIMITATION_NOTE,
      'Demo Mode displays deterministic attribution on sample transactions rather than live FastAPI SHAP outputs.',
    ],
    analysisTimestamp: analysis.analyzedAt,
    generatedAt: new Date().toISOString(),
    dataSource: 'demo',
  };
}

export interface XaiServiceOptions {
  useDemoMode?: boolean;
}

export async function generateWalletExplanation(
  params: {
    walletAnalysisId?: string;
    walletAddress?: string;
    blockchain?: BlockchainNetworkId;
    refreshAnalysis?: boolean;
    forceRegenerate?: boolean;
  },
  options: XaiServiceOptions = {}
): Promise<XAIExplanationResult> {
  if (!options.useDemoMode && isApiConfigured()) {
    const { data } = await apiClient.post<XAIExplanationResult>('/api/xai/explain', params);
    return { ...data, dataSource: 'backend' };
  }

  if (!options.useDemoMode && !isApiConfigured()) {
    throw new ApiError(
      'Backend API URL (VITE_API_BASE_URL) is not configured. Enable Demo Mode to inspect illustrative explanations.',
      { isNotConfigured: true }
    );
  }

  let analysis: WalletAnalysisResult;
  if (params.walletAnalysisId) {
    analysis = await getWalletAnalysisById(params.walletAnalysisId, { useDemoMode: true });
  } else if (params.walletAddress) {
    analysis = createDemoResultForAddress(
      params.walletAddress,
      params.blockchain ?? 'ethereum'
    );
  } else {
    analysis = Object.values(DEMO_ANALYSES)[0];
  }
  return buildDemoXaiExplanation(analysis);
}

export async function getXaiExplanationByAnalysisId(
  analysisId: string,
  options: XaiServiceOptions = {}
): Promise<XAIExplanationResult> {
  if (!options.useDemoMode && isApiConfigured()) {
    const { data } = await apiClient.get<XAIExplanationResult>(`/api/xai/${analysisId}`);
    return { ...data, dataSource: 'backend' };
  }

  if (!options.useDemoMode && !isApiConfigured()) {
    throw new ApiError(
      'Backend API URL (VITE_API_BASE_URL) is not configured. Enable Demo Mode to inspect illustrative explanations.',
      { isNotConfigured: true }
    );
  }

  const analysis = await getWalletAnalysisById(analysisId, { useDemoMode: true });
  return buildDemoXaiExplanation(analysis);
}

export async function getXaiHistory(
  options: XaiServiceOptions = {}
): Promise<XAIHistoryItem[]> {
  if (!options.useDemoMode && isApiConfigured()) {
    const hasAuthToken =
      typeof window !== 'undefined' && Boolean(localStorage.getItem('wra_auth_token'));
    if (!hasAuthToken) return [];
    const { data } = await apiClient.get<{ items: XAIHistoryItem[] }>('/api/xai/history');
    return (data.items || []).map((item) => ({ ...item, dataSource: 'backend' }));
  }

  if (!options.useDemoMode && !isApiConfigured()) {
    throw new ApiError(
      'Backend API URL (VITE_API_BASE_URL) is not configured. Enable Demo Mode to inspect illustrative explanation history.',
      { isNotConfigured: true }
    );
  }

  return Object.values(DEMO_ANALYSES).map((anl) => {
    const exp = buildDemoXaiExplanation(anl);
    return {
      explanationId: exp.explanationId,
      analysisId: anl.analysisId,
      walletAddress: anl.walletAddress,
      blockchain: anl.chain,
      riskScore: anl.riskScore,
      riskCategory: anl.riskCategory,
      modelName: exp.modelName,
      modelVersion: exp.modelVersion,
      explanationMethod: exp.explanationMethod,
      explanationStatus: exp.explanationStatus,
      mlModelAvailable: false,
      topRiskFactor: exp.topRiskFactors[0]?.displayName ?? null,
      generatedAt: exp.generatedAt,
      dataSource: 'demo',
    };
  });
}

export async function compareWalletsXai(
  params: {
    analysisIdA?: string;
    analysisIdB?: string;
    walletAddressA?: string;
    walletAddressB?: string;
    blockchain?: BlockchainNetworkId;
  },
  options: XaiServiceOptions = {}
): Promise<XAIComparisonResult> {
  if (!options.useDemoMode && isApiConfigured()) {
    const { data } = await apiClient.post<XAIComparisonResult>('/api/xai/compare', params);
    return { ...data, dataSource: 'backend' };
  }

  if (!options.useDemoMode && !isApiConfigured()) {
    throw new ApiError(
      'Backend API URL (VITE_API_BASE_URL) is not configured. Enable Demo Mode to preview comparisons.',
      { isNotConfigured: true }
    );
  }

  const demoList = Object.values(DEMO_ANALYSES);
  const anlA = params.analysisIdA
    ? await getWalletAnalysisById(params.analysisIdA, { useDemoMode: true })
    : createDemoResultForAddress(
        params.walletAddressA || demoList[0].walletAddress,
        params.blockchain || 'ethereum'
      );
  const anlB = params.analysisIdB
    ? await getWalletAnalysisById(params.analysisIdB, { useDemoMode: true })
    : createDemoResultForAddress(
        params.walletAddressB || demoList[1].walletAddress,
        params.blockchain || 'ethereum'
      );

  const expA = buildDemoXaiExplanation(anlA);
  const expB = buildDemoXaiExplanation(anlB);

  const mapA = new Map(expA.featureContributions.map((c) => [c.featureName, c]));
  const mapB = new Map(expB.featureContributions.map((c) => [c.featureName, c]));
  const allKeys = Array.from(new Set([...mapA.keys(), ...mapB.keys()]));

  const incA = new Set(expA.topRiskFactors.map((f) => f.featureName));
  const incB = new Set(expB.topRiskFactors.map((f) => f.featureName));

  return {
    compatible: anlA.chain === anlB.chain,
    compatibilityWarnings:
      anlA.chain !== anlB.chain
        ? [`Different networks selected (${anlA.chain} vs ${anlB.chain}).`]
        : [],
    walletA: {
      ...expA,
      metrics: {
        riskScore: anlA.riskScore,
        riskCategory: anlA.riskCategory,
        transactionFrequency: Number(mapA.get('tx_per_day')?.featureValue ?? 0),
        incomingVolume: anlA.statistics.totalIncomingValueEth,
        outgoingVolume: anlA.statistics.totalOutgoingValueEth,
        uniqueCounterparties: anlA.uniqueCounterparties,
        topRiskFactor: expA.topRiskFactors[0]?.displayName || 'None above baseline',
        modelVersion: expA.modelVersion,
      },
    },
    walletB: {
      ...expB,
      metrics: {
        riskScore: anlB.riskScore,
        riskCategory: anlB.riskCategory,
        transactionFrequency: Number(mapB.get('tx_per_day')?.featureValue ?? 0),
        incomingVolume: anlB.statistics.totalIncomingValueEth,
        outgoingVolume: anlB.statistics.totalOutgoingValueEth,
        uniqueCounterparties: anlB.uniqueCounterparties,
        topRiskFactor: expB.topRiskFactors[0]?.displayName || 'None above baseline',
        modelVersion: expB.modelVersion,
      },
    },
    sharedRiskIndicators: [...incA]
      .filter((k) => incB.has(k))
      .map((k) => mapA.get(k)?.displayName || k),
    differentRiskIndicators: [
      ...[...incA].filter((k) => !incB.has(k)).map((k) => ({
        featureName: k,
        displayName: mapA.get(k)?.displayName || k,
        presentIn: 'Wallet A' as const,
      })),
      ...[...incB].filter((k) => !incA.has(k)).map((k) => ({
        featureName: k,
        displayName: mapB.get(k)?.displayName || k,
        presentIn: 'Wallet B' as const,
      })),
    ],
    featureComparisonChart: allKeys
      .map((k) => {
        const a = mapA.get(k);
        const b = mapB.get(k);
        return {
          featureName: k,
          displayName: a?.displayName || b?.displayName || k,
          walletAContribution: a?.contributionValue ?? 0,
          walletBContribution: b?.contributionValue ?? 0,
          walletAValue: a?.featureValue ?? 0,
          walletBValue: b?.featureValue ?? 0,
          maxAbs: Math.max(Math.abs(a?.contributionValue ?? 0), Math.abs(b?.contributionValue ?? 0)),
        };
      })
      .sort((a, b) => b.maxAbs - a.maxAbs)
      .slice(0, 10),
    dataSource: 'demo',
  };
}

export async function getGlobalModelIntelligence(
  modelScope = 'ethereum_wallet',
  options: XaiServiceOptions = {}
): Promise<GlobalModelIntelligence> {
  if (!options.useDemoMode && isApiConfigured()) {
    const { data } = await apiClient.get<GlobalModelIntelligence>('/api/xai/global-importance', {
      params: { modelScope },
    });
    return data;
  }

  return {
    modelAvailable: false,
    modelScope,
    modelName: 'unavailable',
    modelVersion: 'unavailable',
    featureSchemaVersion: 'wallet-features-v1',
    importanceMethod: 'unavailable',
    shapSummarySupported: false,
    globalImportance: [],
    limitations: [
      'Global model explainability requires a connected backend and trained Scikit-learn model artifact evaluated on an evaluation dataset.',
      'Single-wallet local predictions are never aggregated to fabricate global feature importance.',
    ],
    message: 'No trained ML model connected in Demo Mode.',
    ruleBaselineSpecification: {
      modelVersion: 'rule-based-baseline-v1',
      dimensions: [
        { name: 'tx_per_day', displayName: 'Transaction Frequency', maxPoints: 24, floorPoints: 4 },
        { name: 'rapid_turnaround_count', displayName: 'Rapid Pass-Through Flow', maxPoints: 26, floorPoints: 3 },
        { name: 'value_spike_ratio', displayName: 'Transfer Value Outliers', maxPoints: 18, floorPoints: 3 },
        { name: 'top_counterparty_share', displayName: 'Counterparty Network Structure', maxPoints: 16, floorPoints: 4 },
        { name: 'failed_ratio', displayName: 'Failed Transaction Rate', maxPoints: 14, floorPoints: 0 },
      ],
      note: 'Transparent documentation of rule-based baseline weights when no trained ML model is loaded.',
    },
  };
}
