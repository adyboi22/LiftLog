import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export default class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Keep error visible in dev/console diagnostics without crashing the root tree.
    console.error('LiftLog rendering error:', error, info);
  }

  private handleResetView = () => {
    this.setState({ error: null });
  };

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.error) {
      return (
        <main className="app-shell db-loading-shell">
          <div className="error-boundary-card" role="alert">
            <span className="error-boundary-icon" aria-hidden="true">
              <AlertTriangle size={24} />
            </span>
            <span className="eyebrow">UNEXPECTED APPLICATION ERROR</span>
            <h1>Something went wrong</h1>
            <p>
              LiftLog encountered an unexpected rendering error. Your saved workouts, routines,
              and sessions in IndexedDB were not cleared.
            </p>
            <p className="error-boundary-detail">{this.state.error.message || 'Unknown UI error'}</p>
            <div className="form-actions">
              <button type="button" className="secondary-button" onClick={this.handleResetView}>
                Try recovering view
              </button>
              <button type="button" className="primary-button" onClick={this.handleReload}>
                <RotateCcw size={15} /> Reload app
              </button>
            </div>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
