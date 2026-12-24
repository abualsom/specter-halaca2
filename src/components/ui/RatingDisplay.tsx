import React from 'react';
import { AlertCircle, CheckCircle2, CircleDot, MinusCircle, Star } from 'lucide-react';
import { getRatingMeta } from '../../lib/format';
import type { EvaluationRating } from '../../types';

interface RatingDisplayProps {
  rating: EvaluationRating | null | undefined;
  showText?: boolean;
}

export function RatingIcon({ rating, className = 'w-4 h-4' }: { rating: EvaluationRating; className?: string }) {
  switch (rating) {
    case 'excellent':
      return <Star className={className} />;
    case 'very_good':
      return <CheckCircle2 className={className} />;
    case 'good':
      return <CircleDot className={className} />;
    case 'acceptable':
      return <MinusCircle className={className} />;
    case 'unacceptable':
      return <AlertCircle className={className} />;
  }
}

export function RatingDisplay({ rating, showText = true }: RatingDisplayProps) {
  const meta = getRatingMeta(rating);
  if (!meta) {
    return <span className="text-xs text-[var(--ink-muted)]">—</span>;
  }

  return (
    <span
      className="inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap"
      style={{ color: meta.colorVar }}
    >
      <RatingIcon rating={meta.key} className="w-4 h-4 shrink-0" />
      {showText && <span>{meta.label}</span>}
    </span>
  );
}
