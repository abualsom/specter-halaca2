import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';

export function UpdateNoticeBanner() {
  const [swUpdateAvailable, setSwUpdateAvailable] = useState(false);

  useEffect(() => {
    const onSwUpdated = () => setSwUpdateAvailable(true);
    window.addEventListener('halaqat:sw-updated', onSwUpdated);
    return () => window.removeEventListener('halaqat:sw-updated', onSwUpdated);
  }, []);

  const applySwUpdate = () => {
    navigator.serviceWorker?.getRegistration().then((reg) => {
      reg?.waiting?.postMessage({ type: 'SKIP_WAITING' });
    });
    window.location.reload();
  };

  if (!swUpdateAvailable) return null;

  return (
    <div className="no-print fixed bottom-4 left-4 z-50 rounded-xl luxury-card border border-[var(--gold-border)] px-3.5 py-2.5 flex items-center gap-3 animate-soft-in">
      <span className="text-xs font-medium text-[var(--ink)]">يتوفر تحديث</span>
      <button
        type="button"
        onClick={applySwUpdate}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[var(--brand)] text-[var(--brand-ink)] cursor-pointer"
      >
        <RefreshCw className="w-3.5 h-3.5" />
        <span>تحديث</span>
      </button>
    </div>
  );
}
