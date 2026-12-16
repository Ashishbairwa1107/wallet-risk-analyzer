import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  BookmarkCheck,
  BookmarkPlus,
  CheckCircle2,
  Cpu,
  Download,
  FileCode2,
  GitCompare,
  History,
  RotateCcw,
  Scale,
  SearchCheck,
  Trash2,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { WalletInput } from '@/components/wallet/WalletInput';
import { BlockchainSelector } from '@/components/wallet/BlockchainSelector';
import { DemoBanner } from '@/components/common/DemoBanner';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { ModuleHeader } from '@/components/common/ModuleHeader';
import { SmartContractAnalysisSkeleton, TableSkeleton } from '@/components/common/Skeleton';
import { AddToWatchlistModal } from '@/components/watchlist/AddToWatchlistModal';
import { ContractMetadataSection } from '@/components/contracts/ContractMetadataSection';
import { ContractRiskOverview } from '@/components/contracts/ContractRiskOverview';
import { ContractFindingsSection } from '@/components/contracts/ContractFindingsSection';
import { ContractPermissionsSection } from '@/components/contracts/ContractPermissionsSection';
import { ContractActivitySection } from '@/components/contracts/ContractActivitySection';
import { ContractRiskChartsSection } from '@/components/contracts/ContractRiskChartsSection';
import { ContractComparisonPanel } from '@/components/contracts/ContractComparisonPanel';
import { useSettings } from '@/context/SettingsContext';
import { useWatchlist } from '@/context/WatchlistContext';
import {
  analyzeSmartContract,
  deleteSmartContractAnalysis,
  DEMO_SAMPLE_CONTRACTS,
  downloadSmartContractReportPdf,
  getSmartContractById,
  getSmartContractHistory,
} from '@/services/contractService';
import {
  BlockchainNetworkId,
  ContractAnalysisResult,
  ContractAnalysisType,
  ContractHistoryItem,
} from '@/types/wallet';
import { formatDateTime, shortenAddress } from '@/utils/formatters';
import { getNetworkMeta, validateWalletAddress } from '@/utils/validators';
import { toast } from 'sonner';

const ANALYSIS_TYPE_OPTIONS: { value: ContractAnalysisType; label: string; desc: string }[] = [
  {
    value: 'basic',
    label: 'Basic Contract Screening',
    desc: 'Deployment verification, metadata, bytecode opcodes, and quick risk triage',
  },
  {
    value: 'vulnerability',
    label: 'Security Vulnerability Analysis',
    desc: 'Static Solidity & bytecode checks across vulnerability categories A–L',
  },
  {
    value: 'permissions',
    label: 'Permission and Ownership Analysis',
    desc: 'Owner, role-based access control, proxy admin, pause, mint, and upgradeability',
  },
  {
    value: 'comprehensive',
    label: 'Comprehensive Contract Analysis',
    desc: 'Full metadata, static vulnerability detection, ownership, on-chain behavior, and scoring',
  },
];

