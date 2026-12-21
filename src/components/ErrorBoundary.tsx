import React from 'react';
import { RotateCcw } from 'lucide-react';
import { AlcoveLogo } from './AlcoveLogo';
import { extractFriendlyFirestoreMessage } from '../lib/firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: extractFriendlyFirestoreMessage(error),
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Alcove ErrorBoundary caught:', error);
  }

  handleReload = (): void => {
    window.location.reload();
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-canvas text-ink flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-[24px] bg-surface border border-hairline p-8 text-center">
            <div className="flex justify-center mb-5">
              <AlcoveLogo size="md" />
            </div>
            <h1 className="text-[22px] font-semibold tracking-headline text-ink">
              Something went wrong
            </h1>
            <p className="mt-2 text-[14px] text-ink-secondary leading-relaxed">
              {this.state.message || 'An unexpected error interrupted Alcove.'}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-6 inline-flex items-center justify-center gap-2 h-11 px-5 rounded-[12px] bg-accent hover:bg-accent-hover text-white text-[14px] font-medium transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Reload Alcove
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
