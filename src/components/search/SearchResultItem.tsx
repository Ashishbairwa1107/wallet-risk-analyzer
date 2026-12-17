import React from 'react';
import {
  ArrowLeftRight,
  Briefcase,
  History,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import { RiskBadge } from '@/components/common/RiskBadge';
import { CaseStatusBadge } from '@/components/investigations/CaseBadges';
import {
  AnalysisSearchResult,
  CaseSearchResult,
  TransactionSearchResult,
  WalletSearchResult,
} from '@/types/search';
import { formatDateShort, shortenAddress } from '@/utils/formatters';
import { getNetworkMeta } from '@/utils/validators';

export function HighlightMatch({ text, query }: { text: string; query: string }) {
  if (!text) return null;
  const trimmed = query.trim();
  if (trimmed.length < 2) return <>{text}</>;

  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(regex);

  return (
    <>
      {parts.map((part, idx) =>
        part.toLowerCase() === trimmed.toLowerCase() ? (
          <mark
            key={`${part}-${idx}`}
            className="rounded bg-amber-300/70 px-0.5 font-semibold text-slate-950 dark:bg-amber-400/30 dark:text-amber-200"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={`${part}-${idx}`}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

type SearchResultItemProps =
  | {
      category: 'wallet';
      item: WalletSearchResult;
      query: string;
      isActive?: boolean;
      compact?: boolean;
      onSelect: (route: string) => void;
      onHover?: () => void;
      itemRef?: (el: HTMLButtonElement | null) => void;
    }
  | {
      category: 'transaction';
      item: TransactionSearchResult;
      query: string;
      isActive?: boolean;
      compact?: boolean;
      onSelect: (route: string) => void;
      onHover?: () => void;
      itemRef?: (el: HTMLButtonElement | null) => void;
    }
  | {
      category: 'case';
      item: CaseSearchResult;
      query: string;
      isActive?: boolean;
      compact?: boolean;
      onSelect: (route: string) => void;
      onHover?: () => void;
      itemRef?: (el: HTMLButtonElement | null) => void;
    }
  | {
      category: 'analysis';
      item: AnalysisSearchResult;
      query: string;
      isActive?: boolean;
      compact?: boolean;
      onSelect: (route: string) => void;
      onHover?: () => void;
      itemRef?: (el: HTMLButtonElement | null) => void;
    };

export function SearchResultItem(props: SearchResultItemProps) {
  const { category, query, isActive = false, compact = true, onSelect, onHover, itemRef } = props;

  const baseClass = `group flex w-full items-start gap-3 rounded-xl border text-left transition-all duration-150 focus:outline-none ${
    compact ? 'px-3 py-2.5' : 'px-4 py-3.5'
  } ${
    isActive
      ? 'border-amber-400/70 bg-amber-50/90 shadow-sm dark:border-amber-400/50 dark:bg-amber-500/10'
      : 'border-transparent hover:border-slate-200/90 hover:bg-slate-50/90 dark:hover:border-[#263654] dark:hover:bg-[#192642]/80'
  }`;

  if (category === 'wallet') {
    const w = props.item;
    const net = getNetworkMeta(w.blockchain);
    return (
      <button
        ref={itemRef}
        type="button"
        role="option"
        aria-selected={isActive}
        onClick={() => onSelect(w.targetRoute)}
        onMouseEnter={onHover}
        className={baseClass}
      >
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-blue-200/80 bg-blue-50 text-blue-600 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-sky-400">
          <Wallet className="h-4 w-4" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate font-mono text-xs font-bold text-slate-900 dark:text-white">
                <HighlightMatch text={compact ? w.shortAddress : w.walletAddress} query={query} />
              </span>
              {w.label && (
                <span className="truncate rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                  <HighlightMatch text={w.label} query={query} />
                </span>
              )}
            </div>

            {w.riskCategory ? (
              <RiskBadge category={w.riskCategory} score={w.riskScore ?? undefined} />
            ) : (
              <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-400">
                Not Analyzed
              </span>
            )}
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-medium text-slate-700 dark:text-slate-300">{net.name}</span>
            {typeof w.riskScore === 'number' && (
              <span className="font-mono tabular-nums">Risk Score: {w.riskScore}/100</span>
            )}
            <span>
              Last analyzed: {w.lastAnalyzedAt ? formatDateShort(w.lastAnalyzedAt) : 'Not analyzed'}
            </span>
          </div>
        </div>
      </button>
    );
  }

  if (category === 'transaction') {
    const tx = props.item;
    const net = getNetworkMeta(tx.blockchain);
    const statusBadgeClass =
      tx.status === 'confirmed'
        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
        : tx.status === 'failed'
          ? 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300'
          : 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300';

    return (
      <button
        ref={itemRef}
        type="button"
        role="option"
        aria-selected={isActive}
        onClick={() => onSelect(tx.targetRoute)}
        onMouseEnter={onHover}
        className={baseClass}
      >
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-cyan-200/80 bg-cyan-50 text-cyan-600 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-400">
          <ArrowLeftRight className="h-4 w-4" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="truncate font-mono text-xs font-bold text-slate-900 dark:text-white">
              <HighlightMatch
                text={compact ? tx.shortHash : tx.transactionHash}
                query={query}
              />
            </span>
            <span
              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${statusBadgeClass}`}
            >
              {tx.status}
            </span>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-medium text-slate-700 dark:text-slate-300">{net.name}</span>
            <span>{tx.timestamp ? formatDateShort(tx.timestamp) : 'Date unavailable'}</span>
            {tx.fromAddress && tx.toAddress ? (
              <span className="font-mono">
                {shortenAddress(tx.fromAddress, 5, 3)} → {shortenAddress(tx.toAddress, 5, 3)}
              </span>
            ) : tx.walletAddress ? (
              <span className="font-mono">Wallet: {shortenAddress(tx.walletAddress, 6, 4)}</span>
            ) : null}
          </div>
        </div>
      </button>
    );
  }

  if (category === 'case') {
    const c = props.item;
    return (
      <button
        ref={itemRef}
        type="button"
        role="option"
        aria-selected={isActive}
        onClick={() => onSelect(c.targetRoute)}
        onMouseEnter={onHover}
        className={baseClass}
      >
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-pink-200/80 bg-pink-50 text-pink-600 dark:border-pink-500/30 dark:bg-pink-500/15 dark:text-pink-400">
          <Briefcase className="h-4 w-4" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="shrink-0 rounded-md border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-200">
                <HighlightMatch text={c.caseId} query={query} />
              </span>
              <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                <HighlightMatch text={c.title} query={query} />
              </span>
            </div>
            <CaseStatusBadge status={c.status} />
          </div>

          {!compact && c.description && (
            <p className="mt-1 line-clamp-1 text-[11px] text-slate-600 dark:text-slate-300">
              <HighlightMatch text={c.description} query={query} />
            </p>
          )}

          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span>
              {c.linkedWalletsCount} linked wallet{c.linkedWalletsCount === 1 ? '' : 's'}
            </span>
            {c.matchedWallets.length > 0 && (
              <span className="font-mono text-amber-700 dark:text-amber-300">
                Matched: <HighlightMatch text={shortenAddress(c.matchedWallets[0], 6, 4)} query={query} />
              </span>
            )}
            {c.updatedAt && <span>Updated {formatDateShort(c.updatedAt)}</span>}
          </div>
        </div>
      </button>
    );
  }

  // analysis
  const a = props.item;
  const net = getNetworkMeta(a.blockchain);
  return (
    <button
      ref={itemRef}
      type="button"
      role="option"
      aria-selected={isActive}
      onClick={() => onSelect(a.targetRoute)}
      onMouseEnter={onHover}
      className={baseClass}
    >
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-purple-200/80 bg-purple-50 text-purple-600 dark:border-purple-500/30 dark:bg-purple-500/15 dark:text-purple-400">
        {a.riskCategory === 'High' || a.riskCategory === 'Critical' ? (
          <ShieldAlert className="h-4 w-4" />
        ) : (
          <History className="h-4 w-4" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate font-mono text-xs font-bold text-slate-900 dark:text-white">
              <HighlightMatch text={compact ? a.shortAddress : a.walletAddress} query={query} />
            </span>
            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:bg-[#0D1526] dark:text-slate-400">
              #<HighlightMatch text={a.analysisId.slice(-6)} query={query} />
            </span>
          </div>
          <RiskBadge category={a.riskCategory} score={a.riskScore} />
        </div>

        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="font-medium text-slate-700 dark:text-slate-300">
            <HighlightMatch text={net.name} query={query} />
          </span>
          <span className="font-mono tabular-nums">Score: {a.riskScore}</span>
          <span>{a.analyzedAt ? formatDateShort(a.analyzedAt) : ''}</span>
          <span className="text-emerald-600 dark:text-emerald-400">{a.status}</span>
        </div>
      </div>
    </button>
  );
}
