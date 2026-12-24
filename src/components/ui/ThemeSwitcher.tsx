import React, { useEffect, useRef, useState } from 'react';
import { Check, Palette } from 'lucide-react';
import { THEME_OPTIONS } from '../../lib/format';
import type { ThemeId } from '../../types';

interface ThemeSwitcherProps {
  currentTheme: ThemeId;
  onSelectTheme: (theme: ThemeId) => void;
  compact?: boolean;
}

export function ThemeSwitcher({
  currentTheme,
  onSelectTheme,
  compact = false,
}: ThemeSwitcherProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  const activeMeta = THEME_OPTIONS.find((t) => t.id === currentTheme) || THEME_OPTIONS[0];

  return (
    <div ref={rootRef} className="relative no-print">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="تغيير المظهر"
        aria-expanded={open}
        className={`inline-flex items-center gap-1.5 ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-xs sm:text-sm'
        } font-medium rounded-xl bg-[var(--surface-muted)] hover:bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:text-[var(--ink)] transition-colors cursor-pointer whitespace-nowrap shrink-0`}
      >
        <Palette className="w-4 h-4 text-[var(--gold)]" />
        <span className="hidden sm:inline">{activeMeta.name}</span>
      </button>

      {open && (
        <div className="absolute left-0 top-full mt-2 w-56 rounded-2xl luxury-card p-2 z-50 animate-soft-in">
          <div className="space-y-1">
            {THEME_OPTIONS.map((t) => {
              const selected = currentTheme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    onSelectTheme(t.id);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-right transition-colors cursor-pointer min-h-[42px] border ${
                    selected
                      ? 'bg-[var(--brand-soft)] text-[var(--brand)] border-[var(--brand-border)]'
                      : 'border-transparent text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-8 h-5 rounded-md p-0.5 flex items-center justify-center gap-0.5 shrink-0 border"
                      style={{ backgroundColor: t.canvas, borderColor: t.border }}
                    >
                      <span className="w-2.5 h-2 rounded-sm" style={{ backgroundColor: t.brand }} />
                      <span className="w-2 h-2 rounded-sm" style={{ backgroundColor: t.gold }} />
                    </span>
                    <span className={`text-xs truncate ${selected ? 'font-bold' : 'font-medium'}`}>
                      {t.name}
                    </span>
                  </div>
                  {selected && <Check className="w-4 h-4 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
