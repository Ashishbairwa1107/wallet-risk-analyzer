import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Fingerprint } from 'lucide-react';
import { BlockchainNetworkId } from '@/types/wallet';
import { getBehavioralFingerprint } from '@/services/behavioralFingerprintingService';
import { WalletBehavioralFingerprintRecord } from '@/types/behavioralFingerprinting';

interface FingerprintSummaryBadgeProps {
  walletAddress: string;
  blockchain?: BlockchainNetworkId;
}

export function FingerprintSummaryBadge({
  walletAddress,
  blockchain = 'ethereum',
}: FingerprintSummaryBadgeProps) {
  const [fp, setFp] = useState<WalletBehavioralFingerprintRecord | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (!walletAddress) return;
    let active = true;
    setChecked(false);
    getBehavioralFingerprint({ walletAddress, blockchain })
      .then((res) => {
        if (active) setFp(res.fingerprint);
      })
      .catch(() => {
        if (active) setFp(null);
      })
      .finally(() => {
        if (active) setChecked(true);
      });
    return () => {
      active = false;
    };
  }, [walletAddress, blockchain]);

  if (!checked) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200/90 bg-gradient-to-r from-amber-50/90 via-white to-yellow-50/70 p-4 shadow-card dark:border-amber-500/25 dark:from-amber-950/30 dark:via-[#131E34] dark:to-yellow-950/15">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-slate-950 shadow-sm">
          <Fingerprint className="h-5 w-5" />
        </div>
        <div className="text-xs">
          <p className="font-bold text-slate-900 dark:text-white">
            Behavioral Fingerprint {fp ? `v${fp.fingerprintVersion}` : 'Not Generated'}
          </p>
          {fp ? (
            <p className="mt-0.5 text-slate-600 dark:text-slate-300">
              {fp.totalTransactions} txs analyzed · Consistency:{' '}
              <strong>{fp.frequencyMetrics?.consistencyLabel || 'Unavailable'}</strong> · Deviations:{' '}
              <strong>{fp.deviationSummary?.totalDeviations ?? 0}</strong> · Deviation Score:{' '}
              <strong className="font-mono">
                {fp.deviationScore?.score !== null && fp.deviationScore?.score !== undefined
                  ? `${fp.deviationScore.score}/100`
                  : 'Insufficient Data'}
              </strong>
            </p>
          ) : (
            <p className="mt-0.5 text-slate-600 dark:text-slate-400">
              Build a historical behavioral baseline and detect changes over time for this wallet.
            </p>
          )}
        </div>
      </div>

      <Link
        to={`/wallet-behavioral-fingerprinting?address=${encodeURIComponent(walletAddress)}&chain=${encodeURIComponent(blockchain)}`}
        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
      >
        {fp ? 'Open Fingerprint' : 'Generate Fingerprint'}
        <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}
