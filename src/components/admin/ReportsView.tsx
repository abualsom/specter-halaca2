import React, { useCallback, useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { formatArabicDate, scoreToRatingLabel, todayLocalISO } from '../../lib/format';
import { useSyncRefresh } from '../../lib/syncQueue';
import type { AdminCircle } from '../../types';

interface ReportsViewProps {
  circles: AdminCircle[];
  mosqueName: string;
}

interface ReportResponse {
  period: string;
  from: string;
  to: string;
  student_reports: Array<{
    id: string;
    full_name: string;
    circle_name: string;
    present_days: number;
    absent_days: number;
    recited_days: number;
    not_recited_days: number;
    avg_eval_score: number | null;
    period_points: number;
    total_points: number;
    star_count: number;
    badges_count: number;
  }>;
  circle_reports: Array<{
    id: string;
    name: string;
    student_count: number;
    present_total: number;
    absent_total: number;
    recited_total: number;
    attendance_rate: number | null;
    absence_rate: number | null;
    avg_eval_score: number | null;
    period_points: number;
    total_points: number;
    top_student: { full_name: string; pts: number } | null;
  }>;
}

export function ReportsView({ circles, mosqueName }: ReportsViewProps) {
  const [circleId, setCircleId] = useState('all');
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'custom'>('monthly');
  const [from, setFrom] = useState(todayLocalISO().slice(0, 7) + '-01');
  const [to, setTo] = useState(todayLocalISO());
  const [tab, setTab] = useState<'students' | 'circles'>('students');
  const [data, setData] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ circleId, period });
      if (period === 'custom') {
        qs.set('from', from);
        qs.set('to', to);
      }
      const res = await apiRequest<ReportResponse>(`/api/admin/reports?${qs.toString()}`, {}, true);
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [circleId, period, from, to]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  useSyncRefresh(['all', 'students', 'circles', 'attendance', 'evaluations', 'points', 'stars'], loadReports);

  return (
    <div className="space-y-4">

      {/* Print-only title */}
      <div className="hidden print-only border-b border-gray-300 pb-4 mb-4">
        <h1 className="font-display text-2xl font-bold">{mosqueName} — تقرير الحلقات</h1>
        {data && (
          <p className="text-sm text-gray-600 mt-1">
            الفترة من {formatArabicDate(data.from)} إلى {formatArabicDate(data.to)}
          </p>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 no-print">
        <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--surface-muted)] border border-[var(--border-hairline)]">
          <button
            type="button"
            onClick={() => setTab('students')}
            className={`min-h-[32px] px-2.5 py-0.5 text-[11px] font-medium rounded-md cursor-pointer whitespace-nowrap ${
              tab === 'students' ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm' : 'text-[var(--ink-muted)]'
            }`}
          >
            الطلاب
          </button>
          <button
            type="button"
            onClick={() => setTab('circles')}
            className={`min-h-[32px] px-2.5 py-0.5 text-[11px] font-medium rounded-md cursor-pointer whitespace-nowrap ${
              tab === 'circles' ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm' : 'text-[var(--ink-muted)]'
            }`}
          >
            الحلقات
          </button>
        </div>

        <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--surface-muted)] border border-[var(--border-hairline)]">
          {(
            [
              { id: 'daily', label: 'يومي' },
              { id: 'weekly', label: 'أسبوعي' },
              { id: 'monthly', label: 'شهري' },
              { id: 'custom', label: 'مخصص' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setPeriod(opt.id)}
              className={`min-h-[32px] px-2.5 py-0.5 text-[11px] font-medium rounded-md cursor-pointer whitespace-nowrap ${
                period === opt.id ? 'bg-[var(--surface)] text-[var(--brand)] shadow-sm' : 'text-[var(--ink-muted)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {circles.filter((c) => !c.is_archived).length > 1 && (
          <select
            value={circleId}
            onChange={(e) => setCircleId(e.target.value)}
            className="min-h-[34px] px-2.5 py-1 text-xs rounded-lg bg-[var(--surface)] border border-[var(--border-hairline)]"
          >
            <option value="all">جميع الحلقات</option>
            {circles.filter((c) => !c.is_archived).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}

        {period === 'custom' && (
          <div className="flex items-center gap-1.5 text-[11px]">
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="w-[122px] min-h-[34px] px-2 py-1 text-[11px] rounded-lg bg-[var(--surface)] border border-[var(--border-hairline)] tabular-nums"
            />
            <span className="text-[var(--ink-muted)]">—</span>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="w-[122px] min-h-[34px] px-2 py-1 text-[11px] rounded-lg bg-[var(--surface)] border border-[var(--border-hairline)] tabular-nums"
            />
          </div>
        )}

        <button
          type="button"
          onClick={() => window.print()}
          className="min-h-[34px] inline-flex items-center gap-1.5 px-3 text-xs font-medium rounded-lg text-[var(--brand-ink)] bg-[var(--brand)] hover:bg-[var(--brand-hover)] cursor-pointer mr-auto whitespace-nowrap"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>طباعة</span>
        </button>
      </div>

      {/* Mobile Summary Cards (hidden on desktop/print) */}
      <div className="md:hidden print:hidden space-y-3">
        {loading || !data ? (
          <div className="luxury-card rounded-2xl p-8 text-center text-sm text-[var(--ink-muted)]">
            جارٍ إعداد التقرير...
          </div>
        ) : tab === 'students' ? (
          data.student_reports.length === 0 ? (
            <div className="luxury-card rounded-2xl p-8 text-center text-sm text-[var(--ink-muted)]">
              لا توجد بيانات ضمن الفترة المحددة.
            </div>
          ) : (
            data.student_reports.map((st) => (
              <div key={st.id} className="luxury-card rounded-2xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[var(--ink)] truncate">{st.full_name}</div>
                    <div className="text-xs text-[var(--ink-muted)]">{st.circle_name}</div>
                  </div>
                  <div className="text-left tabular-nums shrink-0">
                    <div className="font-display text-xl font-bold text-[var(--brand)] leading-none">
                      {st.period_points}
                    </div>
                    <div className="text-[10px] text-[var(--ink-muted)] mt-0.5">الإجمالي: {st.total_points}</div>
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-1.5 text-center text-xs tabular-nums">
                  <div className="rounded-xl bg-[var(--surface-subtle)] py-1.5">
                    <div className="text-[10px] text-[var(--ink-muted)]">حضور</div>
                    <div className="font-semibold text-[var(--brand)]">{st.present_days}</div>
                  </div>
                  <div className="rounded-xl bg-[var(--surface-subtle)] py-1.5">
                    <div className="text-[10px] text-[var(--ink-muted)]">غياب</div>
                    <div className="font-semibold text-[var(--danger)]">{st.absent_days}</div>
                  </div>
                  <div className="rounded-xl bg-[var(--surface-subtle)] py-1.5">
                    <div className="text-[10px] text-[var(--ink-muted)]">سمّع</div>
                    <div className="font-semibold text-[var(--ink)]">{st.recited_days}</div>
                  </div>
                  <div className="rounded-xl bg-[var(--surface-subtle)] py-1.5">
                    <div className="text-[10px] text-[var(--ink-muted)]">نجوم</div>
                    <div className="font-semibold text-[var(--gold)]">{st.star_count}</div>
                  </div>
                </div>
                <div className="text-xs text-[var(--ink-secondary)]">
                  متوسط التقييم: <strong className="text-[var(--ink)]">{scoreToRatingLabel(st.avg_eval_score)}</strong>
                </div>
              </div>
            ))
          )
        ) : data.circle_reports.length === 0 ? (
          <div className="luxury-card rounded-2xl p-8 text-center text-sm text-[var(--ink-muted)]">
            لا توجد حلقات لعرضها.
          </div>
        ) : (
          data.circle_reports.map((cr) => (
            <div key={cr.id} className="luxury-card rounded-2xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-[var(--ink)]">{cr.name}</div>
                  <div className="text-xs text-[var(--ink-muted)] tabular-nums">{cr.student_count} طالب</div>
                </div>
                <div className="font-display text-xl font-bold text-[var(--brand)] tabular-nums">
                  {cr.period_points}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-center text-xs tabular-nums">
                <div className="rounded-xl bg-[var(--surface-subtle)] py-1.5">
                  <div className="text-[10px] text-[var(--ink-muted)]">الحضور</div>
                  <div className="font-semibold text-[var(--brand)]">
                    {cr.attendance_rate !== null ? `${cr.attendance_rate}%` : '—'}
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--surface-subtle)] py-1.5">
                  <div className="text-[10px] text-[var(--ink-muted)]">الغياب</div>
                  <div className="font-semibold text-[var(--danger)]">
                    {cr.absence_rate !== null ? `${cr.absence_rate}%` : '—'}
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--surface-subtle)] py-1.5">
                  <div className="text-[10px] text-[var(--ink-muted)]">التسميع</div>
                  <div className="font-semibold text-[var(--ink)]">{cr.recited_total}</div>
                </div>
              </div>
              <div className="text-xs text-[var(--ink-secondary)] flex flex-wrap justify-between gap-1">
                <span>الأداء: {scoreToRatingLabel(cr.avg_eval_score)}</span>
                {cr.top_student && <span>الأعلى: {cr.top_student.full_name} ({cr.top_student.pts})</span>}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Desktop & Printable Tables */}
      <div className="hidden md:block print:block luxury-card rounded-2xl overflow-x-auto">
        {loading || !data ? (
          <div className="p-10 text-center text-sm text-[var(--ink-muted)]">جارٍ إعداد التقرير...</div>
        ) : tab === 'students' ? (
          <table className="w-full text-right border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] text-xs text-[var(--ink-muted)]">
                <th className="py-3 px-4">الطالب</th>
                <th className="py-3 px-3">الحلقة</th>
                <th className="py-3 px-3">حضور</th>
                <th className="py-3 px-3">غياب</th>
                <th className="py-3 px-3">سمّع</th>
                <th className="py-3 px-3">لم يسمّع</th>
                <th className="py-3 px-3">متوسط التقييم</th>
                <th className="py-3 px-3">نقاط الفترة</th>
                <th className="py-3 px-3">الإجمالي</th>
                <th className="py-3 px-3">النجومية</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {data.student_reports.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-sm text-[var(--ink-muted)]">
                    لا توجد بيانات ضمن الفترة المحددة.
                  </td>
                </tr>
              ) : (
                data.student_reports.map((st) => (
                  <tr key={st.id} className="print-break-inside-avoid">
                    <td className="py-3 px-4 text-sm font-semibold text-[var(--ink)]">{st.full_name}</td>
                    <td className="py-3 px-3 text-xs text-[var(--ink-secondary)]">{st.circle_name}</td>
                    <td className="py-3 px-3 text-sm tabular-nums text-[var(--brand)]">{st.present_days}</td>
                    <td className="py-3 px-3 text-sm tabular-nums text-[var(--danger)]">{st.absent_days}</td>
                    <td className="py-3 px-3 text-sm tabular-nums">{st.recited_days}</td>
                    <td className="py-3 px-3 text-sm tabular-nums text-[var(--ink-muted)]">{st.not_recited_days}</td>
                    <td className="py-3 px-3 text-xs font-medium">{scoreToRatingLabel(st.avg_eval_score)}</td>
                    <td className="py-3 px-3 text-sm font-bold tabular-nums text-[var(--brand)]">{st.period_points}</td>
                    <td className="py-3 px-3 text-sm tabular-nums text-[var(--ink-secondary)]">{st.total_points}</td>
                    <td className="py-3 px-3 text-sm tabular-nums text-[var(--gold)]">{st.star_count}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-right border-collapse min-w-[700px]">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] text-xs text-[var(--ink-muted)]">
                <th className="py-3 px-4">الحلقة</th>
                <th className="py-3 px-3">الطلاب</th>
                <th className="py-3 px-3">نسبة الحضور</th>
                <th className="py-3 px-3">نسبة الغياب</th>
                <th className="py-3 px-3">مرات التسميع</th>
                <th className="py-3 px-3">متوسط الأداء</th>
                <th className="py-3 px-3">نقاط الفترة</th>
                <th className="py-3 px-3">الأعلى نقاطاً</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {data.circle_reports.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-[var(--ink-muted)]">
                    لا توجد حلقات لعرضها.
                  </td>
                </tr>
              ) : (
                data.circle_reports.map((cr) => (
                  <tr key={cr.id} className="print-break-inside-avoid">
                    <td className="py-3 px-4 text-sm font-semibold text-[var(--ink)]">{cr.name}</td>
                    <td className="py-3 px-3 text-sm tabular-nums">{cr.student_count}</td>
                    <td className="py-3 px-3 text-sm tabular-nums text-[var(--brand)]">
                      {cr.attendance_rate !== null ? `${cr.attendance_rate}%` : '—'}
                    </td>
                    <td className="py-3 px-3 text-sm tabular-nums text-[var(--danger)]">
                      {cr.absence_rate !== null ? `${cr.absence_rate}%` : '—'}
                    </td>
                    <td className="py-3 px-3 text-sm tabular-nums">{cr.recited_total}</td>
                    <td className="py-3 px-3 text-xs font-medium">{scoreToRatingLabel(cr.avg_eval_score)}</td>
                    <td className="py-3 px-3 text-sm font-bold tabular-nums text-[var(--brand)]">
                      {cr.period_points}
                    </td>
                    <td className="py-3 px-3 text-xs text-[var(--ink-secondary)]">
                      {cr.top_student ? `${cr.top_student.full_name} (${cr.top_student.pts})` : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
