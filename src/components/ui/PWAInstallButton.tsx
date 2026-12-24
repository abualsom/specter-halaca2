import React from 'react';
import { Check, Download } from 'lucide-react';
import { usePWAInstall } from '../../lib/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  showInstalledState?: boolean;
  className?: string;
}

export function PWAInstallButton({
  compact = false,
  showInstalledState = false,
  className = '',
}: PWAInstallButtonProps) {
  const { canInstall, isInstalled, installing, install } = usePWAInstall();

  if (isInstalled) {
    if (!showInstalledState) return null;
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl bg-[var(--brand-soft)] text-[var(--brand)] border border-[var(--brand-border)] whitespace-nowrap ${className}`}
      >
        <Check className="w-3.5 h-3.5" />
        <span>تم التثبيت</span>
      </span>
    );
  }

  // Strictly hide when native browser install prompt isn't supported — no manual instructions
  if (!canInstall) return null;

  return (
    <button
      type="button"
      onClick={() => {
        void install();
      }}
      disabled={installing}
      className={`inline-flex items-center gap-1.5 ${
        compact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm'
      } font-medium rounded-xl bg-[var(--brand)] text-[var(--brand-ink)] hover:bg-[var(--brand-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${className}`}
    >
      <Download className="w-4 h-4" />
      <span>{installing ? 'جارٍ التثبيت...' : 'تثبيت التطبيق'}</span>
    </button>
  );
}
