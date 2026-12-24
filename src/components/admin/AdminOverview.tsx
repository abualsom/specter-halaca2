import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarCheck,
  Check,
  ChevronDown,
  Coins,
  Copy,
  Database,
  ExternalLink,
  Plus,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { formatArabicDate, scoreToRatingLabel } from '../../lib/format';
import { useSyncRefresh } from '../../lib/syncQueue';
import { ConfirmModal } from '../ui/ConfirmModal';

interface AdminOverviewData {
  today: string;
  is_default_password: boolean;
  demo_counts: { circles: number; students: number };
  summary: {
    active_circles: number;
    archived_circles: number;
    active_students: number;
    paused_students: number;
    archived_students: number;
    today_present: number;
    today_absent: number;
    today_recited: number;
    week_points: number;
    month_points: number;
    total_points: number;
    month_avg_eval: number | null;
  };
  circles_status: Array<{
    id: string;
    name: string;
    schedule: string;
    share_token: string;
    share_enabled: number;
    is_demo: number;
    student_count: number;
    today_att_logged: number;
    today_eval_logged: number;
    current_star_name: string | null;
  }>;
  recent_logs: Array<{
    id: string;
    action: string;
    details: string;
    created_at: string;
  }>;
}

interface AdminOverviewProps {
  onNavigate: (tab: string, circleId?: string) => void;
  onOpenCirclePublic: (shareToken: string) => void;
  onCirclesChanged: () => void;
}

