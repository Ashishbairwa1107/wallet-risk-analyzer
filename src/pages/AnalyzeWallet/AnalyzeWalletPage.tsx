import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BookmarkPlus, Database, Play, SearchCheck, ShieldAlert, Sparkles } from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { WalletInput } from '@/components/wallet/WalletInput';
import { BlockchainSelector } from '@/components/wallet/BlockchainSelector';
import { ANALYSIS_STAGES, LoadingAnalysis } from '@/components/wallet/LoadingAnalysis';
import { DemoBanner } from '@/components/common/DemoBanner';
import { ErrorState } from '@/components/common/ErrorState';
import { ModuleHeader } from '@/components/common/ModuleHeader';
import { AddToWatchlistModal } from '@/components/watchlist/AddToWatchlistModal';
import { useSettings } from '@/context/SettingsContext';
import { useWatchlist } from '@/context/WatchlistContext';
import { useNotifications } from '@/context/NotificationContext';
import { BlockchainNetworkId } from '@/types/wallet';
import { validateWalletAddress } from '@/utils/validators';
import { analyzeWallet, saveAnalysisLocally } from '@/services/walletService';
import { recordDemoAnalysisNotifications } from '@/services/notificationService';
import { isApiConfigured } from '@/services/api';
import {
  LOW_RISK_DEMO_WALLET,
  PRIMARY_DEMO_WALLET,
  SECONDARY_DEMO_WALLET,
} from '@/data/demoData';
import { toast } from 'sonner';

const SAMPLE_PRESETS = [
  {
    label: 'High-Risk Pattern Sample',
    address: PRIMARY_DEMO_WALLET,
    note: 'Pass-through bursts & flagged relay links',
  },
  {
    label: 'Medium-Risk Pattern Sample',
    address: SECONDARY_DEMO_WALLET,
    note: 'Routine DeFi + single indirect relay exposure',
  },
  {
    label: 'Low-Risk Pattern Sample',
    address: LOW_RISK_DEMO_WALLET,
    note: 'Steady transfer cadence, zero flagged links',
  },
];

