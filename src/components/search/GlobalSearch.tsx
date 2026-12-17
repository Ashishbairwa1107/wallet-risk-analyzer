import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, Search, X } from 'lucide-react';
import { useGlobalSearch } from '@/hooks/useGlobalSearch';
import { useSettings } from '@/context/SettingsContext';
import { SearchDropdown } from './SearchDropdown';

export function GlobalSearch() {
  const navigate = useNavigate();
  const { setUseDemoMode } = useSettings();
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);
  const [mobileExpanded, setMobileExpanded] = useState(false);

  const {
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
  } = useGlobalSearch();

  const isMac = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return /Mac|iPod|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
  }, []);

  const isTyping = query.trim().length >= 2 && query.trim() !== debouncedQuery;

  // Global keyboard shortcut: Ctrl+K / Cmd+K
  useEffect(() => {
    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        const isDesktopVisible =
          inputRef.current && inputRef.current.offsetParent !== null;
        if (isDesktopVisible) {
          inputRef.current?.focus();
          setIsOpen(true);
        } else {
          setMobileExpanded(true);
          setIsOpen(true);
          window.setTimeout(() => mobileInputRef.current?.focus(), 20);
        }
      }
    };

    document.addEventListener('keydown', handleGlobalKeyDown);
    return () => document.removeEventListener('keydown', handleGlobalKeyDown);
  }, [setIsOpen]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setMobileExpanded(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [setIsOpen]);

  const handleSelectRoute = (route: string) => {
    setIsOpen(false);
    setMobileExpanded(false);
    navigate(route);
  };

  const handleViewAll = () => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;
    setIsOpen(false);
    setMobileExpanded(false);
    navigate(`/search?q=${encodeURIComponent(trimmed)}`);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
      setMobileExpanded(false);
      e.currentTarget.blur();
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) setIsOpen(true);
      moveSelection('down');
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) setIsOpen(true);
      moveSelection('up');
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      if (activeIndex >= 0 && flattenedItems[activeIndex]) {
        handleSelectRoute(flattenedItems[activeIndex].targetRoute);
        return;
      }
      if (flattenedItems.length > 0) {
        handleSelectRoute(flattenedItems[0].targetRoute);
        return;
      }
      if (query.trim().length >= 2) {
        handleViewAll();
      }
    }
  };

  const handleSwitchToApiMode = () => {
    setUseDemoMode(false);
    retry();
  };

  const handleSignIn = () => {
    setIsOpen(false);
    setMobileExpanded(false);
    navigate('/login');
  };

  return (
    <div ref={containerRef} className="relative flex items-center">
      {/* Desktop / Tablet Search Input */}
      <div className="relative hidden md:block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setIsOpen(true)}
          onKeyDown={handleInputKeyDown}
          role="combobox"
          aria-expanded={isOpen}
          aria-controls="global-search-listbox"
          aria-autocomplete="list"
          aria-label="Global search across wallets, transactions, cases, and analyses"
          placeholder="Search wallets, transactions, cases..."
          className="w-64 rounded-xl border border-slate-200/90 bg-slate-50/95 py-1.5 pl-9 pr-16 text-xs text-slate-900 placeholder-slate-400 shadow-sm transition focus:border-amber-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-400/20 dark:border-[#263654] dark:bg-[#070D19] dark:text-slate-100 dark:placeholder-slate-500 dark:focus:border-amber-400 dark:focus:bg-[#0D1526] lg:w-80 xl:w-96"
        />

        <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
          {status === 'loading' && (
            <Loader2
              aria-label="Searching"
              className="h-3.5 w-3.5 animate-spin text-amber-500 dark:text-amber-400"
            />
          )}

          {query.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                reset();
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="rounded-md p-0.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-[#1A2640] dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : (
            <kbd className="hidden rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-sans text-[10px] font-semibold text-slate-400 dark:border-[#263654] dark:bg-[#131E34] dark:text-slate-400 sm:inline-block">
              {isMac ? '⌘K' : 'Ctrl+K'}
            </kbd>
          )}
        </div>
      </div>

      {/* Mobile Search Trigger Button */}
      <button
        type="button"
        onClick={() => {
          setMobileExpanded((prev) => {
            const next = !prev;
            setIsOpen(next);
            if (next) {
              window.setTimeout(() => mobileInputRef.current?.focus(), 20);
            }
            return next;
          });
        }}
        aria-label="Open global search"
        aria-expanded={mobileExpanded}
        className="rounded-xl border border-slate-200/90 bg-white p-2 text-slate-600 shadow-sm transition hover:border-amber-300 hover:bg-amber-50/60 hover:text-amber-600 dark:border-[#263654] dark:bg-[#131E34] dark:text-slate-300 dark:hover:border-amber-400/40 dark:hover:bg-[#1A2640] md:hidden"
      >
        <Search className="h-4 w-4" />
      </button>

      {/* Mobile Search Bar Overlay */}
      {mobileExpanded && (
        <div className="fixed inset-x-0 top-16 z-50 border-b border-slate-200 bg-white px-4 py-3 shadow-lg dark:border-[#1E2D47] dark:bg-[#0D1526] md:hidden">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              ref={mobileInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => setIsOpen(true)}
              onKeyDown={handleInputKeyDown}
              aria-label="Mobile global search"
              placeholder="Search wallets, transactions, cases..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2 pl-9 pr-14 text-xs text-slate-900 placeholder-slate-400 focus:border-amber-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-400/20 dark:border-[#263654] dark:bg-[#070D19] dark:text-slate-100"
            />
            <div className="absolute right-2.5 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
              {status === 'loading' && (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-500" />
              )}
              <button
                type="button"
                onClick={() => {
                  if (query.length > 0) {
                    reset();
                    mobileInputRef.current?.focus();
                  } else {
                    setMobileExpanded(false);
                    setIsOpen(false);
                  }
                }}
                aria-label={query.length > 0 ? 'Clear search' : 'Close search'}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-[#1A2640]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="relative">
            <SearchDropdown
              isOpen={isOpen}
              query={query}
              isTyping={isTyping}
              status={status}
              data={data}
              error={error}
              isDemoBlocked={isDemoBlocked}
              activeIndex={activeIndex}
              flattenedItems={flattenedItems}
              onHoverIndex={setActiveIndex}
              onSelectResult={handleSelectRoute}
              onViewAll={handleViewAll}
              onRetry={retry}
              onSwitchToApiMode={handleSwitchToApiMode}
              onSignIn={handleSignIn}
            />
          </div>
        </div>
      )}

      {/* Desktop Search Dropdown */}
      {!mobileExpanded && (
        <div className="hidden md:block">
          <SearchDropdown
            isOpen={isOpen}
            query={query}
            isTyping={isTyping}
            status={status}
            data={data}
            error={error}
            isDemoBlocked={isDemoBlocked}
            activeIndex={activeIndex}
            flattenedItems={flattenedItems}
            onHoverIndex={setActiveIndex}
            onSelectResult={handleSelectRoute}
            onViewAll={handleViewAll}
            onRetry={retry}
            onSwitchToApiMode={handleSwitchToApiMode}
            onSignIn={handleSignIn}
          />
        </div>
      )}
    </div>
  );
}
