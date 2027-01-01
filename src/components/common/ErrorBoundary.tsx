import React from 'react';
import { AlertTriangle, Home, RefreshCw, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  moduleName?: string;
  resetKey?: string;
  compact?: boolean;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (
      this.state.hasError &&
      this.props.resetKey !== undefined &&
      prevProps.resetKey !== this.props.resetKey
    ) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    if (import.meta.env.DEV) {
      console.error(
        `[ErrorBoundary${this.props.moduleName ? `:${this.props.moduleName}` : ''}]`,
        error,
        info.componentStack
      );
    }
  }

  handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
    this.props.onReset?.();
  };

  handleGoHome = () => {
    this.setState({ hasError: false, errorMessage: '' });
    window.location.href = '/';
  };

  render() {
    if (this.state.hasError) {
      const heading = this.props.moduleName
        ? `Unable to render ${this.props.moduleName}`
        : 'Something went wrong';
      const description = this.props.compact
        ? 'This module encountered an unexpected error. Other modules remain available — you can retry or navigate away using the sidebar.'
        : 'The interface encountered an unexpected error. Your saved backend records are safe.';

      return (
        <div
          className={`flex items-center justify-center p-6 text-[var(--text-primary)] ${
            this.props.compact ? 'min-h-[360px]' : 'min-h-screen bg-[var(--bg-canvas)]'
          }`}
          role="alert"
        >
          <div className="w-full max-w-md rounded-2xl border border-red-300/70 bg-white p-6 shadow-xl dark:border-red-500/30 dark:bg-[#131E34]">
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-red-200 bg-red-500/10 text-red-600 dark:border-red-500/30 dark:text-red-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h1 className="text-base font-bold text-slate-900 dark:text-white">{heading}</h1>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {description}
                </p>
                {import.meta.env.DEV && this.state.errorMessage && (
                  <p className="mt-2 break-words rounded-lg bg-slate-100 p-2 font-mono text-[11px] text-red-700 dark:bg-[#0D1526] dark:text-red-300">
                    {this.state.errorMessage}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={this.handleReset}
                    className="wra-btn-primary"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry
                  </button>
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="wra-btn-secondary"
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
