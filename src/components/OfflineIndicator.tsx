import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 min-[840px]:bottom-4 left-4 z-50 inline-flex items-center gap-2 rounded-[12px] bg-surface border border-status-warning/35 px-3.5 py-2 text-[12.5px] font-medium text-ink shadow-[0_8px_24px_rgba(0,0,0,0.12)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.5)] animate-sheet-in"
    >
      <WifiOff className="w-3.5 h-3.5 text-status-warning shrink-0" />
      <span>You’re offline — showing cached data</span>
    </div>
  );
}
