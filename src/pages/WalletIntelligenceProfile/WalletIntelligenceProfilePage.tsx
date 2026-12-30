import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BookmarkCheck,
  BookmarkPlus,
  Brain,
  Calendar,
  CalendarClock,
  Clock,
  Coins,
  Download,
  ExternalLink,
  FileCode2,
  GitBranch,
  History,
  Info,
  Layers,
  RefreshCw,
  Search,
  SearchCheck,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { WalletInput } from '@/components/wallet/WalletInput';
import { BlockchainSelector } from '@/components/wallet/BlockchainSelector';
import {
  ActivityFrequencyChart,
  ActivityOverTimeChart,
  IncomingVsOutgoingComparison,
  TopCounterpartiesChart,
  ValueDistributionChart,
  VolumeOverTimeChart,
} from '@/components/wallet/IntelligenceProfileCharts';
import { CopyButton } from '@/components/common/CopyButton';
import { DemoBanner } from '@/components/common/DemoBanner';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { ModuleHeader } from '@/components/common/ModuleHeader';
import { FingerprintSummaryBadge } from '@/components/behavioralFingerprinting/FingerprintSummaryBadge';
import { Pagination } from '@/components/common/Pagination';
import { WalletIntelligenceProfileSkeleton } from '@/components/common/Skeleton';
import { AddToWatchlistModal } from '@/components/watchlist/AddToWatchlistModal';
import { useSettings } from '@/context/SettingsContext';
import { useWatchlist } from '@/context/WatchlistContext';
import {
  deleteIntelligenceProfile,
  generateWalletIntelligenceProfile,
  getIntelligenceProfileById,
  getIntelligenceProfileHistory,
} from '@/services/walletService';
import { getXaiHistory } from '@/services/xaiService';
import { XAIHistoryItem } from '@/types/wallet';
import {
  LOW_RISK_DEMO_WALLET,
  PRIMARY_DEMO_WALLET,
  SECONDARY_DEMO_WALLET,
} from '@/data/demoData';
import {
  BlockchainNetworkId,
  ProfileDateRangePreset,
  WalletIntelligenceProfileHistoryItem,
  WalletIntelligenceProfileResult,
} from '@/types/wallet';
import { formatDateShort, formatDateTime, formatEth, shortenAddress } from '@/utils/formatters';
import { generateWalletIntelligenceProfilePdf } from '@/utils/pdfReport';
import { getNetworkMeta, validateWalletAddress } from '@/utils/validators';
import { toast } from 'sonner';

const DATE_PRESETS: { id: ProfileDateRangePreset; label: string }[] = [
  { id: 'all', label: 'All Retrieved History' },
  { id: '7d', label: 'Last 7 Days' },
  { id: '30d', label: 'Last 30 Days' },
  { id: '90d', label: 'Last 90 Days' },
  { id: '1y', label: 'Last 1 Year' },
  { id: 'custom', label: 'Custom Range' },
];

const CLASSIFICATION_BADGE: Record<string, string> = {
  highly_active: 'border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#0284C7] dark:text-[#38BDF8]',
  regular: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  occasional: 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300',
  dormant: 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300',
  high_volume: 'border-[#14B8A6]/40 bg-[#14B8A6]/10 text-[#0F766E] dark:text-[#14B8A6]',
  exchange_like: 'border-indigo-500/40 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300',
  contract_interacting: 'border-cyan-500/40 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300',
};

