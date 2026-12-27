import React, { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  BookmarkCheck,
  FolderOpen,
  GitCompare,
  History,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ModuleHeader } from '@/components/common/ModuleHeader';
import { DemoBanner } from '@/components/common/DemoBanner';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { WalletComparisonSkeleton } from '@/components/common/Skeleton';
import { WalletSelector } from '@/components/walletComparison/WalletSelector';
import { WalletComparisonCard } from '@/components/walletComparison/WalletComparisonCard';
import { RiskComparisonChart } from '@/components/walletComparison/RiskComparisonChart';
import { TransactionActivityComparison } from '@/components/walletComparison/TransactionActivityComparison';
import { CommonCounterpartyTable } from '@/components/walletComparison/CommonCounterpartyTable';
import { CounterpartyNetworkGraph } from '@/components/walletComparison/CounterpartyNetworkGraph';
import { FlowComparisonChart } from '@/components/walletComparison/FlowComparisonChart';
import { RiskIndicatorsComparison } from '@/components/walletComparison/RiskIndicatorsComparison';
import { ComparisonSummary } from '@/components/walletComparison/ComparisonSummary';
import { useSettings } from '@/context/SettingsContext';
import { useWatchlist } from '@/context/WatchlistContext';
import {
  analyzeWallet,
  getAnalysisHistory,
} from '@/services/walletService';
import {
  compareWalletsMulti,
  deleteComparisonHistory,
  getComparisonHistoryById,
  listComparisonHistory,
  saveComparisonHistory,
} from '@/services/walletComparisonService';
import {
  AnalysisHistoryItem,
} from '@/types/wallet';
import {
  ComparedWalletRiskSummary,
  ComparisonWalletInput,
  SavedComparisonRecord,
  WalletComparisonResponse,
} from '@/types/walletComparison';
import {
  LOW_RISK_DEMO_WALLET,
  PRIMARY_DEMO_WALLET,
  SECONDARY_DEMO_WALLET,
} from '@/data/demoData';
import { formatDateTime } from '@/utils/formatters';

