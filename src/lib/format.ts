import type { EvaluationRating, StudentStatus, ThemeId } from '../types';

export const RATINGS: Array<{
  key: EvaluationRating;
  label: string;
  score: number;
  colorVar: string;
  bgVar: string;
}> = [
  {
    key: 'excellent',
    label: 'ممتاز',
    score: 5,
    colorVar: 'var(--eval-excellent)',
    bgVar: 'var(--eval-excellent-bg)',
  },
  {
    key: 'very_good',
    label: 'جيد جداً',
    score: 4,
    colorVar: 'var(--eval-very-good)',
    bgVar: 'var(--eval-very-good-bg)',
  },
  {
    key: 'good',
    label: 'جيد',
    score: 3,
    colorVar: 'var(--eval-good)',
    bgVar: 'var(--eval-good-bg)',
  },
  {
    key: 'acceptable',
    label: 'مقبول',
    score: 2,
    colorVar: 'var(--eval-acceptable)',
    bgVar: 'var(--eval-acceptable-bg)',
  },
  {
    key: 'unacceptable',
    label: 'غير مقبول',
    score: 1,
    colorVar: 'var(--eval-unacceptable)',
    bgVar: 'var(--eval-unacceptable-bg)',
  },
];

export function getRatingMeta(rating: EvaluationRating | null | undefined) {
  return RATINGS.find((r) => r.key === rating) || null;
}

export function scoreToRatingLabel(score: number | null | undefined): string {
  if (score === null || score === undefined || Number.isNaN(score)) return '—';
  if (score >= 4.5) return 'ممتاز';
  if (score >= 3.5) return 'جيد جداً';
  if (score >= 2.5) return 'جيد';
  if (score >= 1.5) return 'مقبول';
  return 'غير مقبول';
}

export function getStatusLabel(status: StudentStatus): string {
  if (status === 'active') return 'نشط';
  if (status === 'paused') return 'متوقف مؤقتاً';
  return 'مؤرشف';
}

export function todayLocalISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentWeekRange(): { start: string; end: string; label: string } {
  const startD = new Date();
  const day = startD.getDay();
  const diff = (day + 1) % 7; // Saturday start
  startD.setDate(startD.getDate() - diff);
  const endD = new Date(startD);
  endD.setDate(startD.getDate() + 6);

  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const label = `أسبوع ${startD.toLocaleDateString('ar-SA', { day: 'numeric', month: 'long' })}`;
  return { start: fmt(startD), end: fmt(endD), label };
}

export function formatArabicDate(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  try {
    const d = isoDate.length === 10 ? new Date(`${isoDate}T12:00:00`) : new Date(isoDate);
    if (Number.isNaN(d.getTime())) return isoDate;
    return d.toLocaleDateString('ar', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return isoDate;
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const THEME_OPTIONS: Array<{
  id: ThemeId;
  name: string;
  description: string;
  brand: string;
  gold: string;
  canvas: string;
  surface: string;
  border: string;
  ink: string;
  themeColor: string;
  isDark: boolean;
}> = [
  {
    id: 'dark',
    name: 'الفحمي والزمردي',
    description: 'داكن هادئ بلمسات زمردية وذهبية',
    brand: '#37a97e',
    gold: '#d4af63',
    canvas: '#111518',
    surface: '#1a2024',
    border: '#2c353c',
    ink: '#f1f3f2',
    themeColor: '#111518',
    isDark: true,
  },
  {
    id: 'light',
    name: 'العاجي المشرق',
    description: 'فاتح نقي ومريح للقراءة',
    brand: '#0f563d',
    gold: '#b5882a',
    canvas: '#f7f8f5',
    surface: '#ffffff',
    border: '#e2e6df',
    ink: '#15231e',
    themeColor: '#f7f8f5',
    isDark: false,
  },
  {
    id: 'emerald',
    name: 'الروضة الزمردية',
    description: 'أخضر داكن ملكي ونحاس دافئ',
    brand: '#42b68b',
    gold: '#d9b566',
    canvas: '#0c1916',
    surface: '#132622',
    border: '#244038',
    ink: '#edf5f1',
    themeColor: '#0c1916',
    isDark: true,
  },
  {
    id: 'elegant',
    name: 'الرملي الدافئ',
    description: 'كتان دافئ ببرونز ومريمية هادئة',
    brand: '#6b4e2e',
    gold: '#a87d2e',
    canvas: '#f4efe6',
    surface: '#fffcf7',
    border: '#dfd4c1',
    ink: '#241c13',
    themeColor: '#f4efe6',
    isDark: false,
  },
  {
    id: 'midnight',
    name: 'السماوي الليلي',
    description: 'أزرق كحلي فاخر وفضة ذهبية',
    brand: '#5fa0d0',
    gold: '#d6b468',
    canvas: '#0e1420',
    surface: '#151e30',
    border: '#283652',
    ink: '#edf2fa',
    themeColor: '#0e1420',
    isDark: true,
  },
];

export const BADGE_ICON_OPTIONS = [
  { id: 'award', label: 'وسام التميز' },
  { id: 'book-open', label: 'المصحف والحفظ' },
  { id: 'star', label: 'النجمة الذهبية' },
  { id: 'shield-check', label: 'الانضباط' },
  { id: 'calendar-check', label: 'الحضور المثالي' },
  { id: 'check-circle', label: 'الإتقان' },
  { id: 'trophy', label: 'كأس التفوق' },
  { id: 'heart', label: 'الأخلاق والتعاون' },
];

export function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '؟';
  if (parts.length === 1) return parts[0].slice(0, 2);
  return `${parts[0][0]} ${parts[1][0]}`;
}