export function AdminOverview({
  onNavigate,
  onOpenCirclePublic,
  onCirclesChanged,
}: AdminOverviewProps) {
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClearDemo, setConfirmClearDemo] = useState(false);
  const [busyDemo, setBusyDemo] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);

  const load = useCallback((silent = false) => {
    if (!silent) setLoading(true);
    apiRequest<AdminOverviewData>('/api/admin/overview', {}, true)
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load(false);
  }, [load]);

  useSyncRefresh(
    ['all', 'circles', 'students', 'attendance', 'evaluations', 'points', 'stars'],
    () => load(true)
  );

  const copyLink = async (id: string, token: string) => {
    const url = `${window.location.origin}/h/${token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2200);
    } catch {
      // Fallback
    }
  };

  const handleClearDemo = async () => {
    setBusyDemo(true);
    try {
      await apiRequest('/api/admin/demo', { method: 'DELETE' }, true);
      setConfirmClearDemo(false);
      onCirclesChanged();
      load();
    } finally {
      setBusyDemo(false);
    }
  };

  const handleSeedDemo = async () => {
    setBusyDemo(true);
    try {
      await apiRequest('/api/admin/demo/seed', { method: 'POST' }, true);
      onCirclesChanged();
      load();
    } finally {
      setBusyDemo(false);
    }
  };

  if (loading || !data) {
    return <div className="p-8 text-sm text-[var(--ink-muted)]">جارٍ تحميل الملخص...</div>;
  }

  const { summary, circles_status, recent_logs, demo_counts } = data;

  return (
    <div className="space-y-5">
      {/* Compact Quick Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs sm:text-sm font-medium text-[var(--gold)]">
          {formatArabicDate(data.today)}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="min-h-[44px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 text-sm font-medium rounded-xl text-[var(--brand-ink)] bg-[var(--brand)] hover:bg-[var(--brand-hover)] transition-colors cursor-pointer"
          >
            <CalendarCheck className="w-4 h-4" />
            <span>الحضور</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('points')}
            className="min-h-[44px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 text-sm font-medium rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer"
          >
            <Coins className="w-4 h-4 text-[var(--gold)]" />
            <span>النقاط</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('circles')}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 text-sm font-medium rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>حلقة</span>
          </button>
        </div>
      </div>

      {/* Actionable Notices Only */}
      {data.is_default_password && (
        <div className="rounded-xl bg-[var(--warning-bg)] border border-[var(--warning-border)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs sm:text-sm text-[var(--warning-ink)]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>كلمة المرور الافتراضية مفعّلة.</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="min-h-[36px] px-3 text-xs font-semibold rounded-lg bg-[var(--gold)] text-[var(--surface-deep)] hover:opacity-90 cursor-pointer"
          >
            تغييرها
          </button>
        </div>
      )}

      {demo_counts.circles > 0 ? (
        <div className="rounded-xl bg-[var(--brand-soft)] border border-[var(--brand-border)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs sm:text-sm text-[var(--brand)]">
            <Database className="w-4 h-4 shrink-0" />
            <span>
              تجريبية ({demo_counts.circles} حلقات · {demo_counts.students} طلاب)
            </span>
          </div>
          <button
            type="button"
            onClick={() => setConfirmClearDemo(true)}
            disabled={busyDemo}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-[var(--surface)] border border-[var(--danger-border)] text-[var(--danger)] hover:bg-[var(--danger-bg)] cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>حذف</span>
          </button>
        </div>
      ) : summary.active_circles === 0 ? (
        <div className="luxury-card rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-[var(--ink-secondary)]">لا توجد حلقات بعد.</span>
          <button
            type="button"
            onClick={handleSeedDemo}
            disabled={busyDemo}
            className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-strong)] bg-[var(--surface-subtle)] hover:bg-[var(--surface-muted)] cursor-pointer"
          >
            {busyDemo ? '...' : 'بيانات تجريبية'}
          </button>
        </div>
      ) : null}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="luxury-card rounded-2xl p-4 sm:p-5">
          <div className="text-xs text-[var(--ink-muted)]">الحلقات</div>
          <div className="mt-1 font-display text-3xl font-bold text-[var(--ink)] tabular-nums">
            {summary.active_circles}
          </div>
        </div>
        <div className="luxury-card rounded-2xl p-4 sm:p-5">
          <div className="text-xs text-[var(--ink-muted)]">الطلاب</div>
          <div className="mt-1 font-display text-3xl font-bold text-[var(--ink)] tabular-nums">
            {summary.active_students}
          </div>
        </div>
        <div className="luxury-card rounded-2xl p-4 sm:p-5">
          <div className="text-xs text-[var(--ink-muted)]">حضور / تسميع اليوم</div>
          <div className="mt-1 font-display text-3xl font-bold text-[var(--brand)] tabular-nums">
            {summary.today_present}
            <span className="text-lg font-normal text-[var(--ink-muted)] mx-1">/</span>
            <span className="text-[var(--gold)]">{summary.today_recited}</span>
          </div>
        </div>
        <div
          className="rounded-2xl p-4 sm:p-5 text-white border border-[var(--gold-border)]"
          style={{ backgroundColor: 'var(--surface-deep)', boxShadow: 'var(--shadow-plaque)' }}
        >
          <div className="text-xs text-white/75">نقاط الأسبوع</div>
          <div className="mt-1 font-display text-3xl font-bold text-[#f7e9c3] tabular-nums">
            {summary.week_points.toLocaleString('en-US')}
          </div>
          <div className="mt-0.5 text-[11px] text-white/75">
            {scoreToRatingLabel(summary.month_avg_eval)}
          </div>
        </div>
      </div>

      {/* Circles Quick Cards */}
      <div className="space-y-3">
        {circles_status.length === 0 ? (
          <div className="luxury-card rounded-2xl p-8 text-center">
            <p className="text-sm text-[var(--ink-muted)] mb-3">لا توجد حلقات.</p>
            <button
              type="button"
              onClick={() => onNavigate('circles')}
              className="px-4 py-2 text-sm font-medium rounded-xl text-[var(--brand-ink)] bg-[var(--brand)] cursor-pointer"
            >
              إنشاء حلقة
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            {circles_status.map((c) => (
              <div key={c.id} className="luxury-card rounded-2xl p-4 sm:p-5 space-y-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-xl sm:text-2xl font-bold text-[var(--ink)]">{c.name}</h3>
                      {c.is_demo === 1 && (
                        <span className="text-[11px] font-medium text-[var(--gold)]">(تجريبية)</span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-[var(--ink-muted)] flex flex-wrap items-center gap-2 tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5" /> {c.student_count}
                      </span>
                      <span>·</span>
                      <span>حضور {c.today_att_logged}</span>
                      <span>·</span>
                      <span>تقييم {c.today_eval_logged}</span>
                      {c.current_star_name && (
                        <>
                          <span>·</span>
                          <span className="text-[var(--gold)] inline-flex items-center gap-1">
                            <Star className="w-3 h-3 fill-[var(--gold)]" /> {c.current_star_name}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => copyLink(c.id, c.share_token)}
                      className="min-h-[38px] inline-flex items-center justify-center gap-1 px-3 text-xs font-medium rounded-lg border border-[var(--brand-border)] bg-[var(--brand-soft)] text-[var(--brand)] hover:opacity-90 cursor-pointer"
                    >
                      {copiedId === c.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedId === c.id ? 'تم' : 'نسخ الرابط'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenCirclePublic(c.share_token)}
                      aria-label="معاينة"
                      title="معاينة"
                      className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="pt-3 border-t border-[var(--border-hairline)] grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('attendance', c.id)}
                    className="min-h-[40px] px-3 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] hover:bg-[var(--surface-muted)] cursor-pointer"
                  >
                    الحضور
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('evaluations', c.id)}
                    className="min-h-[40px] px-3 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] hover:bg-[var(--surface-muted)] cursor-pointer"
                  >
                    التقييم
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('students', c.id)}
                    className="min-h-[40px] px-3 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] hover:bg-[var(--surface-muted)] cursor-pointer"
                  >
                    الطلاب
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Collapsible Recent Activity Dropdown (Closed by Default) */}
      <div className="luxury-card rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setLogsOpen((o) => !o)}
          aria-expanded={logsOpen}
          className="w-full min-h-[48px] px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-right hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
        >
          <span className="text-sm font-semibold text-[var(--ink)] flex items-center gap-2">
            <span>آخر العمليات</span>
            <span className="text-xs font-normal text-[var(--ink-muted)] tabular-nums">
              ({recent_logs.length})
            </span>
          </span>
          <ChevronDown
            className={`w-4 h-4 text-[var(--ink-muted)] transition-transform duration-200 ${
              logsOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {logsOpen && (
          <div className="border-t border-[var(--border-hairline)]">
            {recent_logs.length === 0 ? (
              <div className="p-6 text-center text-xs text-[var(--ink-muted)]">
                لا توجد عمليات بعد.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {recent_logs.map((log) => (
                  <div key={log.id} className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm">
                    <span className="text-[var(--ink)] min-w-0">{log.details}</span>
                    <span className="text-[11px] text-[var(--ink-muted)] whitespace-nowrap tabular-nums shrink-0">
                      {new Date(log.created_at).toLocaleString('ar', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                ))}
              </div>
            )}
            <div className="px-4 py-2.5 border-t border-[var(--border-hairline)] bg-[var(--surface-subtle)] flex justify-end">
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="text-xs text-[var(--brand)] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>السجل الكامل</span>
                <ArrowLeft className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}
      </div>

      <ConfirmModal
        open={confirmClearDemo}
        danger
        loading={busyDemo}
        title="حذف البيانات التجريبية"
        description="سيتم حذف الحلقات والطلاب التجريبيين فقط."
        confirmLabel="حذف"
        onConfirm={handleClearDemo}
        onCancel={() => setConfirmClearDemo(false)}
      />
    </div>
  );
}
