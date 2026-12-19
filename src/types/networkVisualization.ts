import { BlockchainNetworkId, RiskInsight } from './wallet';

export type NetworkRiskCategory = 'Low' | 'Medium' | 'High' | 'Critical' | 'Unknown';

export type GraphLayoutMode = 'cose' | 'breadthfirst' | 'circle' | 'concentric';

export type ClusterAlgorithm = 'label-propagation' | 'connected-components';

export type ClusterRiskFilter =
  | 'All'
  | 'High'
  | 'Medium'
  | 'Low'
  | 'Unknown';

export type EdgeDirectionFilter = 'all' | 'incoming' | 'outgoing';

export interface NetworkVizNode {
  id: string;
  address: string;
  label: string;
  shortAddress: string;
  network: BlockchainNetworkId;
  riskScore: number | null;
  riskCategory: NetworkRiskCategory;
  connectionCount: number;
  totalTransactions: number;
  incomingTransactions: number;
  outgoingTransactions: number;
  suspiciousIndicatorsCount: number;
  hopDistance: number;
  isRoot: boolean;
  isContract: boolean;
  contractName: string | null;
  flaggedCounterparty: boolean;
  analysisSource: string | null;
  latestAnalysisId: string | null;
  lastAnalyzedAt: string | null;
  clusterId?: string | null;
  dataSources: string[];
  /** Client-side metadata tracking expansion provenance */
  expandedFrom?: string | null;
}

export interface EdgeRiskAssociation {
  level: 'high' | 'critical';
  reason: string;
}

export interface NetworkVizEdge {
  id: string;
  source: string;
  target: string;
  transactionCount: number;
  direction: 'incoming' | 'outgoing' | 'between_connected';
  flowDirection: 'source_to_target';
  volume: number | null;
  assetSymbol: string | null;
  volumeByAsset: Record<string, number>;
  mixedUnits: boolean;
  firstInteractionAt: string | null;
  lastInteractionAt: string | null;
  txHashes: string[];
  txTimestamps: string[];
  sharedRelationship: boolean;
  riskAssociation: EdgeRiskAssociation | null;
  dataSources: string[];
  /** Client-side flag to highlight newly expanded edges */
  isNew?: boolean;
}

export interface NetworkCluster {
  id: string;
  label: string;
  algorithm: ClusterAlgorithm;
  color: string;
  nodeIds: string[];
  nodeCount: number;
  internalEdgeCount: number;
  totalInteractions: number;
  density: number;
  riskDistribution: Record<NetworkRiskCategory, number>;
  dominantCategory: NetworkRiskCategory;
  hasHighRisk: boolean;
  hasMediumRisk: boolean;
  hasLowRisk: boolean;
  hasUnknownRisk: boolean;
  reasons: string[];
  note: string;
}

export interface ClusterSummary {
  totalClusters: number;
  clusteredWallets: number;
  highRiskClusters: number;
  largestClusterSize: number;
}

export interface NetworkVizMetadata {
  depth: number;
  totalNodes: number;
  totalEdges: number;
  totalAvailableNodes?: number;
  totalAvailableEdges?: number;
  hasMore: boolean;
  truncated: boolean;
  largeGraphWarning?: boolean;
  hasData: boolean;
  insufficientData?: boolean;
  dataSources?: {
    walletAnalyses: number;
    relationshipAnalyses: number;
    fundFlowTraces: number;
  };
  nodeLimit?: number;
  edgeLimit?: number;
  notice?: string | null;
  disclaimer?: string;
}

export interface NetworkVizResponse {
  success: boolean;
  rootWallet: string;
  network: BlockchainNetworkId;
  nativeSymbol: string;
  nodes: NetworkVizNode[];
  edges: NetworkVizEdge[];
  clusters: NetworkCluster[];
  clusterSummary: ClusterSummary;
  metadata: NetworkVizMetadata;
}

export interface ConnectionsExpansionResponse {
  success: boolean;
  wallet: string;
  network: BlockchainNetworkId;
  nodes: NetworkVizNode[];
  edges: NetworkVizEdge[];
  clusters: NetworkCluster[];
  metadata: NetworkVizMetadata;
}

export interface ClusterDetectionResponse {
  success: boolean;
  algorithm: ClusterAlgorithm;
  clusters: NetworkCluster[];
  summary: ClusterSummary;
  disclaimer: string;
}

export interface WalletCounterpartySummary {
  address: string;
  shortAddress: string;
  direction: 'incoming' | 'outgoing';
  transactionCount: number;
  volume: number | null;
  assetSymbol: string | null;
  mixedUnits: boolean;
  riskCategory: NetworkRiskCategory;
  riskScore: number | null;
  lastInteractionAt: string | null;
}

export interface WalletDetailsData {
  address: string;
  shortAddress: string;
  network: BlockchainNetworkId;
  riskScore: number | null;
  riskCategory: NetworkRiskCategory;
  riskLevel: string | null;
  totalTransactions: number;
  incomingTransactions: number;
  outgoingTransactions: number;
  incomingValue: number | null;
  outgoingValue: number | null;
  nativeSymbol: string;
  connectedCounterpartiesCount: number;
  connectedCounterparties: WalletCounterpartySummary[];
  firstTransactionDate: string | null;
  lastTransactionDate: string | null;
  riskIndicators: RiskInsight[];
  lastAnalysisDate: string | null;
  latestAnalysisId: string | null;
  analysisSource: string | null;
  isContract: boolean;
  contractName: string | null;
  inWatchlist: boolean;
  watchlistEntry: { id: string; label?: string; notes?: string } | null;
  linkedCases: Array<{ id: string; caseId: string; title: string; status: string }>;
  insufficientData: boolean;
  disclaimer: string;
}

export interface WalletDetailsResponse {
  success: boolean;
  wallet: WalletDetailsData;
}

export interface NetworkFilterState {
  riskCategories: NetworkRiskCategory[];
  minTxCount: number;
  direction: EdgeDirectionFilter;
  startDate: string;
  endDate: string;
  clusterId: string;
  clusterRiskFilter: ClusterRiskFilter;
  showLabels: boolean;
  showEdgeLabels: boolean;
  showClusterBoundaries: boolean;
  highlightSelectedConnections: boolean;
}

export interface CommonCounterpartyGroup {
  address: string;
  shortAddress: string;
  riskCategory: NetworkRiskCategory;
  riskScore: number | null;
  connectedSelectedWallets: string[];
  totalSharedTransactions: number;
}
