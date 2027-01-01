import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowRight, Fingerprint } from 'lucide-react';
import { BlockchainNetworkId } from '@/types/wallet';
import { isApiConfigured } from '@/services/api';
import { getBehavioralFingerprint } from '@/services/behavioralFingerprintingService';
import {
  BehavioralDeviationRecord,
  WalletBehavioralFingerprintRecord,
} from '@/types/behavioralFingerprinting';
import { formatDateShort } from '@/utils/formatters';

interface FingerprintSummaryBadgeProps {
  walletAddress: string;
  blockchain?: BlockchainNetworkId;
  onSelectTxHash?: (txHash: string) => void;
}

export function FingerprintSummaryBadge({
  walletAddress,
  blockchain = 'ethereum',
  onSelectTxHash,
}: FingerprintSummaryBadgeProps) {
  const [fp, setFp] = useState<WalletBehavioralFingerprintRecord | null>(null);
  const [deviations, setDeviations] = useState<BehavioralDeviationRecord[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (!walletAddress) return;
    if (!isApiConfigured()) {
      setFp(null);
      setDeviations([]);
      setLoadError(null);
      setChecked(true);
      return;
    }

    const controller = new AbortController();
    let active = true;
    setChecked(false);
    setLoadError(null);

    getBehavioralFingerprint({ walletAddress, blockchain, signal: controller.signal })
      .then((res) => {
        if (!active) return;
        setFp(res.found && res.fingerprint ? res.fingerprint : null);
        setDeviations(Array.isArray(res.deviations) ? res.deviations : []);
      })
      .catch((err) => {
        if (!active || controller.signal.aborted) return;
        setFp(null);
        setDeviations([]);
        const message =
          err instanceof Error ? err.message : 'Unable to load behavioral fingerprint summary.';
        setLoadError(message);
        if (import.meta.env.DEV) {
          console.error('[FingerprintSummaryBadge] Failed to load fingerprint:', err);
        }
      })
      .finally(() => {
        if (active) setChecked(true);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [walletAddress, blockchain]);

  if (!checked) return null;

  const baselineStart = fp?.baselineStartDate || fp?.firstObservedTxDate || null;
  const baselineEnd = fp?.baselineEndDate || fp?.latestObservedTxDate || null;
  const supportingHashes = Array.from(
    new Set(
      deviations.flatMap((d) =>
        Array.isArray(d.supportingTxHashes) ? d.supportingTxHashes : []
      )
    )
  );
  const fpBaseUrl = `/wallet-behavioral-fingerprinting?address=${encodeURIComponent(
    walletAddress
  )}&chain=${encodeURIComponent(blockchain)}${
    fp ? `&version=${encodeURIComponent(String(fp.fingerprintVersion))}` : ''
  }`;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200/90 bg-gradient-to-r from-amber-50/90 via-white to-yellow-50/70 p-4 shadow-card dark:border-amber-500/25 dark:from-amber-950/30 dark:via-[#131E34] dark:to-yellow-950/15">
      <div className="flex items-start gap-3">
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl shadow-sm ${
            loadError
              ? 'bg-red-500/15 text-red-600 dark:text-red-400'
              : 'bg-amber-400 text-slate-950'
          }`}
        >
          {loadError ? (
            <AlertCircle className="h-5 w-5" />
          ) : (
            <Fingerprint className="h-5 w-5" />
          )}
        </div>
        <div className="text-xs">
          <p className="font-bold text-slate-900 dark:text-white">
            Behavioral Fingerprint {fp ? `v${fp.fingerprintVersion}` : loadError ? 'Unavailable' : 'Not Generated'}
          </p>
          {loadError ? (
            <p className="mt-0.5 text-red-700 dark:text-red-300">{loadError}</p>
          ) : fp ? (
            <div className="mt-0.5 space-y-1 text-slate-600 dark:text-slate-300">
              <p>
                {fp.totalTransactions} txs analyzed · Consistency:{' '}
                <strong>{fp.frequencyMetrics?.consistencyLabel || 'Unavailable'}</strong> · Deviations:{' '}
                <strong>{fp.deviationSummary?.totalDeviations ?? deviations.length}</strong> · Deviation Score:{' '}
                <strong className="font-mono">
                  {fp.deviationScore?.score !== null && fp.deviationScore?.score !== undefined
                    ? `${fp.deviationScore.score}/100`
                    : 'Insufficient Data'}
                </strong>
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Baseline period:{' '}
                <strong className="text-slate-700 dark:text-slate-200">
                  {baselineStart && baselineEnd
                    ? `${formatDateShort(baselineStart)} – ${formatDateShort(baselineEnd)}`
                    : 'Unavailable'}
                </strong>
                {' · '}Statistical deviation from historical baseline (not confirmed suspicious activity).
              </p>
              {supportingHashes.length > 0 && onSelectTxHash && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[10px] font-semibold text-slate-500">
                    Deviation tx refs:
                  </span>
                  {supportingHashes.slice(0, 3).map((hash) => (
                    <button
                      key={hash}
                      type="button"
                      onClick={() => onSelectTxHash(hash)}
                      className="rounded border border-amber-300/70 bg-amber-100/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-900 hover:bg-amber-200 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200"
                    >
                      {hash.slice(0, 8)}...{hash.slice(-4)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="mt-0.5 text-slate-600 dark:text-slate-400">
              {isApiConfigured()
                ? 'Build a historical behavioral baseline and detect statistical changes over time for this wallet.'
                : 'Backend API URL (VITE_API_BASE_URL) is not configured for live Behavioral Fingerprinting.'}
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {fp && deviations.length > 0 && (
          <Link
            to={`${fpBaseUrl}&tab=deviations`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs font-semibold text-amber-900 transition hover:bg-amber-50 dark:border-amber-500/30 dark:bg-[#0D1526] dark:text-amber-200"
          >
            View Deviations
          </Link>
        )}
        <Link
          to={fpBaseUrl}
          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
        >
          {fp ? 'Open Fingerprint' : 'Generate Fingerprint'}
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
