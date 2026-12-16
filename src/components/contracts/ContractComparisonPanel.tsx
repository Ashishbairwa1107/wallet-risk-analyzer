import { useState } from 'react';
import { AlertTriangle, GitCompare } from 'lucide-react';
import {
  BlockchainNetworkId,
  ContractComparisonResult,
  ContractHistoryItem,
} from '@/types/wallet';
import { WalletInput } from '@/components/wallet/WalletInput';
import { BlockchainSelector } from '@/components/wallet/BlockchainSelector';
import { WalletComparisonSkeleton } from '@/components/common/Skeleton';
import { compareSmartContracts } from '@/services/contractService';
import { validateWalletAddress } from '@/utils/validators';
import { shortenAddress } from '@/utils/formatters';
import { toast } from 'sonner';

interface ContractComparisonPanelProps {
  historyItems: ContractHistoryItem[];
  defaultChain: BlockchainNetworkId;
  useDemoMode: boolean;
}

export function ContractComparisonPanel({
  historyItems,
  defaultChain,
  useDemoMode,
}: ContractComparisonPanelProps) {
  const [mode, setMode] = useState<'addresses' | 'history'>('addresses');
  const [addressA, setAddressA] = useState('');
  const [addressB, setAddressB] = useState('');
  const [chain, setChain] = useState<BlockchainNetworkId>(defaultChain);
  const [idA, setIdA] = useState('');
  const [idB, setIdB] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [comparison, setComparison] = useState<ContractComparisonResult | null>(null);

  const handleCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'addresses') {
      const checkA = validateWalletAddress(addressA, chain);
      const checkB = validateWalletAddress(addressB, chain);
      if (!checkA.valid || !checkB.valid) {
        setError(checkA.error || checkB.error || 'Please enter two valid contract addresses.');
        return;
      }
      if (addressA.trim().toLowerCase() === addressB.trim().toLowerCase()) {
        setError('Please enter two distinct contract addresses to compare.');
        return;
      }
    } else {
      if (!idA || !idB) {
        setError('Select two saved contract analyses from history.');
        return;
      }
      if (idA === idB) {
        setError('Select two distinct saved analyses to compare.');
        return;
      }
    }

    setLoading(true);
    try {
      const res = await compareSmartContracts(
        mode === 'history'
          ? { analysisIdA: idA, analysisIdB: idB }
          : { contractAddressA: addressA.trim(), contractAddressB: addressB.trim(), blockchain: chain },
        { useDemoMode }
      );
      setComparison(res);
      toast.success('Contract comparison complete');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to compare contracts.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleCompare}
        className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-[#263449]">
          <div className="flex items-center gap-2">
            <GitCompare className="h-4 w-4 text-[#38BDF8]" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Compare Two Smart Contracts
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                Compare risk scores, vulnerability counts, verification status, permissions, and unique/common findings
              </p>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setMode('addresses')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                mode === 'addresses'
                  ? 'bg-[#38BDF8] text-slate-950'
                  : 'border border-slate-200 bg-slate-50 text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]'
              }`}
            >
              By Address
            </button>
            <button
              type="button"
              onClick={() => setMode('history')}
              disabled={historyItems.length < 2}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50 ${
                mode === 'history'
                  ? 'bg-[#38BDF8] text-slate-950'
                  : 'border border-slate-200 bg-slate-50 text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]'
              }`}
            >
              From History ({historyItems.length})
            </button>
          </div>
        </div>

        {mode === 'addresses' ? (
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <WalletInput
                id="cmp-contract-a"
                label="Contract A Address"
                value={addressA}
                onChange={setAddressA}
                placeholder="0x..."
              />
            </div>
            <div className="lg:col-span-5">
              <WalletInput
                id="cmp-contract-b"
                label="Contract B Address"
                value={addressB}
                onChange={setAddressB}
                placeholder="0x..."
              />
            </div>
            <div className="lg:col-span-2">
              <BlockchainSelector
                id="cmp-contract-chain"
                label="Network"
                value={chain}
                onChange={setChain}
              />
            </div>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Saved Analysis A
              </label>
              <select
                value={idA}
                onChange={(e) => setIdA(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              >
                <option value="">Select Contract A...</option>
                {historyItems.map((h) => (
                  <option key={h.analysisId} value={h.analysisId}>
                    {h.contractName || shortenAddress(h.normalizedAddress)} — {h.riskScore}/100 ({h.verificationStatus})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Saved Analysis B
              </label>
              <select
                value={idB}
                onChange={(e) => setIdB(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              >
                <option value="">Select Contract B...</option>
                {historyItems.map((h) => (
                  <option key={h.analysisId} value={h.analysisId}>
                    {h.contractName || shortenAddress(h.normalizedAddress)} — {h.riskScore}/100 ({h.verificationStatus})
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {error && (
          <p className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
            {error}
          </p>
        )}

        <div className="mt-4 flex justify-end">
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-50"
          >
            <GitCompare className="h-3.5 w-3.5" />
            {loading ? 'Comparing...' : 'Compare Contracts'}
          </button>
        </div>
      </form>

      {loading && <WalletComparisonSkeleton />}

      {!loading && comparison && (
        <div className="space-y-4">
          {!comparison.directlyComparable && comparison.compatibilityWarnings.length > 0 && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <div>
                <p className="font-semibold">
                  Scores Are Not Directly Equivalent Across These Two Contracts
                </p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {comparison.compatibilityWarnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {[
              { label: 'Contract A', item: comparison.contractA },
              { label: 'Contract B', item: comparison.contractB },
            ].map(({ label, item }) => (
              <div
                key={label}
                className="rounded-xl border border-slate-200 bg-white p-5 text-xs dark:border-[#263449] dark:bg-[#172033]"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#0284C7] dark:text-[#38BDF8]">{label}</span>
                  <span className="rounded-full border border-slate-200 px-2.5 py-0.5 font-semibold dark:border-[#263449]">
                    {item.riskScore}/100 · {item.riskCategory}
                  </span>
                </div>
                <p className="mt-1 font-mono text-[11px] text-slate-900 dark:text-[#F8FAFC]">
                  {item.contractMetadata.contractName || shortenAddress(item.normalizedAddress)} (
                  {item.normalizedAddress})
                </p>
                <p className="mt-1 text-slate-500 dark:text-[#94A3B8]">
                  Verification: <strong>{item.verificationStatus}</strong> · Findings:{' '}
                  <strong>{item.vulnerabilityFindings.length}</strong> · Coverage:{' '}
                  <strong>{item.analysisCoverage.coveragePercentage}%</strong>
                </p>
                <p className="mt-1 text-slate-500 dark:text-[#94A3B8]">
                  Control: {(item.ownershipDetails.controlClassifications || []).join(', ')}
                </p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-[#263449] dark:bg-[#172033]">
              <h3 className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Common Findings ({comparison.vulnerabilityComparison.commonFindings.length})
              </h3>
              <ul className="mt-2 space-y-1 text-slate-600 dark:text-[#94A3B8]">
                {comparison.vulnerabilityComparison.commonFindings.length === 0 ? (
                  <li>No shared vulnerability names.</li>
                ) : (
                  comparison.vulnerabilityComparison.commonFindings.map((c) => (
                    <li key={c.vulnerabilityName}>
                      • {c.vulnerabilityName} ({c.severityA} / {c.severityB})
                    </li>
                  ))
                )}
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-[#263449] dark:bg-[#172033]">
              <h3 className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Unique to Contract A ({comparison.vulnerabilityComparison.uniqueToA.length})
              </h3>
              <ul className="mt-2 space-y-1 text-slate-600 dark:text-[#94A3B8]">
                {comparison.vulnerabilityComparison.uniqueToA.length === 0 ? (
                  <li>None</li>
                ) : (
                  comparison.vulnerabilityComparison.uniqueToA.map((u) => (
                    <li key={u.id}>
                      • [{u.severity}] {u.vulnerabilityName}
                    </li>
                  ))
                )}
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-[#263449] dark:bg-[#172033]">
              <h3 className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Unique to Contract B ({comparison.vulnerabilityComparison.uniqueToB.length})
              </h3>
              <ul className="mt-2 space-y-1 text-slate-600 dark:text-[#94A3B8]">
                {comparison.vulnerabilityComparison.uniqueToB.length === 0 ? (
                  <li>None</li>
                ) : (
                  comparison.vulnerabilityComparison.uniqueToB.map((u) => (
                    <li key={u.id}>
                      • [{u.severity}] {u.vulnerabilityName}
                    </li>
                  ))
                )}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
