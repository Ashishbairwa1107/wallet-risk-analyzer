import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { ApiError } from '@/services/api';
import { searchGlobal } from '@/services/searchService';
import { useAuth } from '@/context/AuthContext';
import { useSettings } from '@/context/SettingsContext';
import {
  AnalysisSearchResult,
  CaseSearchResult,
  GlobalSearchResponse,
  TransactionSearchResult,
  WalletSearchResult,
} from '@/types/search';

export type GlobalSearchStatus =
  | 'idle'
  | 'loading'
  | 'success'
  | 'empty'
  | 'error'
  | 'unauthorized';

export type FlattenedSearchEntry =
  | { category: 'wallet'; item: WalletSearchResult; targetRoute: string }
  | { category: 'transaction'; item: TransactionSearchResult; targetRoute: string }
  | { category: 'case'; item: CaseSearchResult; targetRoute: string }
  | { category: 'analysis'; item: AnalysisSearchResult; targetRoute: string };

const DEBOUNCE_MS = 350;
const MIN_QUERY_LENGTH = 2;
const DROPDOWN_LIMIT_PER_CATEGORY = 5;

export function useGlobalSearch() {
  const { isAuthenticated } = useAuth();
  const { useDemoMode } = useSettings();

  const [query, setQueryState] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [status, setStatus] = useState<GlobalSearchStatus>('idle');
  const [data, setData] = useState<GlobalSearchResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDemoBlocked, setIsDemoBlocked] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [retryCounter, setRetryCounter] = useState(0);

  const abortRef = useRef<AbortController | null>(null);

  const setQuery = useCallback((next: string) => {
    setQueryState(next);
    setActiveIndex(-1);
    if (next.trim().length > 0) {
      setIsOpen(true);
    }
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < MIN_QUERY_LENGTH) {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      setDebouncedQuery('');
      setData(null);
      setError(null);
      setIsDemoBlocked(false);
      setStatus('idle');
      return;
    }

    const timer = window.setTimeout(() => {
      setDebouncedQuery(trimmed);
    }, DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (debouncedQuery.length < MIN_QUERY_LENGTH) {
      return;
    }

    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    let cancelled = false;
    setStatus('loading');
    setError(null);
    setIsDemoBlocked(false);

    searchGlobal(
      {
        q: debouncedQuery,
        type: 'all',
        limit: DROPDOWN_LIMIT_PER_CATEGORY,
      },
      {
        useDemoMode,
        signal: controller.signal,
      }
    )
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setActiveIndex(-1);
        const hasAny =
          (res.results.wallets?.length ?? 0) > 0 ||
          (res.results.transactions?.length ?? 0) > 0 ||
          (res.results.cases?.length ?? 0) > 0 ||
          (res.results.analyses?.length ?? 0) > 0;
        setStatus(hasAny ? 'success' : 'empty');
      })
      .catch((err: unknown) => {
        if (cancelled || axios.isCancel(err)) return;
        if (err instanceof Error && err.name === 'CanceledError') return;

        setData(null);
        setActiveIndex(-1);

        if (err instanceof ApiError && err.status === 401) {
          setStatus('unauthorized');
          setError(err.message);
          return;
        }

        if (err instanceof ApiError && err.isNotConfigured) {
          setIsDemoBlocked(useDemoMode);
        }

        setStatus('error');
        setError(
          err instanceof Error ? err.message : 'Failed to fetch search results. Please try again.'
        );
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [debouncedQuery, useDemoMode, isAuthenticated, retryCounter]);

  const flattenedItems = useMemo<FlattenedSearchEntry[]>(() => {
    if (!data?.results) return [];
    const list: FlattenedSearchEntry[] = [];

    for (const item of data.results.wallets.slice(0, DROPDOWN_LIMIT_PER_CATEGORY)) {
      list.push({ category: 'wallet', item, targetRoute: item.targetRoute });
    }
    for (const item of data.results.transactions.slice(0, DROPDOWN_LIMIT_PER_CATEGORY)) {
      list.push({ category: 'transaction', item, targetRoute: item.targetRoute });
    }
    for (const item of data.results.cases.slice(0, DROPDOWN_LIMIT_PER_CATEGORY)) {
      list.push({ category: 'case', item, targetRoute: item.targetRoute });
    }
    for (const item of data.results.analyses.slice(0, DROPDOWN_LIMIT_PER_CATEGORY)) {
      list.push({ category: 'analysis', item, targetRoute: item.targetRoute });
    }
    return list;
  }, [data]);

  const retry = useCallback(() => {
    setRetryCounter((c) => c + 1);
  }, []);

  const reset = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    setQueryState('');
    setDebouncedQuery('');
    setData(null);
    setError(null);
    setIsDemoBlocked(false);
    setStatus('idle');
    setActiveIndex(-1);
  }, []);

  const moveSelection = useCallback(
    (direction: 'up' | 'down') => {
      if (flattenedItems.length === 0) return;
      setActiveIndex((prev) => {
        if (direction === 'down') {
          return prev < flattenedItems.length - 1 ? prev + 1 : 0;
        }
        return prev > 0 ? prev - 1 : flattenedItems.length - 1;
      });
    },
    [flattenedItems.length]
  );

  return {
    query,
    debouncedQuery,
    setQuery,
    isOpen,
    setIsOpen,
    status,
    data,
    error,
    isDemoBlocked,
    activeIndex,
    setActiveIndex,
    flattenedItems,
    moveSelection,
    retry,
    reset,
    minQueryLength: MIN_QUERY_LENGTH,
  };
}
