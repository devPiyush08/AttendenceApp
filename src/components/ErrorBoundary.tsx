import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<Props, State> {
  declare props: Props;
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    let message = 'Something went wrong while loading your data.';
    if (error.message.includes('Quota exceeded')) {
      message = 'Daily cloud storage quota has been reached. Quota resets at midnight Pacific time.';
    } else if (error.message.includes('Missing or insufficient permissions')) {
      message = 'Unable to access your records due to permissions. Please sign out and sign in again.';
    } else if (error.message.includes('offline')) {
      message = 'You appear to be offline. Cached changes will sync when your connection returns.';
    }
    return { hasError: true, message };
  }

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="flex min-h-screen items-center justify-center p-6"
          style={{ color: 'var(--ink)' }}
        >
          <div className="sk-card w-full max-w-md p-8 text-center">
            <div
              className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-xl"
              style={{
                background: 'var(--terra-bg)',
                color: 'var(--terra)',
                border: '2px solid var(--border)',
                boxShadow: 'var(--shadow-sm)',
              }}
            >
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h1 className="serif text-xl">Unable to load view</h1>
            <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="sk-btn sk-btn-primary mt-6 inline-flex items-center gap-2 px-5 py-2.5 text-sm"
            >
              <RotateCcw className="h-4 w-4" />
              Reload App
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
