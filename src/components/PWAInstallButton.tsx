import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'rail' | 'settings';
}

export function PWAInstallButton({ variant = 'settings' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  const label = isInstallable ? 'Install Alcove' : 'Add to Home Screen';

  return (
    <>
      {variant === 'rail' ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full h-9.5 px-3 mb-2 rounded-[12px] bg-surface-subtle border border-hairline hover:bg-surface-muted text-ink text-[13.5px] font-medium flex items-center gap-2.5 transition-colors cursor-pointer"
        >
          <Download className="w-4 h-4 text-accent shrink-0" />
          <span className="truncate">{label}</span>
        </button>
      ) : (
        <div>
          <h2 className="text-[12.5px] font-medium text-ink-secondary px-1 mb-2">
            App
          </h2>
          <div className="rounded-[20px] bg-surface border border-hairline overflow-hidden">
            <div className="px-5 py-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-[14.5px] font-medium text-ink">
                  {label}
                </div>
                <p className="mt-0.5 text-[12.5px] text-ink-secondary leading-snug">
                  {isInstallable
                    ? 'Open Alcove in its own window with quick access from your device.'
                    : 'Install Alcove on your iPhone or iPad home screen via Safari.'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleClick}
                className="h-9 px-3.5 rounded-[10px] bg-accent hover:bg-accent-hover text-white text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {isInstallable ? (
                  <Download className="w-3.5 h-3.5" />
                ) : (
                  <Share className="w-3.5 h-3.5" />
                )}
                {isInstallable ? 'Install' : 'How to'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-[85] bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Install Alcove on iPhone or iPad"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[380px] rounded-[24px] bg-surface border border-hairline p-6 animate-sheet-in"
          >
            <div className="flex items-start justify-between gap-3 mb-3">
              <h3 className="text-[19px] font-semibold tracking-title text-ink">
                Install on iPhone or iPad
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close"
                className="w-8 h-8 rounded-[10px] flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="space-y-2.5 text-[14px] text-ink-secondary leading-relaxed">
              <li>
                1. Tap the <span className="font-medium text-ink">Share</span> button in the Safari toolbar.
              </li>
              <li>
                2. Scroll down and tap <span className="font-medium text-ink">Add to Home Screen</span>.
              </li>
              <li>
                3. Tap <span className="font-medium text-ink">Add</span> to place Alcove on your home screen.
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full h-10 rounded-[12px] bg-surface-muted hover:opacity-85 text-ink text-[14px] font-medium transition-opacity cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
}
