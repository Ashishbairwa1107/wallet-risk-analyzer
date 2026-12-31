import React from 'react';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    if (import.meta.env.DEV) {
      console.error('[ErrorBoundary]', error, info.componentStack);
    }
  }

  handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  handleGoHome = () => {
    this.setState({ hasError: false, errorMessage: '' });
    window.location.href = '/';
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] p-6 text-[var(--text-primary)]">
          <div className="w-full max-w-md rounded-2xl border border-red-300/70 bg-white p-6 shadow-xl dark:border-red-500/30 dark:bg-[#131E34]">
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-red-200 bg-red-500/10 text-red-600 dark:border-red-500/30 dark:text-red-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h1 className="text-base font-bold text-slate-900 dark:text-white">
                  Something went wrong
                </h1>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  The interface encountered an unexpected error. Your saved backend records are safe.
                </p>
                {import.meta.env.DEV && this.state.errorMessage && (
                  <p className="mt-2 break-words rounded-lg bg-slate-100 p-2 font-mono text-[11px] text-red-700 dark:bg-[#0D1526] dark:text-red-300">
                    {this.state.errorMessage}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="wra-btn-primary"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reload Page
                  </button>
                  <button
                    type="button"
                    onClick={this.handleGoHome}
                    className="wra-btn-secondary"
                  >
                    <Home className="h-3.5 w-3.5" />
                    Go Home
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
