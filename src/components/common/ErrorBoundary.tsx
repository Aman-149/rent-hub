import React from 'react';
import { AlertTriangle } from 'lucide-react';

interface Props {
  children: React.ReactNode;
  /** When this changes (e.g. the address), the error is cleared and the page is tried again. */
  resetKey?: string;
}

/** Shows a message instead of a blank screen when a page crashes. */
export class ErrorBoundary extends React.Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error('Page crashed:', error);
  }

  componentDidUpdate(previous: Props) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) {
      this.setState({ failed: false });
    }
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="min-h-[60vh] flex flex-col items-center justify-center px-4 text-center">
        <AlertTriangle className="w-12 h-12 text-rose-500 mb-4" />
        <h1 className="text-xl font-bold text-zinc-900">Something went wrong on this page</h1>
        <p className="text-sm text-zinc-600 mt-2 max-w-sm">Try loading it again. If it keeps happening, go back to the home page.</p>
        <div className="flex flex-wrap justify-center gap-3 mt-6">
          <button onClick={() => window.location.reload()} className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-xl transition-colors">
            Reload page
          </button>
          <a href="/" className="px-5 py-2.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-sm font-semibold rounded-xl transition-colors">
            Go to home page
          </a>
        </div>
      </div>
    );
  }
}
