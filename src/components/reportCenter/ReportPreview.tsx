import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileDown,
  Loader2,
  Scale,
  SlidersHorizontal,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ReportPreviewPayload } from '@/types/reportCenter';
import { EvidenceTable } from './EvidenceTable';
import { RiskBadge } from '@/components/common/RiskBadge';
import { formatDateTime, shortenAddress } from '@/utils/formatters';

interface ReportPreviewProps {
  preview: ReportPreviewPayload;
  generating: boolean;
  registerIntegrity?: boolean;
  onRegisterIntegrityChange?: (value: boolean) => void;
  onEditSections: () => void;
  onGeneratePdf: () => void;
}

const RISK_BAR_COLORS: Record<string, string> = {
  Low: '#16A34A',
  Medium: '#D97706',
  High: '#EA580C',
  Critical: '#DC2626',
};

export function ReportPreview({
  preview,
  generating,
  registerIntegrity = true,
  onRegisterIntegrityChange,
  onEditSections,
  onGeneratePdf,
}: ReportPreviewProps) {
  const has = (key: string) => preview.selectedSections.includes(key);

  const inOutData = preview.transactionStats
    ? [
        {
          metric: 'Tx Count',
          Incoming: preview.transactionStats.incomingTransactions ?? 0,
          Outgoing: preview.transactionStats.outgoingTransactions ?? 0,
        },
      ]
    : [];

  const walletCompData = (preview.wallets || [])
    .filter((w) => typeof w.riskScore === 'number')
    .slice(0, 8)
    .map((w) => ({
      wallet: shortenAddress(w.walletAddress, 5, 4),
      score: w.riskScore as number,
      category: w.riskCategory || 'Low',
    }));

  return (
    <div className="space-y-5">
      {/* Preview Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300/70 bg-amber-50/70 p-4 dark:border-amber-500/30 dark:bg-amber-950/20">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full bg-[#FFC400] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-950">
            Preview Mode — Not Yet Exported
          </span>
          <h3 className="mt-1 text-sm font-bold text-slate-900 dark:text-white">{preview.title}</h3>
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            {preview.reportTypeLabel} · {preview.selectedSections.length} sections ·{' '}
            {preview.evidenceSummary.totalEvidenceItems} traceable evidence item(s)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onEditSections}
            className="wra-btn-secondary"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Change Sections
          </button>
          <button
            type="button"
            onClick={onGeneratePdf}
            disabled={generating}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFC400] px-4 py-2 text-xs font-bold text-slate-950 shadow-sm shadow-amber-400/30 transition hover:bg-[#FFBF00] disabled:opacity-60"
          >
            {generating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileDown className="h-3.5 w-3.5" />
            )}
            {generating ? 'Generating PDF...' : 'Generate Final PDF'}
          </button>
        </div>

        {onRegisterIntegrityChange && (
          <label className="mt-2 flex w-full cursor-pointer items-center gap-2 rounded-xl border border-amber-200/80 bg-white/80 px-3 py-2 text-[11px] font-medium text-slate-700 dark:border-amber-500/30 dark:bg-[#0D1526] dark:text-slate-300">
            <input
              type="checkbox"
              checked={registerIntegrity}
              onChange={(e) => onRegisterIntegrityChange(e.target.checked)}
              className="rounded border-slate-300 text-amber-500 focus:ring-amber-400"
            />
            <span>
              Automatically compute and register the final PDF&apos;s{' '}
              <strong className="text-slate-900 dark:text-white">SHA-256 hash</strong> in Evidence
              Integrity Verification (recommended).
            </span>
          </label>
        )}
      </div>

      {/* Simulated Paper Document Container */}
      <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-[#1E2D47] dark:bg-[#0D1526] sm:p-7">
        {/* Document Header */}
        <div className="border-b-2 border-[#FFC400] pb-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <span className="rounded bg-[#FFC400] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-950">
                Wallet Risk Analyzer
              </span>
              <h4 className="mt-2 text-lg font-bold text-slate-900 dark:text-white">
                {preview.title}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {preview.reportTypeLabel} · Network: {String(preview.blockchain).toUpperCase()}
              </p>
            </div>
            <div className="text-right text-[11px] text-slate-500 dark:text-slate-400">
              <p className="font-semibold text-slate-700 dark:text-slate-200">
                ACADEMIC RESEARCH PROTOTYPE
              </p>
              <p>Prepared: {formatDateTime(preview.generatedAt)}</p>
              {preview.caseId && <p className="font-mono font-bold text-amber-700 dark:text-amber-300">Case: {preview.caseId}</p>}
            </div>
          </div>
        </div>

        {/* Evidence Breakdown Strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <MiniStat label="Total Evidence" value={preview.evidenceSummary.totalEvidenceItems} color="text-slate-900 dark:text-white" />
          <MiniStat label="Blockchain Records" value={preview.evidenceSummary.verifiedBlockchainRecords} color="text-blue-600 dark:text-sky-400" />
          <MiniStat label="Analytical Outputs" value={preview.evidenceSummary.analyticalItems} color="text-amber-700 dark:text-amber-400" />
          <MiniStat label="Investigator Notes" value={preview.evidenceSummary.investigatorNotes} color="text-purple-600 dark:text-purple-400" />
        </div>

        {/* Executive Summary */}
        {has('executive_summary') && preview.executiveSummary && (
          <PreviewSection title="Executive Summary">
            <p className="text-xs font-semibold text-slate-900 dark:text-white">
              {preview.executiveSummary.headline}
            </p>
            <ul className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300">
              {preview.executiveSummary.highlights.map((h) => (
                <li key={h} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                  <span>{h}</span>
                </li>
              ))}
            </ul>
          </PreviewSection>
        )}

        {/* Wallet Analysis Sections */}
        {preview.reportType === 'wallet_analysis' && has('wallet_profile') && preview.walletOverview && (
          <PreviewSection title="Wallet Overview & Profile">
            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <Kv label="Wallet Address" value={preview.walletOverview.walletAddress} mono />
              <Kv label="Network" value={preview.walletOverview.blockchain.toUpperCase()} />
              <Kv label="First Transaction" value={preview.walletOverview.firstTransactionDate ? formatDateTime(preview.walletOverview.firstTransactionDate) : 'Unavailable'} />
              <Kv label="Last Transaction" value={preview.walletOverview.lastTransactionDate ? formatDateTime(preview.walletOverview.lastTransactionDate) : 'Unavailable'} />
              <Kv label="Analysis Timestamp" value={preview.walletOverview.analysisTimestamp ? formatDateTime(preview.walletOverview.analysisTimestamp) : 'Unavailable'} />
              <Kv label="Analysis ID" value={preview.walletOverview.analysisId} mono />
            </div>
          </PreviewSection>
        )}

        {preview.reportType === 'wallet_analysis' && has('risk_assessment') && preview.riskAssessment && (
          <PreviewSection title="Risk Assessment">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-[#1E2D47] dark:bg-[#131E34]">
              <div>
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  {preview.riskAssessment.method} ({preview.riskAssessment.modelVersion})
                </p>
                <p className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
                  {preview.riskAssessment.riskScore} / 100
                </p>
              </div>
              <RiskBadge
                category={preview.riskAssessment.riskCategory as 'Low' | 'Medium' | 'High' | 'Critical'}
                score={preview.riskAssessment.riskScore}
              />
            </div>
          </PreviewSection>
        )}

        {preview.reportType === 'wallet_analysis' &&
          has('incoming_outgoing_analysis') &&
          preview.transactionStats && (
            <PreviewSection title="Incoming/Outgoing & Activity Timeline">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="h-52 rounded-xl border border-slate-200 p-3 dark:border-[#1E2D47]">
                  <p className="mb-2 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    Incoming vs Outgoing Count
                  </p>
                  <ResponsiveContainer width="100%" height="85%">
                    <BarChart data={inOutData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" opacity={0.25} />
                      <XAxis dataKey="metric" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="Incoming" fill="#16A34A" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="Outgoing" fill="#EA580C" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="h-52 rounded-xl border border-slate-200 p-3 dark:border-[#1E2D47]">
                  <p className="mb-2 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    Activity Timeline
                  </p>
                  {preview.behavioralAnalysis?.timeline &&
                  preview.behavioralAnalysis.timeline.length > 0 ? (
                    <ResponsiveContainer width="100%" height="85%">
                      <BarChart data={preview.behavioralAnalysis.timeline.slice(-14)}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" opacity={0.25} />
                        <XAxis dataKey="date" tick={{ fontSize: 10 }} tickFormatter={(v) => String(v).slice(5)} />
                        <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                        <Tooltip />
                        <Bar dataKey="txCount" name="Transactions" fill="#FFC400" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-36 items-center justify-center text-xs text-slate-500">
                      No timeline points recorded.
                    </div>
                  )}
                </div>
              </div>
            </PreviewSection>
          )}

        {/* Transaction Analysis Flow Diagram */}
        {preview.reportType === 'transaction_analysis' && preview.transactionDetails && (
          <PreviewSection title="Transaction Flow Diagram">
            <div className="flex flex-col items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-5 dark:border-[#1E2D47] dark:bg-[#131E34] sm:flex-row">
              <div className="w-full rounded-xl border border-slate-200 bg-white p-3.5 text-center dark:border-[#263654] dark:bg-[#0D1526] sm:w-56">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Sender</p>
                <p className="mt-1 font-mono text-xs font-bold text-slate-900 dark:text-white">
                  {preview.transactionDetails.fromAddress
                    ? shortenAddress(preview.transactionDetails.fromAddress, 8, 6)
                    : 'Unavailable'}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  {preview.associatedWallets?.sender
                    ? `Risk: ${preview.associatedWallets.sender.riskScore}/100 (${preview.associatedWallets.sender.riskCategory})`
                    : 'Not analyzed'}
                </p>
              </div>
              <div className="flex flex-col items-center">
                <span className="rounded-full bg-[#FFC400] px-3 py-1 font-mono text-xs font-bold text-slate-950">
                  {preview.transactionDetails.value !== null
                    ? `${preview.transactionDetails.value} ${preview.transactionDetails.nativeSymbol}`
                    : 'Value N/A'}
                </span>
                <ArrowRight className="mt-1 h-5 w-5 text-amber-600 dark:text-amber-400" />
                <span className="text-[10px] uppercase text-slate-500">
                  {preview.transactionDetails.status}
                </span>
              </div>
              <div className="w-full rounded-xl border border-slate-200 bg-white p-3.5 text-center dark:border-[#263654] dark:bg-[#0D1526] sm:w-56">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Receiver</p>
                <p className="mt-1 font-mono text-xs font-bold text-slate-900 dark:text-white">
                  {preview.transactionDetails.toAddress
                    ? shortenAddress(preview.transactionDetails.toAddress, 8, 6)
                    : 'Unavailable'}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  {preview.associatedWallets?.receiver
                    ? `Risk: ${preview.associatedWallets.receiver.riskScore}/100 (${preview.associatedWallets.receiver.riskCategory})`
                    : 'Not analyzed'}
                </p>
              </div>
            </div>
          </PreviewSection>
        )}

        {/* Fund Flow Paths Preview */}
        {preview.reportType === 'fund_flow' && preview.paths && (
          <PreviewSection title={`Discovered Fund Flow Paths (${preview.paths.length})`}>
            {preview.paths.length === 0 ? (
              <p className="text-xs text-slate-500">No multi-hop paths discovered in this trace.</p>
            ) : (
              <div className="space-y-2">
                {preview.paths.slice(0, 6).map((p) => (
                  <div
                    key={p.pathIndex}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-[#1E2D47] dark:bg-[#131E34]"
                  >
                    <p className="font-bold text-slate-900 dark:text-white">
                      Path #{p.pathIndex} <span className="font-normal text-slate-500">({p.depth} hop(s))</span>
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-amber-800 dark:text-amber-300">
                      {p.addresses.map((a) => shortenAddress(a, 6, 4)).join(' → ')}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </PreviewSection>
        )}

        {/* Complete Investigation Risk Comparison Chart */}
        {preview.reportType === 'complete_investigation' && walletCompData.length > 0 && (
          <PreviewSection title="Attached Wallets Risk Comparison">
            <div className="h-56 rounded-xl border border-slate-200 p-3 dark:border-[#1E2D47]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={walletCompData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" opacity={0.25} />
                  <XAxis dataKey="wallet" tick={{ fontSize: 10 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Bar dataKey="score" name="Risk Score" radius={[6, 6, 0, 0]}>
                    {walletCompData.map((entry) => (
                      <Cell
                        key={entry.wallet}
                        fill={RISK_BAR_COLORS[entry.category] || '#38BDF8'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </PreviewSection>
        )}

        {/* Evidence Table */}
        {has('evidence_references') && (
          <PreviewSection title="Evidence & Transaction References">
            <EvidenceTable items={preview.evidenceItems} maxRows={15} />
          </PreviewSection>
        )}

        {/* Limitations */}
        {has('limitations') && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-300/70 bg-amber-50/70 p-4 text-xs text-slate-700 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-slate-300">
            <Scale className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <p className="font-bold text-slate-900 dark:text-white">
                Limitations &amp; Academic Disclaimer
              </p>
              <ul className="mt-1 space-y-1">
                {preview.limitations.map((lim) => (
                  <li key={lim} className="flex items-start gap-1.5">
                    <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-600" />
                    <span>{lim}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function PreviewSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2 border-b border-slate-200 pb-1.5 dark:border-[#1E2D47]">
        <span className="h-4 w-1 rounded-full bg-[#FFC400]" />
        <h5 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
          {title}
        </h5>
      </div>
      {children}
    </div>
  );
}

function MiniStat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2.5 dark:border-[#1E2D47] dark:bg-[#131E34]">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        {label}
      </p>
      <p className={`mt-0.5 text-lg font-extrabold tabular-nums ${color}`}>{value}</p>
    </div>
  );
}

function Kv({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-[#131E34]">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        {label}
      </p>
      <p className={`mt-0.5 break-all text-xs font-medium text-slate-900 dark:text-white ${mono ? 'font-mono' : ''}`}>
        {value}
      </p>
    </div>
  );
}