export function WalletIntelligenceProfilePage() {
  const { profileId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const { settings, useDemoMode, setUseDemoMode } = useSettings();
  const { findWatchedEntry } = useWatchlist();

  const [address, setAddress] = useState(searchParams.get('address') ?? '');
  const [chain, setChain] = useState<BlockchainNetworkId>(
    (searchParams.get('chain') as BlockchainNetworkId) || settings.defaultChain
  );
  const [datePreset, setDatePreset] = useState<ProfileDateRangePreset>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [validationError, setValidationError] = useState<string | undefined>();

  const [profile, setProfile] = useState<WalletIntelligenceProfileResult | null>(null);
  const [historyItems, setHistoryItems] = useState<WalletIntelligenceProfileHistoryItem[]>([]);
  const [loading, setLoading] = useState(Boolean(profileId));
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [cpSearch, setCpSearch] = useState('');
  const [cpPage, setCpPage] = useState(1);
  const cpPageSize = 8;

  const [watchlistModalOpen, setWatchlistModalOpen] = useState(false);
  const [showHistoryPanel, setShowHistoryPanel] = useState(false);
  const [matchingXai, setMatchingXai] = useState<XAIHistoryItem | null>(null);

  useEffect(() => {
    if (!profile) {
      setMatchingXai(null);
      return;
    }
    let active = true;
    getXaiHistory({ useDemoMode })
      .then((list) => {
        if (!active) return;
        const found = list.find(
          (item) =>
            item.walletAddress.toLowerCase() === profile.walletAddress.toLowerCase() &&
            item.blockchain === profile.blockchain
        );
        setMatchingXai(found ?? null);
      })
      .catch(() => {
        if (active) setMatchingXai(null);
      });
    return () => {
      active = false;
    };
  }, [profile, useDemoMode]);

  const loadHistory = useCallback(async () => {
    try {
      const items = await getIntelligenceProfileHistory(undefined, { useDemoMode });
      setHistoryItems(items);
    } catch {
      setHistoryItems([]);
    }
  }, [useDemoMode]);

  const runProfileGeneration = useCallback(
    async (
      targetAddr: string,
      targetChain: BlockchainNetworkId,
      presetOverride?: ProfileDateRangePreset,
      analysisIdOverride?: string | null
    ) => {
      const check = validateWalletAddress(targetAddr, targetChain);
      if (!check.valid) {
        setValidationError(check.error);
        return;
      }

      const activePreset = presetOverride ?? datePreset;
      if (activePreset === 'custom' && customStart && customEnd && customStart > customEnd) {
        setValidationError('Start date cannot be after end date.');
        return;
      }

      setValidationError(undefined);
      setError(null);
      setGenerating(true);

      try {
        const result = await generateWalletIntelligenceProfile(
          {
            walletAddress: targetAddr.trim(),
            blockchain: targetChain,
            ...(analysisIdOverride ? { analysisId: analysisIdOverride } : {}),
            dateRange: {
              preset: activePreset,
              startDate: activePreset === 'custom' && customStart ? customStart : null,
              endDate: activePreset === 'custom' && customEnd ? customEnd : null,
            },
          },
          { useDemoMode }
        );
        setProfile(result);
        setCpPage(1);
        setCpSearch('');
        await loadHistory();
        toast.success(
          result.dataSource === 'demo'
            ? 'Demo intelligence profile generated'
            : 'Wallet intelligence profile generated'
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to generate wallet intelligence profile.';
        setError(msg);
        toast.error(msg);
      } finally {
        setGenerating(false);
      }
    },
    [datePreset, customStart, customEnd, useDemoMode, loadHistory]
  );

  // Load saved profile when /intelligence-profile/:profileId is visited
  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (profileId) {
      let active = true;
      setLoading(true);
      setError(null);
      getIntelligenceProfileById(profileId, { useDemoMode })
        .then((loaded) => {
          if (!active) return;
          setProfile(loaded);
          setAddress(loaded.walletAddress);
          setChain(loaded.blockchain);
          if (loaded.dateRange?.preset) {
            setDatePreset(loaded.dateRange.preset);
          }
        })
        .catch((err) => {
          if (!active) return;
          setError(err instanceof Error ? err.message : 'Unable to load saved intelligence profile.');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }

    const qAddr = searchParams.get('address');
    const qChain = (searchParams.get('chain') as BlockchainNetworkId) || settings.defaultChain;
    const qAnalysisId = searchParams.get('analysisId');
    const autorun = searchParams.get('autorun');
    if (qAddr) {
      setAddress(qAddr);
      setChain(qChain);
      if (autorun === '1') {
        void runProfileGeneration(qAddr, qChain, 'all', qAnalysisId);
      }
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId, searchParams]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (profileId) {
      navigate(`/intelligence-profile?address=${encodeURIComponent(address.trim())}&chain=${chain}`);
    }
    void runProfileGeneration(address, chain);
  };

  const handleRefresh = () => {
    const targetAddr = profile?.walletAddress || address;
    const targetChain = profile?.blockchain || chain;
    if (!targetAddr.trim()) return;
    void runProfileGeneration(targetAddr, targetChain);
  };

  const handleOpenCounterpartyProfile = (cpAddress: string) => {
    const targetChain = profile?.blockchain || chain;
    setAddress(cpAddress);
    setChain(targetChain);
    if (profileId) {
      navigate(`/intelligence-profile?address=${encodeURIComponent(cpAddress)}&chain=${targetChain}&autorun=1`);
    } else {
      // Setting searchParams triggers the useEffect once (avoiding duplicate POST requests).
      setSearchParams({ address: cpAddress, chain: targetChain, autorun: '1' });
    }
  };

  const handleDeleteSavedProfile = async (idToDelete: string) => {
    try {
      await deleteIntelligenceProfile(idToDelete, { useDemoMode });
      setHistoryItems((prev) => prev.filter((item) => item.profileId !== idToDelete));
      toast.success('Saved profile removed');
      if (profile?.profileId === idToDelete && profileId) {
        navigate('/intelligence-profile');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete profile');
    }
  };

  const handleExportPdf = () => {
    if (!profile) return;
    generateWalletIntelligenceProfilePdf(profile);
    toast.success('Wallet Intelligence Profile exported as PDF');
  };

  const filteredCounterparties = useMemo(() => {
    if (!profile) return [];
    const q = cpSearch.trim().toLowerCase();
    if (!q) return profile.topCounterparties;
    return profile.topCounterparties.filter((cp) =>
      cp.walletAddress.toLowerCase().includes(q)
    );
  }, [profile, cpSearch]);

  const paginatedCounterparties = useMemo(() => {
    const start = (cpPage - 1) * cpPageSize;
    return filteredCounterparties.slice(start, start + cpPageSize);
  }, [filteredCounterparties, cpPage]);

  const activeNetwork = getNetworkMeta(profile?.blockchain || chain);
  const watchedEntry = profile
    ? findWatchedEntry(profile.walletAddress, profile.blockchain)
    : undefined;

  return (
    <DashboardLayout
      title="Wallet Intelligence Profile"
      subtitle="Data-driven behavioral profile, counterparty breakdown, flow patterns, and rule-based activity classification"
    >
      <div className="space-y-6">
        <ModuleHeader
          icon={UserCheck}
          badge="Wallet Intelligence Profile"
          title="Longitudinal Behavioral & Counterparty Profile"
          description="Inspect activity frequency, directional volume flows, value tier distributions, and top counterparty interactions."
          accent="cyan"
        />

        {(useDemoMode || profile?.dataSource === 'demo') && (
          <DemoBanner text="DEMO DATA — Intelligence profile metrics are computed dynamically from illustrative sample transactions until connected to a live backend." />
        )}

        {/* Query & Controls Card */}
        <form onSubmit={handleSubmit} className="wra-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Profile Parameters
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                Generate a comprehensive behavioral profile from historical on-chain transactions
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowHistoryPanel((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
              >
                <History className="h-3.5 w-3.5 text-[#38BDF8]" />
                Saved Profiles ({historyItems.length})
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <WalletInput
                value={address}
                onChange={(val) => {
                  setAddress(val);
                  if (validationError) setValidationError(undefined);
                }}
                error={validationError}
                disabled={generating}
                label="Wallet Address"
                placeholder="0x7a3d91b4c2e8f0519a6d33b8472e1c4095f1e28a"
              />
            </div>

            <div className="lg:col-span-4">
              <BlockchainSelector
                value={chain}
                onChange={setChain}
                disabled={generating}
                label="Blockchain Network"
              />
            </div>

            <div className="lg:col-span-3">
              <label
                htmlFor="profile-date-preset"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Observation Window
              </label>
              <div className="relative">
                <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <select
                  id="profile-date-preset"
                  value={datePreset}
                  disabled={generating}
                  onChange={(e) => setDatePreset(e.target.value as ProfileDateRangePreset)}
                  className="w-full appearance-none rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-8 text-sm font-medium text-slate-900 transition focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
                >
                  {DATE_PRESETS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                  ▾
                </span>
              </div>
            </div>
          </div>

          {datePreset === 'custom' && (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:max-w-lg">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]">
                  Start Date
                </label>
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]">
                  End Date
                </label>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
                />
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={generating}
                className="inline-flex items-center gap-2 rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" />
                {generating ? 'Generating Profile...' : 'Generate Profile'}
              </button>

              <button
                type="button"
                disabled={generating || (!profile && !address.trim())}
                onClick={handleRefresh}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:border-[#38BDF8] hover:text-[#38BDF8] disabled:opacity-50 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${generating ? 'animate-spin' : ''}`} />
                Refresh Profile
              </button>

              <button
                type="button"
                disabled={!profile && !address.trim()}
                onClick={() => {
                  if (watchedEntry) {
                    navigate(`/watchlist/${watchedEntry.id}`);
                  } else {
                    setWatchlistModalOpen(true);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:border-[#14B8A6] hover:text-[#14B8A6] disabled:opacity-50 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
              >
                {watchedEntry ? (
                  <BookmarkCheck className="h-3.5 w-3.5 text-[#14B8A6]" />
                ) : (
                  <BookmarkPlus className="h-3.5 w-3.5 text-[#14B8A6]" />
                )}
                {watchedEntry ? 'On Watchlist' : 'Add to Watchlist'}
              </button>

              <button
                type="button"
                disabled={!profile}
                onClick={handleExportPdf}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:border-[#38BDF8] hover:text-[#38BDF8] disabled:opacity-50 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
              >
                <Download className="h-3.5 w-3.5 text-[#38BDF8]" />
                Export Profile as PDF
              </button>
            </div>

            {/* Quick sample address buttons for rapid testing */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-slate-400">Presets:</span>
              {[
                { label: 'Active Relay', addr: PRIMARY_DEMO_WALLET },
                { label: 'Moderate', addr: SECONDARY_DEMO_WALLET },
                { label: 'Steady', addr: LOW_RISK_DEMO_WALLET },
              ].map((preset) => (
                <button
                  key={preset.addr}
                  type="button"
                  onClick={() => {
                    setAddress(preset.addr);
                    setChain('ethereum');
                    setValidationError(undefined);
                  }}
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-medium text-slate-600 transition hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </form>

        {/* Previously Generated Profiles Panel */}
        {showHistoryPanel && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Previously Generated Intelligence Profiles
              </h3>
              <button
                type="button"
                onClick={() => setShowHistoryPanel(false)}
                className="text-xs text-slate-500 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]"
              >
                Close
              </button>
            </div>

            {historyItems.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                No saved intelligence profiles yet. Generate a profile while signed in (or in Demo Mode) to store it here.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
                {historyItems.map((item) => (
                  <div
                    key={item.profileId}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-[#263449] dark:bg-[#111827]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setShowHistoryPanel(false);
                        navigate(`/intelligence-profile/${item.profileId}`);
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate font-mono font-semibold text-[#0284C7] dark:text-[#38BDF8]">
                        {shortenAddress(item.walletAddress, 8, 6)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                        {item.primaryClassification} · {item.totalTransactions} txs · {item.totalCounterparties} CPs
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-400">
                        {formatDateTime(item.generatedAt)}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSavedProfile(item.profileId)}
                      title="Delete saved profile"
                      className="rounded p-1.5 text-slate-400 hover:bg-red-500/10 hover:text-red-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Loading / Error / Empty States */}
        {(loading || generating) && <WalletIntelligenceProfileSkeleton />}

        {error && !loading && !generating && (
          <ErrorState
            title="Unable to Generate Wallet Intelligence Profile"
            message={error}
            onRetry={handleRefresh}
            onUseDemo={() => {
              setUseDemoMode(true);
              toast.info('Switched to Demo Mode');
            }}
          />
        )}

        {!loading && !generating && !error && !profile && (
          <EmptyState
            title="Enter a wallet address to generate its behavioral profile"
            description="Analyze historical transaction cadence, unique counterparties, incoming vs outgoing flow symmetry, transaction value statistics, and transparent rule-based classifications."
          />
        )}

        {/* Main Intelligence Profile Content */}
        {!loading && !generating && !error && profile && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="space-y-6"
          >
            {profile.dataSource !== 'demo' && (
              <FingerprintSummaryBadge
                walletAddress={profile.walletAddress}
                blockchain={profile.blockchain}
              />
            )}
            {/* Profile Identity & Coverage Header */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]">
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full border border-[#14B8A6]/30 bg-[#14B8A6]/10 px-2.5 py-0.5 text-xs font-semibold text-[#0F766E] dark:text-[#14B8A6]">
                      {activeNetwork.name}
                    </span>
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-[11px] font-medium text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300">
                      {profile.shortAddress}
                    </span>
                    {typeof profile.version === 'number' && (
                      <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300">
                        v{profile.version}
                      </span>
                    )}
                    {profile.riskSummary?.riskScore !== null &&
                      profile.riskSummary?.riskScore !== undefined && (
                        <Link
                          to={
                            profile.riskSummary.analysisId
                              ? `/results/${profile.riskSummary.analysisId}`
                              : `/analyze?address=${encodeURIComponent(profile.walletAddress)}&chain=${profile.blockchain}&autorun=1`
                          }
                          className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
                        >
                          Risk Score: {profile.riskSummary.riskScore}/100 ({profile.riskSummary.riskCategory || 'Assessed'})
                        </Link>
                      )}
                    <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      Generated {formatDateTime(profile.generatedAt)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <p className="break-all font-mono text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                      {profile.walletAddress}
                    </p>
                    <CopyButton
                      value={profile.walletAddress}
                      label="Copy wallet address"
                      toastMessage="Wallet address copied"
                    />
                    {profile.dataSource !== 'demo' && (
                      <a
                        href={`${activeNetwork.explorerBaseUrl}/address/${profile.walletAddress}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="View on block explorer"
                        className="rounded-md border border-slate-200 bg-slate-50 p-1 text-[#38BDF8] hover:border-[#38BDF8] dark:border-[#263449] dark:bg-[#111827]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/analyze?address=${encodeURIComponent(profile.walletAddress)}&chain=${profile.blockchain}&autorun=1`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-3 py-1.5 text-xs font-semibold text-[#0284C7] transition hover:bg-[#38BDF8]/20 dark:text-[#38BDF8]"
                  >
                    <SearchCheck className="h-3.5 w-3.5" />
                    Run Risk Analysis
                  </Link>
                  <Link
                    to={`/transaction-timeline?address=${encodeURIComponent(profile.walletAddress)}&chain=${profile.blockchain}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-500/20 dark:text-amber-300"
                  >
                    <CalendarClock className="h-3.5 w-3.5" />
                    Behavioral Timeline
                  </Link>
                  <Link
                    to={`/fund-flow?source=${encodeURIComponent(profile.walletAddress)}&chain=${profile.blockchain}&autorun=1`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 text-xs font-semibold text-indigo-600 transition hover:bg-indigo-500/20 dark:text-indigo-300"
                  >
                    <GitBranch className="h-3.5 w-3.5" />
                    Trace Fund Flow
                  </Link>
                  <Link
                    to={
                      matchingXai
                        ? `/xai/${matchingXai.analysisId}`
                        : `/xai?address=${encodeURIComponent(profile.walletAddress)}&chain=${profile.blockchain}&autorun=1`
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/10 px-3 py-1.5 text-xs font-semibold text-violet-700 transition hover:bg-violet-500/20 dark:text-violet-300"
                  >
                    <Brain className="h-3.5 w-3.5" />
                    Explain Risk (XAI)
                  </Link>
                </div>
              </div>

              {/* Partial History / Failed Tx / Missing Timestamp Notices */}
              {(profile.dataCoverage.partialHistory ||
                profile.failedTransactions > 0 ||
                profile.dataCoverage.missingTimestampCount > 0) && (
                <div className="mt-4 space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                  <div className="flex items-center gap-2 font-semibold">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
                    <span>
                      {profile.dataCoverage.partialHistory
                        ? 'Partial Transaction History Notice'
                        : 'Data Coverage Notes'}
                    </span>
                  </div>
                  <ul className="list-disc space-y-0.5 pl-5 text-[11px]">
                    {profile.dataCoverage.reasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                    {profile.failedTransactions > 0 && (
                      <li>
                        {profile.failedTransactions} failed/reverted transaction(s) were excluded from successful volume, average, and median metrics.
                      </li>
                    )}
                  </ul>
                </div>
              )}
            </div>

            {/* Section 2: Wallet Overview (8 Summary Cards) */}
            <section>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  Wallet Overview
                </h2>
                <span className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  Native unit: <strong>{profile.unit}</strong> · Confirmed transfers only
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border border-blue-200/80 bg-gradient-to-br from-blue-50/80 via-white to-white p-4 shadow-card dark:border-blue-500/25 dark:from-blue-950/30 dark:via-[#131E34] dark:to-[#131E34]">
                  <div className="flex items-center justify-between text-xs font-semibold text-blue-700 dark:text-sky-300">
                    <span>Total Transactions</span>
                    <Activity className="h-4 w-4" />
                  </div>
                  <p className="mt-2 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {profile.totalTransactions}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Confirmed native transfers ({profile.failedTransactions} failed excluded)
                  </p>
                </div>

                <div className="rounded-2xl border border-pink-200/80 bg-gradient-to-br from-pink-50/80 via-white to-white p-4 shadow-card dark:border-pink-500/25 dark:from-pink-950/30 dark:via-[#131E34] dark:to-[#131E34]">
                  <div className="flex items-center justify-between text-xs font-semibold text-pink-700 dark:text-pink-300">
                    <span>Total Counterparties</span>
                    <Users className="h-4 w-4" />
                  </div>
                  <p className="mt-2 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {profile.totalCounterparties}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Distinct interacted addresses (separate from tx count)
                  </p>
                </div>

                <div className="rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/80 via-white to-white p-4 shadow-card dark:border-emerald-500/25 dark:from-emerald-950/30 dark:via-[#131E34] dark:to-[#131E34]">
                  <div className="flex items-center justify-between text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    <span>Total Incoming Transactions</span>
                    <ArrowDownLeft className="h-4 w-4" />
                  </div>
                  <p className="mt-2 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {profile.incomingTransactions}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {profile.flowAnalysis.incomingTxSharePct !== null
                      ? `${profile.flowAnalysis.incomingTxSharePct}% of confirmed txs`
                      : 'No confirmed transactions'}
                  </p>
                </div>

                <div className="rounded-2xl border border-amber-200/80 bg-gradient-to-br from-amber-50/80 via-white to-white p-4 shadow-card dark:border-amber-500/25 dark:from-amber-950/30 dark:via-[#131E34] dark:to-[#131E34]">
                  <div className="flex items-center justify-between text-xs font-semibold text-amber-700 dark:text-amber-300">
                    <span>Total Outgoing Transactions</span>
                    <ArrowUpRight className="h-4 w-4" />
                  </div>
                  <p className="mt-2 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {profile.outgoingTransactions}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {profile.flowAnalysis.outgoingTxSharePct !== null
                      ? `${profile.flowAnalysis.outgoingTxSharePct}% of confirmed txs`
                      : 'No confirmed transactions'}
                  </p>
                </div>

                <div className="rounded-2xl border border-cyan-200/80 bg-gradient-to-br from-cyan-50/80 via-white to-white p-4 shadow-card dark:border-cyan-500/25 dark:from-cyan-950/30 dark:via-[#131E34] dark:to-[#131E34]">
                  <div className="flex items-center justify-between text-xs font-semibold text-cyan-700 dark:text-cyan-300">
                    <span>Total Transaction Volume</span>
                    <Layers className="h-4 w-4" />
                  </div>
                  <p className="mt-2 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {formatEth(profile.totalTransactionVolume, 4)}{' '}
                    <span className="text-xs font-medium text-slate-500">{profile.unit}</span>
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Incoming + outgoing native {profile.unit}
                  </p>
                </div>

                <div className="rounded-2xl border border-purple-200/80 bg-gradient-to-br from-purple-50/80 via-white to-white p-4 shadow-card dark:border-purple-500/25 dark:from-purple-950/30 dark:via-[#131E34] dark:to-[#131E34]">
                  <div className="flex items-center justify-between text-xs font-semibold text-purple-700 dark:text-purple-300">
                    <span>Average Transaction Value</span>
                    <TrendingUp className="h-4 w-4" />
                  </div>
                  <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
                    {profile.averageTransactionValue !== null ? (
                      <>
                        {formatEth(profile.averageTransactionValue, 4)}{' '}
                        <span className="text-xs font-medium text-slate-500">{profile.unit}</span>
                      </>
                    ) : (
                      'N/A'
                    )}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    Median:{' '}
                    {profile.medianTransactionValue !== null
                      ? `${formatEth(profile.medianTransactionValue, 4)} ${profile.unit}`
                      : 'N/A'}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#263449] dark:bg-[#172033]">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#94A3B8]">
                    <span>First Transaction Date</span>
                    <Clock className="h-4 w-4 text-[#38BDF8]" />
                  </div>
                  <p className="mt-2 text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
                    {profile.firstTransactionDate
                      ? formatDateShort(profile.firstTransactionDate)
                      : 'N/A'}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    {profile.firstTransactionDate
                      ? formatDateTime(profile.firstTransactionDate)
                      : 'No valid timestamp available'}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#263449] dark:bg-[#172033]">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#94A3B8]">
                    <span>Last Transaction Date</span>
                    <Clock className="h-4 w-4 text-[#14B8A6]" />
                  </div>
                  <p className="mt-2 text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
                    {profile.lastTransactionDate
                      ? formatDateShort(profile.lastTransactionDate)
                      : 'N/A'}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    {profile.lastTransactionDate
                      ? formatDateTime(profile.lastTransactionDate)
                      : 'No valid timestamp available'}
                  </p>
                </div>
              </div>
            </section>

            {/* Section 7 & 8: Wallet Behavior Classification + Key Behavioral Insights */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Wallet Behavior Classification Card */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033] lg:col-span-5">
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-[#263449]">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-[#38BDF8]" />
                    <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      Wallet Behavior Classification
                    </h2>
                  </div>
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
                    Rule-Based
                  </span>
                </div>

                {profile.activityClassification.status === 'insufficient_data' ? (
                  <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-xs">
                    <p className="font-semibold text-amber-700 dark:text-amber-300">
                      Insufficient Data for Classification
                    </p>
                    <p className="mt-1 text-amber-700/90 dark:text-amber-200/90">
                      {profile.activityClassification.reason}
                    </p>
                  </div>
                ) : (
                  <div className="mt-4 space-y-3">
                    {profile.activityClassification.classifications.map((cls) => (
                      <div
                        key={cls.id}
                        className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-[#263449] dark:bg-[#111827]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                              CLASSIFICATION_BADGE[cls.id] || CLASSIFICATION_BADGE.occasional
                            }`}
                          >
                            {cls.label}
                          </span>
                          <span className="text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
                            {cls.category}
                          </span>
                        </div>
                        <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                          {cls.reason}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-4 flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-[11px] text-slate-500 dark:border-[#263449] dark:bg-[#111827]/60 dark:text-[#94A3B8]">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#38BDF8]" />
                  <span>
                    Classifications reflect measurable transaction cadence, volume, and structural interaction patterns only. They do not attribute real-world ownership or constitute a fraud verdict.
                  </span>
                </div>
              </div>

              {/* Key Behavioral Insights */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033] lg:col-span-7">
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-[#263449]">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      Key Behavioral Insights
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                      Dynamically derived from verified metrics and explainable formulas
                    </p>
                  </div>
                </div>

                <div className="mt-4 space-y-3">
                  {profile.behavioralInsights.map((ins) => (
                    <div
                      key={ins.id}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-[#263449] dark:bg-[#111827]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
                          {ins.title}
                        </span>
                        {ins.metricValue && (
                          <span className="rounded-full border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#0284C7] dark:text-[#38BDF8]">
                            {ins.metricValue}
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                        {ins.statement}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                        Basis: {ins.explanation}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Section 3: Transaction Activity History */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]">
              <div className="border-b border-slate-200 pb-4 dark:border-[#263449]">
                <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  Transaction Activity History
                </h2>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  Observed lifespan, cadence, active vs inactive periods, and frequency over time
                </p>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                  <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Activity Duration</span>
                  <p className="mt-1 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                    {profile.activityDuration.label}
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                  <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Avg Tx / Day</span>
                  <p className="mt-1 text-sm font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
                    {profile.activityFrequency.avgTransactionsPerDay !== null
                      ? profile.activityFrequency.avgTransactionsPerDay
                      : 'N/A'}
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                  <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Avg Tx / Week</span>
                  <p className="mt-1 text-sm font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
                    {profile.activityFrequency.avgTransactionsPerWeek !== null
                      ? profile.activityFrequency.avgTransactionsPerWeek
                      : 'N/A'}
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                  <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Active Days</span>
                  <p className="mt-1 text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {profile.activityFrequency.activeDaysCount}
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                  <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Inactive Days</span>
                  <p className="mt-1 text-sm font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
                    {profile.activityFrequency.inactiveDaysCount}
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                  <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Longest Inactivity Gap</span>
                  <p className="mt-1 text-sm font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
                    {profile.activityFrequency.longestGapDays} days
                  </p>
                </div>
              </div>

              {/* Charts: Activity Over Time + Activity Frequency */}
              <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4 dark:border-[#263449] dark:bg-[#111827]/60">
                  <h3 className="mb-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Transaction Activity Over Time
                  </h3>
                  <ActivityOverTimeChart data={profile.chartData.activityOverTime} />
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4 dark:border-[#263449] dark:bg-[#111827]/60">
                  <h3 className="mb-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Wallet Activity Frequency
                  </h3>
                  <ActivityFrequencyChart data={profile.chartData.activityFrequency} />
                </div>
              </div>

              {/* Active & Inactive Periods */}
              {(profile.activityFrequency.activePeriods?.length > 0 ||
                profile.activityFrequency.inactivePeriods?.length > 0) && (
                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-[#263449] dark:bg-[#111827]">
                    <p className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      Peak Active Dates
                    </p>
                    <div className="mt-2 space-y-1.5 text-xs">
                      {profile.activityFrequency.activePeriods.slice(0, 4).map((p) => (
                        <div key={p.date} className="flex items-center justify-between">
                          <span className="font-mono text-slate-600 dark:text-slate-300">{p.date}</span>
                          <span className="font-semibold text-[#14B8A6]">
                            {p.txCount} txs ({formatEth(p.volumeEth, 3)} {profile.unit})
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-[#263449] dark:bg-[#111827]">
                    <p className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      Notable Inactive Periods (7+ Day Gaps)
                    </p>
                    {profile.activityFrequency.inactivePeriods.length === 0 ? (
                      <p className="mt-2 text-xs text-slate-500 dark:text-[#94A3B8]">
                        No multi-week inactivity gaps observed within the retrieved history.
                      </p>
                    ) : (
                      <div className="mt-2 space-y-1.5 text-xs">
                        {profile.activityFrequency.inactivePeriods.slice(0, 4).map((g, idx) => (
                          <div key={`${g.start}-${idx}`} className="flex items-center justify-between">
                            <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                              {g.start.slice(0, 10)} → {g.end.slice(0, 10)}
                            </span>
                            <span className="font-semibold text-amber-500">{g.gapDays} days</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* Section 5 + Chart 3: Incoming vs Outgoing + Volume Over Time */}
            <IncomingVsOutgoingComparison
              flow={profile.flowAnalysis}
              chartData={profile.chartData.incomingVsOutgoing}
            />

            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]">
              <div className="mb-3">
                <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  Transaction Volume Over Time ({profile.unit})
                </h2>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  Daily incoming vs outgoing native {profile.unit} transferred
                </p>
              </div>
              <VolumeOverTimeChart data={profile.chartData.volumeOverTime} unit={profile.unit} />
            </div>

            {/* Section 6: Average Transaction Value Analysis */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]">
              <div className="border-b border-slate-200 pb-4 dark:border-[#263449]">
                <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  Average Transaction Value Analysis ({profile.unit})
                </h2>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  Distribution and summary statistics across confirmed native {profile.unit} transfers
                </p>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {[
                  { label: 'Avg Incoming', val: profile.valueStatistics.averageIncomingValue },
                  { label: 'Avg Outgoing', val: profile.valueStatistics.averageOutgoingValue },
                  { label: 'Overall Avg', val: profile.valueStatistics.overallAverageValue },
                  { label: 'Median Value', val: profile.valueStatistics.medianTransactionValue },
                  { label: 'Minimum Value', val: profile.valueStatistics.minTransactionValue },
                  { label: 'Maximum Value', val: profile.valueStatistics.maxTransactionValue },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]"
                  >
                    <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">{stat.label}</span>
                    <p className="mt-1 text-base font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
                      {stat.val !== null ? (
                        <>
                          {formatEth(stat.val, 4)}{' '}
                          <span className="text-[11px] font-medium text-slate-500">{profile.unit}</span>
                        </>
                      ) : (
                        'N/A'
                      )}
                    </p>
                  </div>
                ))}
              </div>

              <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4 dark:border-[#263449] dark:bg-[#111827]/60 lg:col-span-7">
                  <h3 className="mb-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Transaction Value Distribution ({profile.unit})
                  </h3>
                  <ValueDistributionChart data={profile.chartData.valueDistribution} unit={profile.unit} />
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4 dark:border-[#263449] dark:bg-[#111827]/60 lg:col-span-5">
                  <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Historically Large Transfers (vs Wallet History)
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    Transfers significantly larger than this wallet’s historical average/median (statistical observation, not a fraud verdict).
                  </p>

                  {profile.valueStatistics.largeTransactions.length === 0 ? (
                    <div className="mt-4 flex h-44 items-center justify-center rounded-lg border border-dashed border-slate-200 px-4 text-center text-xs text-slate-500 dark:border-[#263449] dark:text-[#94A3B8]">
                      No unusually large transfers detected relative to the wallet’s own historical baseline.
                    </div>
                  ) : (
                    <div className="mt-3 max-h-56 space-y-2 overflow-y-auto pr-1">
                      {profile.valueStatistics.largeTransactions.map((tx) => (
                        <div
                          key={tx.hash}
                          className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs dark:border-[#263449] dark:bg-[#172033]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-bold text-[#38BDF8]">
                              {formatEth(tx.valueEth, 4)} {profile.unit}
                            </span>
                            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-300">
                              {tx.ratioToAverage}x avg
                            </span>
                          </div>
                          <p className="mt-1 font-mono text-[10px] text-slate-500 dark:text-[#94A3B8]">
                            {tx.direction.toUpperCase()} · {shortenAddress(tx.hash, 8, 6)} ·{' '}
                            {tx.timestamp ? formatDateShort(tx.timestamp) : 'No timestamp'}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Section 4: Counterparty Analysis & Top Interacted Wallets */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]">
              <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 dark:border-[#263449] sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    Counterparty Analysis &amp; Top Interacted Wallets
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    Pseudonymous on-chain addresses interacting with this wallet (frequency does not imply suspicion)
                  </p>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={cpSearch}
                    onChange={(e) => {
                      setCpSearch(e.target.value);
                      setCpPage(1);
                    }}
                    placeholder="Filter counterparty address..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder-slate-400 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
                  />
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                  <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Unique Counterparties</span>
                  <p className="mt-1 text-lg font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
                    {profile.counterpartySummary.totalUniqueCounterparties}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                  <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Incoming Counterparties</span>
                  <p className="mt-1 text-lg font-bold tabular-nums text-[#14B8A6]">
                    {profile.counterpartySummary.incomingCounterpartiesCount}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                  <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Outgoing Counterparties</span>
                  <p className="mt-1 text-lg font-bold tabular-nums text-[#38BDF8]">
                    {profile.counterpartySummary.outgoingCounterpartiesCount}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                  <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Most Frequent Address</span>
                  <p className="mt-1 font-mono text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                    {profile.counterpartySummary.mostFrequentCounterparty
                      ? `${profile.counterpartySummary.mostFrequentCounterparty.shortAddress} (${profile.counterpartySummary.mostFrequentCounterparty.transactionCount})`
                      : 'N/A'}
                  </p>
                </div>
              </div>

              {/* Top Counterparties Bar Chart */}
              <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50/50 p-4 dark:border-[#263449] dark:bg-[#111827]/60">
                <h3 className="mb-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Top Counterparties (Incoming vs Outgoing Transactions)
                </h3>
                <TopCounterpartiesChart
                  data={profile.chartData.topCounterparties}
                  unit={profile.unit}
                />
              </div>

              {/* Top Interacted Wallets Table */}
              <div className="mt-5 overflow-hidden rounded-lg border border-slate-200 dark:border-[#263449]">
                {paginatedCounterparties.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-[#94A3B8]">
                    No counterparty interactions found matching your criteria.
                  </div>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
                          <tr>
                            <th className="px-4 py-3">Wallet Address</th>
                            <th className="px-4 py-3">Transaction Count</th>
                            <th className="px-4 py-3">Incoming Count</th>
                            <th className="px-4 py-3">Outgoing Count</th>
                            <th className="px-4 py-3">Total Interaction Volume</th>
                            <th className="px-4 py-3">Last Interaction Date</th>
                            <th className="px-4 py-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-[#263449]">
                          {paginatedCounterparties.map((cp) => (
                            <tr
                              key={cp.walletAddress}
                              className="transition-colors hover:bg-slate-50 dark:hover:bg-[#111827]/60"
                            >
                              <td className="px-4 py-3 font-mono font-medium text-slate-900 dark:text-[#F8FAFC]">
                                <div className="flex items-center gap-1.5">
                                  <span title={cp.walletAddress}>{cp.shortAddress}</span>
                                  {cp.isContractInteraction && (
                                    <span className="rounded border border-[#14B8A6]/30 bg-[#14B8A6]/10 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-[#0F766E] dark:text-[#14B8A6]">
                                      Contract
                                    </span>
                                  )}
                                  <CopyButton
                                    value={cp.walletAddress}
                                    label="Copy counterparty address"
                                    toastMessage="Counterparty address copied"
                                  />
                                </div>
                              </td>
                              <td className="px-4 py-3 font-mono font-semibold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
                                {cp.transactionCount}
                              </td>
                              <td className="px-4 py-3 font-mono tabular-nums text-[#0F766E] dark:text-[#14B8A6]">
                                {cp.incomingCount}
                              </td>
                              <td className="px-4 py-3 font-mono tabular-nums text-[#0284C7] dark:text-[#38BDF8]">
                                {cp.outgoingCount}
                              </td>
                              <td className="px-4 py-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                {formatEth(cp.totalInteractionVolume, 4)} {profile.unit}
                              </td>
                              <td className="px-4 py-3 text-slate-600 dark:text-[#94A3B8]">
                                {cp.lastInteractionDate
                                  ? formatDateTime(cp.lastInteractionDate)
                                  : 'Unavailable'}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenCounterpartyProfile(cp.walletAddress)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                                  >
                                    <UserCheck className="h-3 w-3" />
                                    Profile
                                  </button>
                                  <Link
                                    to={`/analyze?address=${encodeURIComponent(cp.walletAddress)}&chain=${profile.blockchain}&autorun=1`}
                                    className="inline-flex items-center gap-1 rounded-lg bg-[#38BDF8]/15 px-2.5 py-1 text-[11px] font-semibold text-[#0284C7] transition hover:bg-[#38BDF8]/25 dark:text-[#38BDF8]"
                                  >
                                    <SearchCheck className="h-3 w-3" />
                                    Analyze
                                  </Link>
                                  <Link
                                    to={`/contracts?address=${encodeURIComponent(cp.walletAddress)}&chain=${profile.blockchain}&autorun=1`}
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#14B8A6]/30 bg-[#14B8A6]/10 px-2.5 py-1 text-[11px] font-semibold text-[#0F766E] transition hover:bg-[#14B8A6]/20 dark:text-[#14B8A6]"
                                  >
                                    <FileCode2 className="h-3 w-3" />
                                    Contract
                                  </Link>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <Pagination
                      currentPage={cpPage}
                      totalItems={filteredCounterparties.length}
                      pageSize={cpPageSize}
                      onPageChange={setCpPage}
                    />
                  </>
                )}
              </div>
            </section>

            {/* Separate ERC-20 Token Transfer Summary (Never mixed with native ETH) */}
            {profile.tokenActivity && profile.tokenActivity.totalTransfers > 0 && (
              <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-[#263449]">
                  <div className="flex items-center gap-2">
                    <Coins className="h-4 w-4 text-[#14B8A6]" />
                    <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      ERC-20 Token Transfers (Separated from {profile.unit})
                    </h2>
                  </div>
                  <span className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    {profile.tokenActivity.totalTransfers} transfers across{' '}
                    {profile.tokenActivity.uniqueTokens} token(s)
                  </span>
                </div>
                <p className="mt-2 text-xs text-slate-500 dark:text-[#94A3B8]">
                  {profile.tokenActivity.note}
                </p>

                <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200 dark:border-[#263449]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
                      <tr>
                        <th className="px-4 py-2.5">Token</th>
                        <th className="px-4 py-2.5">Transfers</th>
                        <th className="px-4 py-2.5">Incoming Amount</th>
                        <th className="px-4 py-2.5">Outgoing Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-[#263449]">
                      {profile.tokenActivity.tokens.map((tok) => (
                        <tr key={tok.tokenAddress || tok.tokenSymbol}>
                          <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-[#F8FAFC]">
                            {tok.tokenSymbol}
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {tok.transferCount} ({tok.incomingCount} in / {tok.outgoingCount} out)
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums text-[#14B8A6]">
                            {formatEth(tok.incomingAmount, 4)} {tok.tokenSymbol}
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums text-[#38BDF8]">
                            {formatEth(tok.outgoingAmount, 4)} {tok.tokenSymbol}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* Model-Supported XAI Summary (Distinct from Rule-Based Behavioral Insights) */}
            {matchingXai && (
              <section className="rounded-xl border border-violet-500/30 bg-violet-500/5 p-5 dark:bg-violet-500/10">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Brain className="h-4 w-4 text-violet-500" />
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                        Model-Supported Risk Attribution (Explainable AI)
                      </h2>
                      <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                        Distinct from rule-based profile insights · Method: {matchingXai.explanationMethod} ({matchingXai.modelVersion})
                      </p>
                    </div>
                  </div>
                  <Link
                    to={`/xai/${matchingXai.analysisId}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-violet-500"
                  >
                    Inspect Full XAI Breakdown
                  </Link>
                </div>
                <div className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
                  <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-[#263449] dark:bg-[#111827]">
                    <span className="text-slate-500 dark:text-[#94A3B8]">Latest Risk Score</span>
                    <p className="mt-0.5 font-mono font-bold text-slate-900 dark:text-[#F8FAFC]">
                      {matchingXai.riskScore} / 100 ({matchingXai.riskCategory})
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-[#263449] dark:bg-[#111827]">
                    <span className="text-slate-500 dark:text-[#94A3B8]">Top Risk-Driving Feature</span>
                    <p className="mt-0.5 font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      {matchingXai.topRiskFactor || 'None above baseline'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-[#263449] dark:bg-[#111827]">
                    <span className="text-slate-500 dark:text-[#94A3B8]">Attribution Source</span>
                    <p className="mt-0.5 font-medium text-slate-900 dark:text-[#F8FAFC]">
                      {matchingXai.mlModelAvailable ? 'Trained ML SHAP' : 'Rule-Based Attribution'}
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* Responsible Interpretation Footer */}
            <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-100/70 p-4 text-xs text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#38BDF8]" />
              <p className="leading-relaxed">
                <strong className="text-slate-900 dark:text-[#F8FAFC]">
                  Pseudonymity &amp; Behavioral Interpretation Notice:
                </strong>{' '}
                Blockchain addresses are pseudonymous. Activity classifications, large transfer highlights, and counterparty frequencies describe historical on-chain transaction behavior only and do not identify real-world owners or constitute proof of fraud.
              </p>
            </div>
          </motion.div>
        )}
      </div>

      <AddToWatchlistModal
        open={watchlistModalOpen}
        onClose={() => setWatchlistModalOpen(false)}
        initialAddress={profile?.walletAddress || address.trim()}
        initialChain={profile?.blockchain || chain}
      />
    </DashboardLayout>
  );
}