export function AnalyzeWalletPage() {
  const [searchParams] = useSearchParams();
  const { settings, useDemoMode, setUseDemoMode } = useSettings();
  const { refreshWatchlist } = useWatchlist();
  const { refreshNotifications } = useNotifications();

  const [address, setAddress] = useState(searchParams.get('address') ?? '');
  const [chain, setChain] = useState<BlockchainNetworkId>(
    (searchParams.get('chain') as BlockchainNetworkId) || settings.defaultChain
  );
  const [validationError, setValidationError] = useState<string | undefined>();
  const [apiError, setApiError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [stageIndex, setStageIndex] = useState(0);
  const [watchlistModalOpen, setWatchlistModalOpen] = useState(false);

  const navigate = useNavigate();
  const apiReady = isApiConfigured();

  const runAnalysis = async (targetAddress: string, targetChain: BlockchainNetworkId) => {
    const check = validateWalletAddress(targetAddress, targetChain);
    if (!check.valid) {
      setValidationError(check.error);
      return;
    }

    setValidationError(undefined);
    setApiError(null);
    setAnalyzing(true);
    setStageIndex(0);

    try {
      // Progress smoothly through pipeline stages for clear user feedback
      for (let i = 0; i < ANALYSIS_STAGES.length - 1; i++) {
        setStageIndex(i);
        await new Promise((r) => setTimeout(r, 320));
      }
      setStageIndex(ANALYSIS_STAGES.length - 1);

      const result = await analyzeWallet(
        { wallet_address: targetAddress.trim(), chain: targetChain },
        { useDemoMode, thresholds: settings.riskThresholds }
      );

      if (result.dataSource === 'demo') {
        await saveAnalysisLocally(result);
        recordDemoAnalysisNotifications(result);
      }
      await Promise.all([refreshWatchlist(), refreshNotifications()]);
      await new Promise((r) => setTimeout(r, 220));

      toast.success(
        result.dataSource === 'demo'
          ? 'Illustrative demo analysis generated'
          : 'Wallet risk analysis completed'
      );
      navigate(`/results/${result.analysisId}`, { state: { result } });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Analysis failed.';
      setApiError(msg);
      toast.error(msg);
    } finally {
      setAnalyzing(false);
    }
  };

  useEffect(() => {
    const prefilled = searchParams.get('address');
    const autorun = searchParams.get('autorun');
    if (prefilled && autorun === '1') {
      runAnalysis(prefilled, chain);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runAnalysis(address, chain);
  };

  const handleLoadSample = (sampleAddress = PRIMARY_DEMO_WALLET) => {
    setAddress(sampleAddress);
    setChain('ethereum');
    setValidationError(undefined);
    setApiError(null);
    toast.info('Loaded sample wallet address');
  };

  return (
    <DashboardLayout
      title="Analyze Wallet"
      subtitle="Submit a public blockchain wallet address to inspect transaction patterns and potential risk indicators"
    >
      <div className="mx-auto max-w-4xl space-y-6">
        <ModuleHeader
          icon={SearchCheck}
          badge="Wallet Risk Analysis"
          title="Behavioral & ML Wallet Risk Scanner"
          description="Submit any public EVM address to extract transfer cadence, counterparty topology, and machine learning risk indicators."
          accent="blue"
        />

        {useDemoMode && (
          <DemoBanner text="DEMO DATA MODE — No live backend API is active. Analyses will display clearly labelled illustrative results." />
        )}

        {/* Source Mode Selector */}
        <div className="wra-card flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-blue-500/12 p-2.5 text-blue-600 dark:bg-sky-500/15 dark:text-sky-400">
              <Database className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                Analysis Data Source
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {apiReady
                  ? 'Backend endpoint configured via VITE_API_BASE_URL.'
                  : 'VITE_API_BASE_URL not configured — Demo Mode is recommended.'}
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs dark:border-[#263654] dark:bg-[#0D1526]">
            <button
              type="button"
              onClick={() => setUseDemoMode(true)}
              className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                useDemoMode
                  ? 'bg-white text-blue-600 shadow-sm dark:bg-[#131E34] dark:text-sky-400'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Demo Mode
            </button>
            <button
              type="button"
              onClick={() => setUseDemoMode(false)}
              className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                !useDemoMode
                  ? 'bg-white text-emerald-600 shadow-sm dark:bg-[#131E34] dark:text-emerald-400'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Backend API
            </button>
          </div>
        </div>

        {/* Input Form Card */}
        <form onSubmit={handleSubmit} className="wra-card p-6">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Wallet Analysis Parameters
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Enter a valid 42-character EVM public address starting with 0x.
          </p>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="sm:col-span-8">
              <WalletInput
                value={address}
                onChange={(val) => {
                  setAddress(val);
                  if (validationError) setValidationError(undefined);
                }}
                error={validationError}
                disabled={analyzing}
                label="Wallet Address"
                placeholder="0x7a3d91b4c2e8f0519a6d33b8472e1c4095f1e28a"
              />
            </div>

            <div className="sm:col-span-4">
              <BlockchainSelector
                value={chain}
                onChange={setChain}
                disabled={analyzing}
                label="Blockchain Network"
              />
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button type="submit" disabled={analyzing} className="wra-btn-primary px-5 py-2.5 text-sm">
              <SearchCheck className="h-4 w-4" />
              {analyzing ? 'Analyzing...' : 'Analyze Wallet'}
            </button>

            <button
              type="button"
              disabled={analyzing}
              onClick={() => handleLoadSample(PRIMARY_DEMO_WALLET)}
              className="wra-btn-secondary px-4 py-2.5 text-sm"
            >
              <Sparkles className="h-4 w-4 text-blue-600 dark:text-sky-400" />
              Sample Wallet
            </button>

            <button
              type="button"
              disabled={analyzing}
              onClick={() => setWatchlistModalOpen(true)}
              className="wra-btn-secondary px-4 py-2.5 text-sm"
            >
              <BookmarkPlus className="h-4 w-4 text-emerald-500" />
              Add to Watchlist
            </button>
          </div>
        </form>

        {/* Pipeline Progress Animation */}
        {analyzing && <LoadingAnalysis currentStage={stageIndex} walletAddress={address.trim()} />}

        {/* API Error */}
        {apiError && !analyzing && (
          <ErrorState
            title="Backend Connection Unavailable"
            message={apiError}
            onRetry={() => runAnalysis(address, chain)}
            onUseDemo={() => {
              setUseDemoMode(true);
              toast.info('Switched to Demo Mode');
            }}
          />
        )}

        {/* Quick Sample Wallet Cards */}
        <div className="wra-card p-6">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Illustrative Sample Wallets (For Testing)
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Select any sample profile below to inspect how different behavioral patterns render in
            the result dashboard.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
            {SAMPLE_PRESETS.map((preset, idx) => {
              const cardTint =
                idx === 0
                  ? 'border-red-200/80 bg-gradient-to-br from-red-50/70 to-white hover:border-red-400 dark:border-red-500/25 dark:from-red-950/25 dark:to-[#0D1526]'
                  : idx === 1
                    ? 'border-amber-200/80 bg-gradient-to-br from-amber-50/70 to-white hover:border-amber-400 dark:border-amber-500/25 dark:from-amber-950/25 dark:to-[#0D1526]'
                    : 'border-emerald-200/80 bg-gradient-to-br from-emerald-50/70 to-white hover:border-emerald-400 dark:border-emerald-500/25 dark:from-emerald-950/25 dark:to-[#0D1526]';
              return (
                <button
                  key={preset.address}
                  type="button"
                  disabled={analyzing}
                  onClick={() => handleLoadSample(preset.address)}
                  className={`flex flex-col items-start rounded-xl border p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${cardTint}`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      {preset.label}
                    </span>
                    <Play className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />
                  </div>
                  <span className="mt-1.5 font-mono text-[11px] font-semibold text-blue-600 dark:text-sky-400">
                    {preset.address.slice(0, 10)}...{preset.address.slice(-6)}
                  </span>
                  <span className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                    {preset.note}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Academic Note */}
        <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600 dark:border-[#263449] dark:bg-[#172033] dark:text-[#94A3B8]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#38BDF8]" />
          <p>
            Wallet Risk Analyzer evaluates publicly available transaction features using machine
            learning. Automated risk scores highlight statistical anomalies and are not proof of
            wrongdoing or illicit activity.
          </p>
        </div>
      </div>

      <AddToWatchlistModal
        open={watchlistModalOpen}
        onClose={() => setWatchlistModalOpen(false)}
        initialAddress={address.trim()}
        initialChain={chain}
      />
    </DashboardLayout>
  );
}
