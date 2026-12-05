import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  BlockchainNetworkId,
  CreateWatchlistPayload,
  UpdateWatchlistPayload,
  WatchlistEntry,
  WatchlistSummary,
} from '@/types/wallet';
import { useAuth } from '@/context/AuthContext';
import { useSettings } from '@/context/SettingsContext';
import { isApiConfigured } from '@/services/api';
import {
  createWatchlistEntry,
  deleteWatchlistEntry,
  listWatchlist,
  updateWatchlistEntry,
} from '@/services/watchlistService';

interface WatchlistContextValue {
  items: WatchlistEntry[];
  summary: WatchlistSummary;
  loading: boolean;
  error: string | null;
  refreshWatchlist: () => Promise<void>;
  addWallet: (payload: CreateWatchlistPayload) => Promise<WatchlistEntry>;
  updateWallet: (id: string, updates: UpdateWatchlistPayload) => Promise<WatchlistEntry>;
  removeWallet: (id: string) => Promise<void>;
  isWatched: (walletAddress: string, blockchain?: BlockchainNetworkId) => boolean;
  findWatchedEntry: (
    walletAddress: string,
    blockchain?: BlockchainNetworkId
  ) => WatchlistEntry | undefined;
}

const EMPTY_SUMMARY: WatchlistSummary = {
  totalSaved: 0,
  highCriticalRisk: 0,
  notAnalyzed: 0,
  recentlyAdded: 0,
};

const WatchlistContext = createContext<WatchlistContextValue | undefined>(undefined);

export function WatchlistProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isDemoSession } = useAuth();
  const { useDemoMode } = useSettings();

  const [items, setItems] = useState<WatchlistEntry[]>([]);
  const [summary, setSummary] = useState<WatchlistSummary>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveDemoMode = useDemoMode || (!isAuthenticated && isDemoSession) || !isApiConfigured();

  const refreshWatchlist = useCallback(async () => {
    if (!isAuthenticated && !effectiveDemoMode) {
      setItems([]);
      setSummary(EMPTY_SUMMARY);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await listWatchlist({}, { useDemoMode: effectiveDemoMode });
      setItems(res.items);
      setSummary(res.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load watchlist.');
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, effectiveDemoMode]);

  useEffect(() => {
    refreshWatchlist();
  }, [refreshWatchlist]);

  const findWatchedEntry = useCallback(
    (walletAddress: string, blockchain?: BlockchainNetworkId) => {
      const normalized = walletAddress.trim().toLowerCase();
      if (!normalized) return undefined;
      return items.find(
        (item) =>
          item.walletAddress.toLowerCase() === normalized &&
          (!blockchain || item.blockchain === blockchain)
      );
    },
    [items]
  );

  const isWatched = useCallback(
    (walletAddress: string, blockchain?: BlockchainNetworkId) =>
      Boolean(findWatchedEntry(walletAddress, blockchain)),
    [findWatchedEntry]
  );

  const addWallet = async (payload: CreateWatchlistPayload): Promise<WatchlistEntry> => {
    const created = await createWatchlistEntry(payload, {
      useDemoMode: effectiveDemoMode,
    });
    await refreshWatchlist();
    return created;
  };

  const updateWallet = async (
    id: string,
    updates: UpdateWatchlistPayload
  ): Promise<WatchlistEntry> => {
    const updated = await updateWatchlistEntry(id, updates, {
      useDemoMode: effectiveDemoMode,
    });
    await refreshWatchlist();
    return updated;
  };

  const removeWallet = async (id: string): Promise<void> => {
    await deleteWatchlistEntry(id, { useDemoMode: effectiveDemoMode });
    await refreshWatchlist();
  };

  return (
    <WatchlistContext.Provider
      value={{
        items,
        summary,
        loading,
        error,
        refreshWatchlist,
        addWallet,
        updateWallet,
        removeWallet,
        isWatched,
        findWatchedEntry,
      }}
    >
      {children}
    </WatchlistContext.Provider>
  );
}

export function useWatchlist() {
  const ctx = useContext(WatchlistContext);
  if (!ctx) {
    throw new Error('useWatchlist must be used within WatchlistProvider');
  }
  return ctx;
}