export function WalletComparisonPage() {
  const { useDemoMode, setUseDemoMode } = useSettings();
  const { items: watchlistItems } = useWatchlist();
  const location = useLocation();

  const [selectedWallets, setSelectedWallets] = useState<ComparisonWalletInput[]>(() => {
    const state = location.state as { wallets?: ComparisonWalletInput[] } | null;
    if (state?.wallets && Array.isArray(state.wallets) && state.wallets.length > 0) {
      return state.wallets.slice(0, 4);
    }
    return [];
  });
  const [historyItems, setHistoryItems] = useState<AnalysisHistoryItem[]>([]);
  const [loadingSources, setLoadingSources] = useState(false);

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [comparing, setComparing] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [comparison, setComparison] = useState<WalletComparisonResponse | null>(null);
  const [analyzingAddress, setAnalyzingAddress] = useState<string | null>(null);

  // Comparison History state
  const [showHistoryPanel, setShowHistoryPanel] = useState(false);
  const [savedHistory, setSavedHistory] = useState<SavedComparisonRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveTitle, setSaveTitle] = useState('');
  const [saveNotes, setSaveNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SavedComparisonRecord | null>(null);

  const loadSources = useCallback(async () => {
    setLoadingSources(true);
    try {
      const history = await getAnalysisHistory({ useDemoMode });
      setHistoryItems(history);
    } catch {
      // Non-fatal: manual address entry and watchlist remain available
    } finally {
      setLoadingSources(false);
    }
  }, [useDemoMode]);

  const loadSavedComparisons = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await listComparisonHistory(1, 20, { useDemoMode });
      setSavedHistory(res.items);
    } catch {
      setSavedHistory([]);
    } finally {
      setLoadingHistory(false);
    }
  }, [useDemoMode]);

  useEffect(() => {
    loadSources();
    loadSavedComparisons();
  }, [loadSources, loadSavedComparisons]);

  const handleAddWallet = (candidate: ComparisonWalletInput): string | null => {
    const normalizedAddr = candidate.address.trim().toLowerCase();
    if (selectedWallets.length >= 4) {
      return 'Maximum of 4 wallets can be compared simultaneously.';
    }
    if (selectedWallets.some((w) => w.address.toLowerCase() === normalizedAddr)) {
      return 'This wallet is already selected. Duplicate wallets are not allowed.';
    }
    if (
      selectedWallets.length > 0 &&
      selectedWallets[0].network !== candidate.network
    ) {
      return `Incompatible network (${candidate.network}). All compared wallets must belong to ${selectedWallets[0].network}.`;
    }

    setSelectedWallets((prev) => [
      ...prev,
      { ...candidate, address: normalizedAddr },
    ]);
    return null;
  };

  const handleRemoveWallet = (address: string) => {
    const lower = address.toLowerCase();
    setSelectedWallets((prev) => prev.filter((w) => w.address.toLowerCase() !== lower));
  };

  const handleClearAll = () => {
    setSelectedWallets([]);
    setComparison(null);
    setApiError(null);
  };

  const handleLoadSampleWallets = () => {
    setSelectedWallets([
      {
        address: PRIMARY_DEMO_WALLET.toLowerCase(),
        network: 'ethereum',
        label: 'Primary Sample',
        source: 'history',
      },
      {
        address: SECONDARY_DEMO_WALLET.toLowerCase(),
        network: 'ethereum',
        label: 'Secondary Sample',
        source: 'history',
      },
      {
        address: LOW_RISK_DEMO_WALLET.toLowerCase(),
        network: 'ethereum',
        label: 'Low-Risk Sample',
        source: 'history',
      },
    ]);
    setApiError(null);
  };

  const runComparison = async (walletsToCompare = selectedWallets, analyzeMissing = false) => {
    if (walletsToCompare.length < 2) {
      toast.error('Please select at least 2 wallets to compare.');
      return;
    }

    if (startDate && endDate && startDate > endDate) {
      setApiError('Start date cannot be later than end date.');
      return;
    }

    setComparing(true);
    setApiError(null);
    try {
      const result = await compareWalletsMulti(
        {
          wallets: walletsToCompare,
          filters: {
            startDate: startDate || null,
            endDate: endDate || null,
          },
          analyzeMissing,
        },
        { useDemoMode }
      );
      setComparison(result);
      toast.success(`Compared ${result.metadata.comparedWallets} wallets`);
    } catch (err) {
      setApiError(
        err instanceof Error ? err.message : 'Unable to complete wallet comparison.'
      );
    } finally {
      setComparing(false);
    }
  };

  const handleAnalyzeMissingSingle = async (wallet: ComparedWalletRiskSummary) => {
    setAnalyzingAddress(wallet.address);
    try {
      const analyzed = await analyzeWallet(
        { wallet_address: wallet.address, chain: wallet.network },
        { useDemoMode }
      );
      const updatedSelection = selectedWallets.map((w) =>
        w.address.toLowerCase() === wallet.address.toLowerCase()
          ? { ...w, analysisId: analyzed.analysisId }
          : w
      );
      setSelectedWallets(updatedSelection);
      await loadSources();
      await runComparison(updatedSelection, false);
      toast.success(`Analysis completed for ${wallet.shortAddress}`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to analyze wallet.'
      );
    } finally {
      setAnalyzingAddress(null);
    }
  };

  const handleSaveComparison = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!saveTitle.trim()) {
      toast.error('Please enter a title for this comparison.');
      return;
    }
    setSaving(true);
    try {
      await saveComparisonHistory(
        {
          title: saveTitle.trim(),
          notes: saveNotes.trim(),
          wallets: selectedWallets,
          filters: {
            startDate: startDate || null,
            endDate: endDate || null,
          },
        },
        { useDemoMode }
      );
      toast.success('Comparison saved to history');
      setSaveModalOpen(false);
      setSaveTitle('');
      setSaveNotes('');
      await loadSavedComparisons();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Unable to save comparison.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleReopenSaved = async (record: SavedComparisonRecord) => {
    setComparing(true);
    setApiError(null);
    try {
      const { savedComparison, comparison: loadedComparison } =
        await getComparisonHistoryById(record.id, { useDemoMode });
      setSelectedWallets(
        savedComparison.wallets.map((w) => ({
          address: w.address,
          network: w.network,
          analysisId: w.analysisId,
          label: w.label || undefined,
          source: 'saved',
        }))
      );
      setStartDate(
        savedComparison.filters.startDate
          ? savedComparison.filters.startDate.slice(0, 10)
          : ''
      );
      setEndDate(
        savedComparison.filters.endDate
          ? savedComparison.filters.endDate.slice(0, 10)
          : ''
      );
      setComparison(loadedComparison);
      setShowHistoryPanel(false);
      toast.success(`Loaded "${savedComparison.title}"`);
    } catch (err) {
      setApiError(
        err instanceof Error ? err.message : 'Unable to reopen saved comparison.'
      );
    } finally {
      setComparing(false);
    }
  };

  const handleConfirmDeleteSaved = async () => {
    if (!deleteTarget) return;
    try {
      await deleteComparisonHistory(deleteTarget.id, { useDemoMode });
      toast.success('Saved comparison deleted');
      setDeleteTarget(null);
      await loadSavedComparisons();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to delete saved comparison.'
      );
    }
  };

  const walletGridCols =
    comparison?.wallets.length === 4
      ? 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4'
      : comparison?.wallets.length === 3
        ? 'grid-cols-1 md:grid-cols-3'
        : 'grid-cols-1 md:grid-cols-2';

  return (
    <DashboardLayout
      title="Wallet Comparison"
      subtitle="Compare wallet behavior, risk profiles and transaction patterns."
    >
      <div className="space-y-6">
        <ModuleHeader
          icon={GitCompare}
          badge="Multi-Wallet Intelligence"
          title="Wallet Comparison"
          description="Compare wallet behavior, risk profiles and transaction patterns across 2 to 4 blockchain addresses simultaneously."
          accent="amber"
          actions={
            <>
              <button
                type="button"
                onClick={() => setShowHistoryPanel((v) => !v)}
                className="wra-btn-secondary"
              >
                <History className="h-3.5 w-3.5" />
                Saved History ({savedHistory.length})
              </button>
              {comparison && (
                <button
                  type="button"
                  onClick={() => setSaveModalOpen(true)}
                  className="wra-btn-primary"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save Comparison
                </button>
              )}
              <button
                type="button"
                onClick={handleClearAll}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFC400] px-4 py-2 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-[#FFBF00]"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Comparison
              </button>
            </>
          }
        />

        {useDemoMode && (
          <DemoBanner text="DEMO DATA — Multi-wallet comparison is operating on illustrative local sample data. Disable Demo Mode in Settings to query your live backend records." />
        )}

        {/* Saved Comparisons History Drawer */}
        {showHistoryPanel && (
          <section className="wra-card p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookmarkCheck className="h-4 w-4 text-amber-500" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Saved Comparison History
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowHistoryPanel(false)}
                aria-label="Close saved history"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1A2640]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {loadingHistory ? (
              <p className="mt-3 text-xs text-slate-500">Loading saved comparisons...</p>
            ) : savedHistory.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                No saved comparisons yet. Run a comparison and click "Save Comparison" to bookmark it here.
              </p>
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {savedHistory.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 text-xs dark:border-[#1E2D47] dark:bg-[#0D1526]"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-bold text-slate-900 dark:text-white">
                          {item.title}
                        </p>
                        <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600 dark:bg-[#131E34] dark:text-slate-300">
                          {item.network}
                        </span>
                      </div>
                      {item.notes && (
                        <p className="mt-1 line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">
                          {item.notes}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap gap-1">
                        {item.wallets.map((w) => (
                          <span
                            key={w.address}
                            className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] dark:border-[#263654] dark:bg-[#131E34]"
                          >
                            {w.shortAddress}
                          </span>
                        ))}
                      </div>
                      <p className="mt-2 text-[10px] text-slate-400">
                        Saved {formatDateTime(item.createdAt)}
                      </p>
                    </div>

                    <div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-200/70 pt-2.5 dark:border-[#1E2D47]">
                      <button
                        type="button"
                        onClick={() => handleReopenSaved(item)}
                        className="wra-btn-secondary px-2.5 py-1 text-[11px]"
                      >
                        <FolderOpen className="h-3 w-3" />
                        Reopen
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(item)}
                        aria-label={`Delete ${item.title}`}
                        className="rounded-lg border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-600 transition hover:bg-red-50 dark:border-red-500/30 dark:text-red-400 dark:hover:bg-red-500/10"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Wallet Selector */}
        <WalletSelector
          selectedWallets={selectedWallets}
          onAddWallet={handleAddWallet}
          onRemoveWallet={handleRemoveWallet}
          onClearAll={handleClearAll}
          historyItems={historyItems}
          watchlistItems={watchlistItems}
          loadingSources={loadingSources}
          startDate={startDate}
          endDate={endDate}
          onStartDateChange={setStartDate}
          onEndDateChange={setEndDate}
          onCompare={() => runComparison()}
          comparing={comparing}
          onLoadSample={handleLoadSampleWallets}
        />

        {/* Loading State */}
        {comparing && <WalletComparisonSkeleton />}

        {/* Error State */}
        {!comparing && apiError && (
          <ErrorState
            message={apiError}
            onRetry={() => runComparison()}
            onUseDemo={() => setUseDemoMode(true)}
          />
        )}

        {/* Empty State when fewer than 2 wallets are selected */}
        {!comparing && !apiError && !comparison && selectedWallets.length < 2 && (
          <EmptyState
            icon={<GitCompare className="h-5 w-5" />}
            title="Select 2 to 4 Wallets to Begin Comparison"
            description="Choose wallets from your analysis history, Watchlist, or enter compatible addresses manually above. Once at least two wallets are selected, click Compare Wallets."
          />
        )}

        {/* Comparison Results */}
        {!comparing && !apiError && comparison && (
          <div className="space-y-6">
            {/* Risk Score Comparison Cards + Chart */}
            <section className="space-y-5">
              <div className={`grid gap-4 ${walletGridCols}`}>
                {comparison.wallets.map((wallet, idx) => (
                  <WalletComparisonCard
                    key={wallet.address}
                    wallet={wallet}
                    index={idx}
                    onAnalyzeMissing={handleAnalyzeMissingSingle}
                    analyzingAddress={analyzingAddress}
                  />
                ))}
              </div>

              <RiskComparisonChart
                wallets={comparison.riskComparison.wallets}
                scoreSpread={comparison.riskComparison.scoreSpread}
                disclaimer={comparison.riskComparison.disclaimer}
              />
            </section>

            {/* Transaction Activity Comparison */}
            <TransactionActivityComparison
              wallets={comparison.activityComparison.wallets}
              timeline={comparison.activityComparison.timeline}
              nativeSymbol={comparison.activityComparison.nativeSymbol}
              coverageDifferences={comparison.activityComparison.coverageDifferences}
              unitSeparationNote={comparison.activityComparison.unitSeparationNote}
            />

            {/* Common Counterparty Detection (Table + Network Graph) */}
            <CommonCounterpartyTable
              counterparties={comparison.commonCounterparties}
              totalCount={comparison.metadata.totalCommonCounterparties}
              disclaimer={comparison.counterpartyDisclaimer}
            />

            <CounterpartyNetworkGraph
              nodes={comparison.counterpartyGraph.nodes}
              edges={comparison.counterpartyGraph.edges}
              truncated={comparison.counterpartyGraph.truncated}
            />

            {/* Incoming & Outgoing Pattern Comparison */}
            <FlowComparisonChart
              wallets={comparison.flowComparison.wallets}
              nativeSymbol={comparison.flowComparison.nativeSymbol}
            />

            {/* Risk Indicators Comparison */}
            <RiskIndicatorsComparison
              indicators={comparison.riskIndicators}
              wallets={comparison.wallets}
            />

            {/* Comparison Summary */}
            <ComparisonSummary summary={comparison.summary} />

            {/* Behavioral Fingerprinting Cross-Link */}
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs dark:border-amber-500/25 dark:bg-amber-950/20">
              <p className="font-bold text-amber-950 dark:text-amber-200">
                Compare Individual Behavioral Fingerprints
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {comparison.wallets.map((w) => (
                  <Link
                    key={w.address}
                    to={`/wallet-behavioral-fingerprinting?address=${encodeURIComponent(w.address)}&chain=${encodeURIComponent(w.network || 'ethereum')}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-mono text-[11px] font-semibold text-slate-900 hover:bg-amber-100 dark:border-amber-500/30 dark:bg-[#131E34] dark:text-white"
                  >
                    {w.address.slice(0, 6)}...{w.address.slice(-4)} Fingerprint →
                  </Link>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Save Comparison Modal */}
      {saveModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveComparison}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-[#263654] dark:bg-[#131E34]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Save Comparison to History
              </h3>
              <button
                type="button"
                onClick={() => setSaveModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-[#0D1526]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label
                  htmlFor="save-comparison-title"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Title
                </label>
                <input
                  id="save-comparison-title"
                  type="text"
                  required
                  maxLength={140}
                  value={saveTitle}
                  onChange={(e) => setSaveTitle(e.target.value)}
                  placeholder="e.g., Relay Cluster Suspects (3 Wallets)"
                  className="wra-input"
                />
              </div>

              <div>
                <label
                  htmlFor="save-comparison-notes"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Notes (Optional)
                </label>
                <textarea
                  id="save-comparison-notes"
                  rows={3}
                  maxLength={1000}
                  value={saveNotes}
                  onChange={(e) => setSaveNotes(e.target.value)}
                  placeholder="Add investigative context or observations..."
                  className="wra-input"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSaveModalOpen(false)}
                className="wra-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="wra-btn-primary"
              >
                {saving ? 'Saving...' : 'Save Comparison'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Saved Comparison Confirmation */}
      <ConfirmationModal
        open={Boolean(deleteTarget)}
        title="Delete Saved Comparison"
        description={`Are you sure you want to remove "${deleteTarget?.title ?? ''}" from your saved comparison history?`}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={handleConfirmDeleteSaved}
        onCancel={() => setDeleteTarget(null)}
      />
    </DashboardLayout>
  );
}
