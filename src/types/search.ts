import { BlockchainNetworkId, RiskCategory } from './wallet';
import { CasePriority, CaseStatus } from './investigation';

export type GlobalSearchType = 'all' | 'wallet' | 'transaction' | 'case' | 'analysis';

export interface WalletSearchResult {
  id: string;
  walletAddress: string;
  shortAddress: string;
  blockchain: BlockchainNetworkId;
  label: string | null;
  addressType: 'wallet' | 'contract';
  watchlistId: string | null;
  latestAnalysisId: string | null;
  latestProfileId: string | null;
  riskScore: number | null;
  riskLevel: string | null;
  riskCategory: RiskCategory | null;
  lastAnalyzedAt: string | null;
  analysisCount: number;
  linkedCaseCount: number;
  targetRoute: string;
}

export interface TransactionSearchResult {
  id: string;
  transactionHash: string;
  shortHash: string;
  blockchain: BlockchainNetworkId;
  status: 'confirmed' | 'failed' | 'unavailable';
  timestamp: string | null;
  fromAddress: string | null;
  toAddress: string | null;
  value: number | null;
  direction: 'incoming' | 'outgoing' | null;
  blockNumber: number | null;
  analysisId: string | null;
  walletAddress: string | null;
  caseId: string | null;
  caseTitle: string | null;
  source: 'analysis' | 'investigation';
  targetRoute: string;
}

export interface CaseSearchResult {
  id: string;
  caseId: string;
  title: string;
  description: string;
  status: CaseStatus;
  priority: CasePriority;
  blockchainNetworks: BlockchainNetworkId[];
  linkedWalletsCount: number;
  matchedWallets: string[];
  updatedAt: string | null;
  targetRoute: string;
}

export interface AnalysisSearchResult {
  id: string;
  analysisId: string;
  walletAddress: string;
  shortAddress: string;
  blockchain: BlockchainNetworkId;
  riskScore: number;
  riskLevel: string;
  riskCategory: RiskCategory;
  totalTransactions: number;
  analysisSource: string;
  mlStatus: string;
  status: string;
  analyzedAt: string | null;
  targetRoute: string;
}

export interface GlobalSearchResultsMap {
  wallets: WalletSearchResult[];
  transactions: TransactionSearchResult[];
  cases: CaseSearchResult[];
  analyses: AnalysisSearchResult[];
}

export interface GlobalSearchCounts {
  wallets: number;
  transactions: number;
  cases: number;
  analyses: number;
  all: number;
}

export interface GlobalSearchPagination {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasMore: boolean;
}

export interface GlobalSearchResponse {
  success?: boolean;
  query: string;
  type: GlobalSearchType;
  results: GlobalSearchResultsMap;
  counts: GlobalSearchCounts;
  totalResults: number;
  pagination: GlobalSearchPagination;
}

export interface GlobalSearchParams {
  q: string;
  type?: GlobalSearchType;
  page?: number;
  limit?: number;
  chain?: BlockchainNetworkId | 'all';
  riskCategory?: RiskCategory | 'all';
  status?: string;
}
