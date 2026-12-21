import { useEffect } from 'react';
import { Check, AlertCircle } from 'lucide-react';

export interface ToastMessage {
  id: number;
  text: string;
  tone?: 'default' | 'success' | 'error';
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onDismiss, 3200);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss]);

  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 min-[840px]:bottom-6 left-1/2 -translate-x-1/2 z-[90] animate-sheet-in pointer-events-none"
    >
      <div className="pointer-events-auto inline-flex items-center gap-2.5 px-4 py-2.5 rounded-full bg-[#1D1D1F] dark:bg-[#2C2C2E] text-white border border-white/10 text-[13px] font-medium whitespace-nowrap">
        {toast.tone === 'success' && <Check className="w-3.5 h-3.5 text-[#30D158] shrink-0" />}
        {toast.tone === 'error' && <AlertCircle className="w-3.5 h-3.5 text-[#FF453A] shrink-0" />}
        <span>{toast.text}</span>
      </div>
    </div>
  );
}