export function SmartContractAnalysisPage() {
  const { analysisId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { settings, useDemoMode, setUseDemoMode } = useSettings();
  const { findWatchedEntry } = useWatchlist();

  const [contractAddress, setContractAddress] = useState(searchParams.get('address') ?? '');
  const [chain, setChain] = useState<BlockchainNetworkId>(
    (searchParams.get('chain') as BlockchainNetworkId) || settings.defaultChain
  );
  const [contractName, setContractName] = useState('');
  const [analysisType, setAnalysisType] = useState<ContractAnalysisType>('comprehensive');
  const [addressError, setAddressError] = useState<string | undefined>();

  const [activeTab, setActiveTab] = useState<'analyze' | 'compare' | 'history'>('analyze');
  const [result, setResult] = useState<ContractAnalysisResult | null>(null);
  const [historyItems, setHistoryItems] = useState<ContractHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [loading, setLoading] = useState(Boolean(analysisId));
  const [analyzing, setAnalyzing] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [watchlistModalOpen, setWatchlistModalOpen] = useState(false);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const items = await getSmartContractHistory({}, { useDemoMode });
      setHistoryItems(items);
    } catch {
      setHistoryItems([]);
    } finally {
      setHistoryLoading(false);
    }
  }, [useDemoMode]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const runAnalysis = useCallback(
    async (overrideAddress?: string, overrideChain?: BlockchainNetworkId) => {
      const targetAddr = (overrideAddress ?? contractAddress).trim();
      const targetChain = overrideChain ?? chain;

      const check = validateWalletAddress(targetAddr, targetChain);
      if (!check.valid) {
        setAddressError(check.error);
        return;
      }

      const net = getNetworkMeta(targetChain);
      if (!net.active && !useDemoMode) {
        setAddressError(
          `${net.name} is not currently connected to a live blockchain provider. Select Ethereum Mainnet or enable Demo Mode.`
        );
        return;
      }

      setAddressError(undefined);
      setError(null);
      setAnalyzing(true);
      setActiveTab('analyze');

      try {
        const res = await analyzeSmartContract(
          {
            contractAddress: targetAddr,
            blockchain: targetChain,
            contractName: contractName.trim() || undefined,
            analysisType,
          },
          { useDemoMode }
        );
        setResult(res);
        await loadHistory();
        toast.success(
          res.dataSource === 'demo'
            ? 'Demo smart contract screening completed'
            : 'Smart contract security analysis completed'
        );
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to analyze smart contract address.';
        setError(msg);
        toast.error(msg);
      } finally {
        setAnalyzing(false);
      }
    },
    [analysisType, chain, contractAddress, contractName, loadHistory, useDemoMode]
  );

  useEffect(() => {
    if (analysisId) {
      setLoading(true);
      setError(null);
      getSmartContractById(analysisId, { useDemoMode })
        .then((doc) => {
          setResult(doc);
          setContractAddress(doc.normalizedAddress);
          setChain(doc.blockchain);
        })
        .catch((err) => {
          setError(err instanceof Error ? err.message : 'Unable to load contract analysis.');
        })
        .finally(() => setLoading(false));
    } else if (searchParams.get('autorun') === '1' && searchParams.get('address')) {
      void runAnalysis(
        searchParams.get('address') ?? '',
        (searchParams.get('chain') as BlockchainNetworkId) || settings.defaultChain
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysisId]);

  const handleReset = () => {
    setContractAddress('');
    setContractName('');
    setChain(settings.defaultChain);
    setAnalysisType('comprehensive');
    setAddressError(undefined);
    setError(null);
    setResult(null);
    if (analysisId) {
      navigate('/contracts');
    }
  };

  const handleDownloadPdf = async () => {
    if (!result) return;
    setDownloadingPdf(true);
    try {
      await downloadSmartContractReportPdf(result, {
        useDemoMode: result.dataSource === 'demo' || useDemoMode,
      });
      toast.success('Smart Contract Security PDF report downloaded');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to export PDF report');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleDeleteHistory = async (id: string) => {
    try {
      await deleteSmartContractAnalysis(id, { useDemoMode });
      setHistoryItems((prev) => prev.filter((item) => item.analysisId !== id));
      if (result?.analysisId === id) {
        setResult(null);
      }
      toast.success('Contract analysis deleted');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete analysis');
    }
  };

  const watchedEntry = result
    ? findWatchedEntry(result.normalizedAddress, result.blockchain)
    : undefined;

  return (
    <DashboardLayout
      title="Smart Contract Risk Analysis"
      subtitle="Inspect deployed smart contract metadata, source code vulnerabilities, permissions, ownership, and on-chain behavior"
    >
      <div className="space-y-6">
        <ModuleHeader
          icon={FileCode2}
          badge="Smart Contract Risk Analysis"
          title="Contract Security, Permissions & Bytecode Screener"
          description="Audit Solidity source code and bytecode for vulnerability patterns, owner privileges, proxy upgradeability, and on-chain behavior."
          accent="amber"
        />

        {(useDemoMode || result?.dataSource === 'demo') && (
          <DemoBanner text="DEMO DATA — Smart contract findings below are illustrative samples. Connect backend API + Etherscan/Alchemy keys for live on-chain inspection." />
        )}

        {/* Top Navigation Tabs */}
        <div className="wra-card flex flex-wrap items-center justify-between gap-3 p-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('analyze')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                activeTab === 'analyze'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-[#0D1526]'
              }`}
            >
              <FileCode2 className="h-3.5 w-3.5" />
              Contract Inspector
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('compare')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                activeTab === 'compare'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-[#0D1526]'
              }`}
            >
              <GitCompare className="h-3.5 w-3.5" />
              Compare Contracts
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                activeTab === 'history'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-[#0D1526]'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              Saved History ({historyItems.length})
            </button>
          </div>

          {result && activeTab === 'analyze' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={downloadingPdf}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#14B8A6] px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-teal-400 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                {downloadingPdf ? 'Generating PDF...' : 'Download PDF Report'}
              </button>

              <button
                type="button"
                onClick={() =>
                  watchedEntry
                    ? navigate(`/watchlist/${watchedEntry.id}`)
                    : setWatchlistModalOpen(true)
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
              >
                {watchedEntry ? (
                  <BookmarkCheck className="h-3.5 w-3.5 text-[#38BDF8]" />
                ) : (
                  <BookmarkPlus className="h-3.5 w-3.5 text-[#14B8A6]" />
                )}
                {watchedEntry ? 'On Watchlist' : 'Add Contract to Watchlist'}
              </button>
            </div>
          )}
        </div>

        {/* Tab 1: Analyzer Input + Results */}
        {activeTab === 'analyze' && (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAnalysis();
              }}
              className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033]"
            >
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <WalletInput
                    id="contract-address-input"
                    label="Smart Contract Address"
                    value={contractAddress}
                    onChange={(val) => {
                      setContractAddress(val);
                      if (addressError) setAddressError(undefined);
                    }}
                    error={addressError}
                    disabled={analyzing}
                    placeholder="0x... deployed contract address"
                  />
                </div>

                <div className="lg:col-span-3">
                  <BlockchainSelector
                    id="contract-network-selector"
                    label="Blockchain Network"
                    value={chain}
                    onChange={setChain}
                    disabled={analyzing}
                  />
                </div>

                <div className="lg:col-span-4">
                  <label
                    htmlFor="contract-name-input"
                    className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Contract Name <span className="text-slate-400">(optional hint)</span>
                  </label>
                  <input
                    id="contract-name-input"
                    type="text"
                    maxLength={120}
                    value={contractName}
                    disabled={analyzing}
                    onChange={(e) => setContractName(e.target.value)}
                    placeholder="e.g. VaultV2, ProxyToken"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-[#38BDF8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]/20 dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
                  />
                </div>
              </div>

              {/* Analysis Type Selector */}
              <div className="mt-4">
                <label className="mb-2 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Analysis Type
                </label>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {ANALYSIS_TYPE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={analyzing}
                      onClick={() => setAnalysisType(opt.value)}
                      className={`rounded-lg border p-3 text-left transition ${
                        analysisType === opt.value
                          ? 'border-[#38BDF8] bg-[#38BDF8]/10'
                          : 'border-slate-200 bg-slate-50 hover:border-slate-300 dark:border-[#263449] dark:bg-[#111827]'
                      }`}
                    >
                      <p className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
                        {opt.label}
                      </p>
                      <p className="mt-1 text-[11px] leading-snug text-slate-500 dark:text-[#94A3B8]">
                        {opt.desc}
                      </p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Actions & Demo Quick-Fill */}
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-[#263449]">
                {useDemoMode ? (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-slate-500 dark:text-[#94A3B8]">Demo Samples:</span>
                    {DEMO_SAMPLE_CONTRACTS.map((sample) => (
                      <button
                        key={sample.address}
                        type="button"
                        onClick={() => {
                          setContractAddress(sample.address);
                          setContractName(sample.name);
                          setAddressError(undefined);
                        }}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
                      >
                        {sample.name}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    Verifies on-chain bytecode via Etherscan/Alchemy before running static & behavioral checks.
                  </p>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleReset}
                    disabled={analyzing}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset
                  </button>
                  <button
                    type="submit"
                    disabled={analyzing}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#38BDF8] px-5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-50"
                  >
                    <SearchCheck className="h-4 w-4" />
                    {analyzing ? 'Analyzing Contract...' : 'Analyze Contract'}
                  </button>
                </div>
              </div>
            </form>

            {(loading || analyzing) && <SmartContractAnalysisSkeleton />}

            {!loading && !analyzing && error && (
              <ErrorState
                title="Smart Contract Analysis Failed"
                message={error}
                onRetry={() => void runAnalysis()}
                onUseDemo={() => {
                  setUseDemoMode(true);
                  setError(null);
                  setContractAddress(DEMO_SAMPLE_CONTRACTS[1].address);
                }}
              />
            )}

            {!loading && !analyzing && !error && !result && (
              <EmptyState
                title="Enter a Deployed Smart Contract Address"
                description="Provide a valid EVM smart contract address above to inspect metadata, source verification status, vulnerability findings, permissions, and on-chain activity."
              />
            )}

            {!loading && !analyzing && !error && result && (
              <div className="space-y-6">
                <ContractMetadataSection result={result} />
                <ContractRiskOverview result={result} />
                <ContractFindingsSection findings={result.vulnerabilityFindings} />
                <ContractPermissionsSection
                  ownership={result.ownershipDetails}
                  permissions={result.permissionDetails}
                />
                <ContractActivitySection result={result} />
                <ContractRiskChartsSection result={result} />

                {/* Section 7: Recommended Security Actions */}
                <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033]">
                  <div className="flex items-center gap-2 border-b border-slate-200 pb-4 dark:border-[#263449]">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    <div>
                      <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                        7. Recommended Security Actions
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                        Actionable defensive remediation steps derived from observed findings and verification status
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 space-y-2.5">
                    {result.recommendedActions.map((rec, idx) => (
                      <div
                        key={`${rec.relatedFinding}-${idx}`}
                        className="flex flex-col justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-[#263449] dark:bg-[#111827] sm:flex-row sm:items-center"
                      >
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                            {rec.relatedFinding}{' '}
                            <span className="font-normal text-slate-500">({rec.category})</span>
                          </p>
                          <p className="mt-0.5 text-slate-600 dark:text-[#94A3B8]">{rec.action}</p>
                        </div>
                        <span
                          className={`shrink-0 self-start rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            rec.priority === 'Immediate'
                              ? 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400'
                              : rec.priority === 'Recommended'
                                ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                : 'border-sky-500/30 bg-sky-500/10 text-[#0284C7] dark:text-[#38BDF8]'
                          }`}
                        >
                          {rec.priority}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Engine & ML Status + Defensive Screening Disclaimer */}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-[#263449] dark:bg-[#172033]">
                    <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-[#38BDF8]" />
                    <div className="space-y-1 text-slate-600 dark:text-[#94A3B8]">
                      <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                        Analyzer & ML Pipeline Provenance
                      </p>
                      <p>
                        Engine: <strong>{result.analysisEngine}</strong> ({result.analyzerVersion})
                      </p>
                      <p>
                        Slither Status: <strong>{result.slitherStatus}</strong> — {result.slitherMessage}
                      </p>
                      <p>
                        Contract ML Pipeline (<code>/ml/contract/analyze</code>):{' '}
                        <strong>{result.mlAnalysis?.modelStatus || 'unavailable'}</strong>
                        {result.mlAnalysis?.explanation ? ` — ${result.mlAnalysis.explanation}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-100/70 p-4 text-xs text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
                    <Scale className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                    <p className="leading-relaxed">
                      <strong className="text-slate-900 dark:text-[#F8FAFC]">
                        Defensive Screening Notice:
                      </strong>{' '}
                      {result.disclaimer}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* Tab 2: Contract Comparison */}
        {activeTab === 'compare' && (
          <ContractComparisonPanel
            historyItems={historyItems}
            defaultChain={settings.defaultChain}
            useDemoMode={useDemoMode}
          />
        )}

        {/* Tab 3: Saved Contract Analysis History */}
        {activeTab === 'history' && (
          <div className="rounded-xl border border-slate-200 bg-white dark:border-[#263449] dark:bg-[#172033]">
            <div className="border-b border-slate-200 p-5 dark:border-[#263449]">
              <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Saved Smart Contract Analyses
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
                Re-open previous security screenings or delete records from your private history
              </p>
            </div>
            {historyLoading && historyItems.length === 0 ? (
              <div className="p-5">
                <TableSkeleton rows={4} columns={6} showHeader={false} label="Loading saved contract analyses" />
              </div>
            ) : historyItems.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No saved contract analyses yet"
                  description="Run a Smart Contract Risk Analysis to populate your investigation history."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
                    <tr>
                      <th className="px-4 py-3">Contract</th>
                      <th className="px-4 py-3">Network</th>
                      <th className="px-4 py-3">Verification</th>
                      <th className="px-4 py-3">Risk Score</th>
                      <th className="px-4 py-3">Analyzed</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-[#263449]">
                    {historyItems.map((item) => (
                      <tr key={item.analysisId} className="hover:bg-slate-50/70 dark:hover:bg-[#111827]/50">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                            {item.contractName || shortenAddress(item.normalizedAddress)}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500 dark:text-[#94A3B8]">
                            {item.normalizedAddress}
                          </p>
                        </td>
                        <td className="px-4 py-3 uppercase text-slate-700 dark:text-slate-300">
                          {item.blockchain}
                        </td>
                        <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                          {item.verificationStatus}
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-[#F8FAFC]">
                          {item.riskScore}/100 ({item.riskCategory})
                        </td>
                        <td className="px-4 py-3 text-slate-500 dark:text-[#94A3B8]">
                          {formatDateTime(item.generatedAt)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setActiveTab('analyze');
                                navigate(`/contracts/${item.analysisId}`);
                              }}
                              className="rounded-md border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-2.5 py-1 text-[11px] font-semibold text-[#0284C7] dark:text-[#38BDF8]"
                            >
                              Open
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteHistory(item.analysisId)}
                              aria-label="Delete contract analysis"
                              className="rounded-md p-1 text-slate-400 hover:bg-red-500/10 hover:text-red-500"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {result && (
        <AddToWatchlistModal
          open={watchlistModalOpen}
          onClose={() => setWatchlistModalOpen(false)}
          initialAddress={result.normalizedAddress}
          initialChain={result.blockchain}
          suggestedLabel={result.contractMetadata.contractName || ''}
          addressType="contract"
          contractName={result.contractMetadata.contractName || ''}
        />
      )}
    </DashboardLayout>
  );
}
