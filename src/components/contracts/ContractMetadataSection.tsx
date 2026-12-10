import { AlertTriangle, CheckCircle2, Code2, ExternalLink, FileWarning, Info, ShieldAlert } from 'lucide-react';
import { ContractAnalysisResult } from '@/types/wallet';
import { CopyButton } from '@/components/common/CopyButton';
import { formatDateTime, formatEth, shortenAddress } from '@/utils/formatters';
import { getNetworkMeta } from '@/utils/validators';

interface ContractMetadataSectionProps {
  result: ContractAnalysisResult;
}

const VERIFICATION_BADGE: Record<string, { style: string; icon: typeof CheckCircle2 }> = {
  'Verified Source Code': {
    style: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
    icon: CheckCircle2,
  },
  'Partially Available Source Code': {
    style: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
    icon: FileWarning,
  },
  'Unverified Source Code': {
    style: 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400',
    icon: ShieldAlert,
  },
  'Source Code Unavailable': {
    style: 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300',
    icon: AlertTriangle,
  },
};

export function ContractMetadataSection({ result }: ContractMetadataSectionProps) {
  const meta = result.contractMetadata;
  const network = getNetworkMeta(result.blockchain);
  const badge = VERIFICATION_BADGE[result.verificationStatus] || VERIFICATION_BADGE['Source Code Unavailable'];
  const BadgeIcon = badge.icon;
  const limitations = meta.sourceLimitations;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033]">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-[#263449]">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Code2 className="h-4 w-4 text-[#38BDF8]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
              1. Contract Overview & Metadata
            </h2>
            {meta.contractName && (
              <span className="rounded-md border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-2 py-0.5 text-xs font-semibold text-[#0284C7] dark:text-[#38BDF8]">
                {meta.contractName}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
            Verified deployment details, compiler configuration, ABI availability, and proxy detection
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${badge.style}`}
        >
          <BadgeIcon className="h-3.5 w-3.5" />
          {result.verificationStatus}
        </span>
      </div>

      {/* Address Bar */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
        <div className="min-w-0">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
            Deployed Contract Address ({network.name})
          </span>
          <p className="mt-0.5 break-all font-mono text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
            {result.normalizedAddress}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <CopyButton
            value={result.normalizedAddress}
            label="Copy contract address"
            toastMessage="Contract address copied"
          />
          {result.dataSource !== 'demo' && (
            <a
              href={`${network.explorerBaseUrl}/address/${result.normalizedAddress}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#0284C7] hover:border-[#38BDF8] dark:border-[#263449] dark:bg-[#172033] dark:text-[#38BDF8]"
            >
              <span>Explorer</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </div>

      {/* Metadata Grid */}
      <dl className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 p-3 dark:border-[#263449]">
          <dt className="text-slate-500 dark:text-[#94A3B8]">Contract Type</dt>
          <dd className="mt-1 font-semibold text-slate-900 dark:text-[#F8FAFC]">
            {result.contractType}
          </dd>
        </div>

        <div className="rounded-lg border border-slate-200 p-3 dark:border-[#263449]">
          <dt className="text-slate-500 dark:text-[#94A3B8]">Contract Balance</dt>
          <dd className="mt-1 font-semibold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
            {meta.contractBalanceEth !== null && meta.contractBalanceEth !== undefined
              ? `${formatEth(meta.contractBalanceEth, 6)} ${network.symbol}`
              : 'Unavailable'}
          </dd>
        </div>

        <div className="rounded-lg border border-slate-200 p-3 dark:border-[#263449]">
          <dt className="text-slate-500 dark:text-[#94A3B8]">Compiler Version</dt>
          <dd className="mt-1 truncate font-mono font-semibold text-slate-900 dark:text-[#F8FAFC]">
            {result.compilerVersion || 'Unavailable'}
          </dd>
        </div>

        <div className="rounded-lg border border-slate-200 p-3 dark:border-[#263449]">
          <dt className="text-slate-500 dark:text-[#94A3B8]">Contract ABI & Bytecode</dt>
          <dd className="mt-1 font-semibold text-slate-900 dark:text-[#F8FAFC]">
            {meta.abiAvailable ? `ABI Available (${meta.abiFunctionCount} fns)` : 'ABI Unavailable'} ·{' '}
            <span className="font-mono text-[11px] text-slate-500 dark:text-[#94A3B8]">
              {meta.bytecodeSizeBytes} B
            </span>
          </dd>
        </div>

        <div className="rounded-lg border border-slate-200 p-3 dark:border-[#263449]">
          <dt className="text-slate-500 dark:text-[#94A3B8]">Contract Creator</dt>
          <dd className="mt-1 font-mono font-medium text-slate-900 dark:text-[#F8FAFC]">
            {meta.contractCreator ? shortenAddress(meta.contractCreator, 8, 6) : 'Unavailable'}
          </dd>
        </div>

        <div className="rounded-lg border border-slate-200 p-3 dark:border-[#263449]">
          <dt className="text-slate-500 dark:text-[#94A3B8]">Deployment Tx Hash</dt>
          <dd className="mt-1 font-mono font-medium text-slate-900 dark:text-[#F8FAFC]">
            {meta.deploymentTxHash ? shortenAddress(meta.deploymentTxHash, 8, 6) : 'Unavailable'}
          </dd>
        </div>

        <div className="rounded-lg border border-slate-200 p-3 dark:border-[#263449]">
          <dt className="text-slate-500 dark:text-[#94A3B8]">Deployment Block & Time</dt>
          <dd className="mt-1 font-medium text-slate-900 dark:text-[#F8FAFC]">
            {meta.deploymentBlock ? `#${meta.deploymentBlock.toLocaleString()}` : 'Unavailable'}
            {meta.deploymentTimestamp && (
              <span className="block text-[11px] text-slate-500 dark:text-[#94A3B8]">
                {formatDateTime(meta.deploymentTimestamp)}
              </span>
            )}
          </dd>
        </div>

        <div className="rounded-lg border border-slate-200 p-3 dark:border-[#263449]">
          <dt className="text-slate-500 dark:text-[#94A3B8]">Proxy Contract Status</dt>
          <dd className="mt-1 font-semibold text-slate-900 dark:text-[#F8FAFC]">
            {meta.isProxy ? (
              <span className="text-amber-600 dark:text-amber-300">
                {meta.proxyType || 'Proxy Detected'}
              </span>
            ) : (
              'Direct / Non-Proxy'
            )}
            {meta.implementationAddress && (
              <span className="mt-0.5 block font-mono text-[11px] text-slate-500 dark:text-[#94A3B8]">
                Impl: {shortenAddress(meta.implementationAddress, 8, 6)}
              </span>
            )}
          </dd>
        </div>
      </dl>

      {/* Source Coverage / Limitations Explanation */}
      {limitations && (
        <div
          className={`mt-4 rounded-lg border p-4 text-xs ${
            limitations.sourceAvailable
              ? 'border-slate-200 bg-slate-50 dark:border-[#263449] dark:bg-[#111827]'
              : 'border-amber-500/30 bg-amber-500/5 dark:bg-amber-500/10'
          }`}
        >
          <div className="flex items-start gap-2">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#38BDF8]" />
            <div className="space-y-2">
              <p className="font-medium text-slate-900 dark:text-[#F8FAFC]">{limitations.note}</p>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Checks Executed
                  </p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-slate-600 dark:text-[#94A3B8]">
                    {limitations.performedChecks.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
                {limitations.unavailableChecks.length > 0 && (
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                      Checks Unavailable Without Source
                    </p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-slate-600 dark:text-[#94A3B8]">
                      {limitations.unavailableChecks.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
