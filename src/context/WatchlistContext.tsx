import React, { createContext, useContext, useState } from 'react';
import { BlockchainNetworkId, WatchlistEntry } from '@/types/wallet';
import { PRIMARY_DEMO_WALLET, SECONDARY_DEMO_WALLET } from '@/data/demoData';

interface WatchlistContextValue {
  items: WatchlistEntry[];
  addWallet: (entry: {
    walletAddress: string;
    chain: BlockchainNetworkId;
    label?: string;
    notes?: string;
    alertThreshold?: number;
    monitoringPreference?: WatchlistEntry['monitoringPreference'];
  }) => { added: boolean; reason?: string };
  removeWallet: (walletAddress: string, chain?: BlockchainNetworkId) => void;
  updateWallet: (id: string, updates: Partial<WatchlistEntry>) => void;
  isWatched: (walletAddress: string, chain?: BlockchainNetworkId) => boolean;
}

const WATCHLIST_STORAGE_KEY = 'wra_watchlist_entries';

const DEFAULT_WATCHLIST: WatchlistEntry[] = [
  {
    id: 'wl-demo-1',
    walletAddress: PRIMARY_DEMO_WALLET,
    chain: 'ethereum',
    label: 'Sample Pass-Through Wallet',
    notes: 'Illustrative high-risk pass-through profile for demonstration.',
    addedAt: '2026-12-01T10:20:00Z',
    alertThreshold: 60,
    monitoringPreference: 'manual',
  },
  {
    id: 'wl-demo-2',
    walletAddress: SECONDARY_DEMO_WALLET,
    chain: 'ethereum',
    label: 'Sample DeFi Relay Exposure',
    notes: 'Illustrative medium-risk profile with indirect relay link.',
    addedAt: '2026-11-30T16:45:00Z',
    alertThreshold: 60,
    monitoringPreference: 'manual',
  },
];

const WatchlistContext = createContext<WatchlistContextValue | undefined>(undefined);

export function WatchlistProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<WatchlistEntry[]>(() => {
    try {
      const raw = localStorage.getItem(WATCHLIST_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as WatchlistEntry[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_WATCHLIST;
  });

  const persist = (next: WatchlistEntry[]) => {
    setItems(next);
    try {
      localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const isWatched = (walletAddress: string, chain?: BlockchainNetworkId) => {
    const normalized = walletAddress.trim().toLowerCase();
    return items.some(
      (item) =>
        item.walletAddress.toLowerCase() === normalized && (!chain || item.chain === chain)
    );
  };

  const addWallet: WatchlistContextValue['addWallet'] = ({
    walletAddress,
    chain,
    label,
    notes,
    alertThreshold = 60,
    monitoringPreference = 'manual',
  }) => {
    const trimmed = walletAddress.trim();
    if (isWatched(trimmed, chain)) {
      return { added: false, reason: 'Wallet is already on your watchlist for this network.' };
    }

    const newEntry: WatchlistEntry = {
      id: `wl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      walletAddress: trimmed,
      chain,
      label: label?.trim() || `${trimmed.slice(0, 8)}...${trimmed.slice(-4)}`,
      notes: notes?.trim(),
      addedAt: new Date().toISOString(),
      alertThreshold,
      monitoringPreference,
    };

    persist([newEntry, ...items]);
    return { added: true };
  };

  const removeWallet = (walletAddress: string, chain?: BlockchainNetworkId) => {
    const normalized = walletAddress.trim().toLowerCase();
    persist(
      items.filter(
        (item) =>
          !(
            item.walletAddress.toLowerCase() === normalized &&
            (!chain || item.chain === chain)
          )
      )
    );
  };

  const updateWallet = (id: string, updates: Partial<WatchlistEntry>) => {
    persist(items.map((item) => (item.id === id ? { ...item, ...updates } : item)));
  };

  return (
    <WatchlistContext.Provider
      value={{ items, addWallet, removeWallet, updateWallet, isWatched }}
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
