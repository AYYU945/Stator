import React from 'react';
import { AlertTriangle, RotateCcw, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  scopeLabel?: string;
  resetKey?: string | number;
  fullPage?: boolean;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
        ? error
        : 'An unexpected local rendering error occurred.';
    return {
      hasError: true,
      errorMessage: message,
    };
  }

  public componentDidCatch(error: unknown, errorInfo: React.ErrorInfo): void {
    console.error(`[Stator ErrorBoundary:${this.props.scopeLabel || 'app'}]`, error, errorInfo);
  }

  public componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
    this.props.onReset?.();
  };

  private handleReload = (): void => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  public render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const scope = this.props.scopeLabel || 'Workspace';

    return (
      <div
        role="alert"
        className={
          this.props.fullPage
            ? 'min-h-screen w-full flex items-center justify-center p-6 bg-[var(--stator-bg)] text-[var(--stator-fg)]'
            : 'w-full flex items-center justify-center p-6 sm:p-10 min-h-[360px]'
        }
      >
        <div className="max-w-md w-full rounded-xl border border-[var(--stator-border-strong)] bg-[var(--stator-surface)] p-6 stator-surface-elevated">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--stator-warning)]/35 bg-[var(--stator-warning-soft)] text-[var(--stator-warning)]">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-semibold text-[var(--stator-fg)]">
                {scope} encountered an issue
              </h2>
              <p className="mt-1 text-sm text-[var(--stator-fg-muted)] leading-relaxed">
                Your files remain local in browser memory. Reset this panel to continue working without losing your session.
              </p>
              {this.state.errorMessage && (
                <p className="mt-3 rounded-lg border border-[var(--stator-border)] bg-[var(--stator-bg)] px-3 py-2 font-mono text-xs text-[var(--stator-fg-muted)] break-words">
                  {this.state.errorMessage}
                </p>
              )}
              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={this.handleReset}
                  className="inline-flex items-center gap-2 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] px-3.5 py-2 text-xs font-medium text-[var(--stator-cta-fg)] transition-colors cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Try again
                </button>
                <button
                  type="button"
                  onClick={this.handleReload}
                  className="inline-flex items-center gap-2 rounded-lg border border-[var(--stator-border-control)] bg-[var(--stator-surface)] px-3.5 py-2 text-xs font-medium text-[var(--stator-fg)] transition-colors hover:bg-[var(--stator-surface-2)] cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reload app
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }
}
