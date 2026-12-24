import React, { useState } from 'react';
import { ArrowRight, Check, Star, X } from 'lucide-react';
import { formatArabicDate, scoreToRatingLabel } from '../../lib/format';
import { useRtlSwipe } from '../../lib/useRtlSwipe';
import type { PublicStudentDetailResponse } from '../../types';
import { Avatar } from '../ui/Avatar';
import { RatingDisplay } from '../ui/RatingDisplay';

interface StudentProfileViewProps {
  data: PublicStudentDetailResponse;
  onBack: () => void;
}

export function StudentProfileView({ data, onBack }: StudentProfileViewProps) {
  const {
    settings,
    student,
    points,
    attendance_summary,
    evaluation_summary,
    star_count,
    evaluations,
    attendance,
    points_history,
  } = data;

  const availableTabs: Array<'evaluations' | 'attendance' | 'points'> = [];
  if (settings.show_evaluations_to_parents) availableTabs.push('evaluations');
  if (settings.show_attendance_to_parents) availableTabs.push('attendance');
  if (settings.show_points_to_parents) availableTabs.push('points');

  const [activeTab, setActiveTab] = useState<'evaluations' | 'attendance' | 'points'>(
    availableTabs[0] || 'points'
  );

  const historySwipeRef = useRtlSwipe<HTMLElement>({
    enabled: availableTabs.length > 1,
    onNext: () => {
      const idx = availableTabs.indexOf(activeTab);
      if (idx >= 0 && idx < availableTabs.length - 1) {
        setActiveTab(availableTabs[idx + 1]);
      }
    },
    onPrev: () => {
      const idx = availableTabs.indexOf(activeTab);
      if (idx > 0) {
        setActiveTab(availableTabs[idx - 1]);
      }
    },
  });

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-7 space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 min-h-[40px] text-sm font-medium text-[var(--ink-secondary)] hover:text-[var(--brand)] transition-colors cursor-pointer"
      >
        <ArrowRight className="w-4 h-4" />
        <span>رجوع</span>
      </button>

      {/* Student Profile Header */}
      <div className="luxury-card bg-hero-ivory rounded-2xl p-5 sm:p-7 flex flex-col sm:flex-row items-center gap-5 text-center sm:text-right">
        <div className="relative shrink-0">
          <Avatar src={student.photo_url} name={student.full_name} size="xl" />
          {star_count > 0 && (
            <span
              className="absolute bottom-1 left-1 w-8 h-8 rounded-full flex items-center justify-center border-2 border-white"
              style={{ backgroundColor: 'var(--gold)' }}
            >
              <Star className="w-4 h-4 fill-white text-white" />
            </span>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-xs sm:text-sm text-[var(--gold)] font-medium">{student.circle_name}</div>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold text-[var(--ink)]">
            {student.full_name}
          </h1>
          <div className="mt-2.5 flex flex-wrap items-center justify-center sm:justify-start gap-x-3 gap-y-1 text-xs sm:text-sm text-[var(--ink-muted)]">
            {student.join_date && <span>انضم في {formatArabicDate(student.join_date)}</span>}
            {star_count > 0 && (
              <>
                {student.join_date && <span aria-hidden="true">·</span>}
                <span className="text-[var(--gold)] font-medium">
                  نجم الأسبوع ({star_count} {star_count === 1 ? 'مرة' : 'مرات'})
                </span>
              </>
            )}
          </div>

          {evaluation_summary?.today_rating && (
            <div className="mt-4 flex items-center justify-center sm:justify-start gap-2 text-sm text-[var(--ink-secondary)]">
              <span>آخر تقييم:</span>
              <RatingDisplay rating={evaluation_summary.today_rating} />
            </div>
          )}
        </div>
      </div>

      {/* Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {points && (
          <div className="luxury-card rounded-2xl p-5">
            <div className="text-xs text-[var(--ink-muted)]">مجموع النقاط</div>
            <div className="mt-1.5 font-display text-3xl font-bold text-[var(--brand)] tabular-nums">
              {points.total_points.toLocaleString('en-US')}
            </div>
            <div className="mt-1 text-[11px] text-[var(--ink-muted)] tabular-nums">
              الأسبوع: {points.week_points} · الشهر: {points.month_points}
            </div>
          </div>
        )}
        {attendance_summary && (
          <div className="luxury-card rounded-2xl p-5">
            <div className="text-xs text-[var(--ink-muted)]">الحضور / الغياب</div>
            <div className="mt-1.5 font-display text-3xl font-bold text-[var(--ink)] tabular-nums">
              <span className="text-[var(--brand)]">{attendance_summary.present_count}</span>
              <span className="mx-1.5 text-[var(--border-strong)]">/</span>
              <span className="text-[var(--danger)]">{attendance_summary.absent_count}</span>
            </div>
            {attendance_summary.recited_count !== null && (
              <div className="mt-1 text-[11px] text-[var(--ink-muted)] tabular-nums">
                سمّع: {attendance_summary.recited_count} · لم يسمّع: {attendance_summary.not_recited_count}
              </div>
            )}
          </div>
        )}
        {evaluation_summary && (
          <div className="luxury-card rounded-2xl p-5">
            <div className="text-xs text-[var(--ink-muted)]">متوسط التقييم الشهري</div>
            <div className="mt-1.5 font-display text-3xl font-bold text-[var(--ink)]">
              {scoreToRatingLabel(evaluation_summary.month_avg_score)}
            </div>
            <div className="mt-1 text-[11px] text-[var(--ink-muted)]">
              الأسبوعي: {scoreToRatingLabel(evaluation_summary.week_avg_score)}
            </div>
          </div>
        )}
      </div>

      {/* Detailed Tabbed History */}
      <section ref={historySwipeRef} className="space-y-4">
        <div className="grid grid-flow-col auto-cols-fr sm:inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-hairline)] max-w-full">
          {settings.show_evaluations_to_parents && (
            <button
              type="button"
              onClick={() => setActiveTab('evaluations')}
              className={`min-h-[42px] px-3 sm:px-4 py-1.5 text-xs sm:text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'evaluations'
                  ? 'bg-[var(--surface)] text-[var(--brand)] shadow-sm'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              التقييمات
            </button>
          )}
          {settings.show_attendance_to_parents && (
            <button
              type="button"
              onClick={() => setActiveTab('attendance')}
              className={`min-h-[42px] px-3 sm:px-4 py-1.5 text-xs sm:text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'attendance'
                  ? 'bg-[var(--surface)] text-[var(--brand)] shadow-sm'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              الحضور
            </button>
          )}
          {settings.show_points_to_parents && (
            <button
              type="button"
              onClick={() => setActiveTab('points')}
              className={`min-h-[42px] px-3 sm:px-4 py-1.5 text-xs sm:text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'points'
                  ? 'bg-[var(--surface)] text-[var(--brand)] shadow-sm'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              النقاط
            </button>
          )}
        </div>

        <div className="luxury-card rounded-2xl overflow-x-auto">
          {activeTab === 'evaluations' && (
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] text-xs text-[var(--ink-muted)]">
                  <th className="py-3.5 px-5">التاريخ</th>
                  <th className="py-3.5 px-5">التقييم</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {evaluations.length === 0 ? (
                  <tr>
                    <td colSpan={2} className="py-8 text-center text-sm text-[var(--ink-muted)]">
                      لا توجد تقييمات مسجلة بعد.
                    </td>
                  </tr>
                ) : (
                  evaluations.map((ev) => (
                    <tr key={ev.id}>
                      <td className="py-3.5 px-5 text-sm text-[var(--ink-secondary)] tabular-nums">
                        {formatArabicDate(ev.record_date)}
                      </td>
                      <td className="py-3.5 px-5">
                        <RatingDisplay rating={ev.rating} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeTab === 'attendance' && (
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] text-xs text-[var(--ink-muted)]">
                  <th className="py-3.5 px-5">التاريخ</th>
                  <th className="py-3.5 px-5">الحضور</th>
                  {settings.show_recitation_to_parents && <th className="py-3.5 px-5">التسميع</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {attendance.length === 0 ? (
                  <tr>
                    <td
                      colSpan={settings.show_recitation_to_parents ? 3 : 2}
                      className="py-8 text-center text-sm text-[var(--ink-muted)]"
                    >
                      لا توجد سجلات حضور بعد.
                    </td>
                  </tr>
                ) : (
                  attendance.map((ar) => (
                    <tr key={ar.id}>
                      <td className="py-3.5 px-5 text-sm text-[var(--ink-secondary)] tabular-nums">
                        {formatArabicDate(ar.record_date)}
                      </td>
                      <td className="py-3.5 px-5 text-sm">
                        {ar.attendance_status === 'present' ? (
                          <span className="inline-flex items-center gap-1 text-[var(--brand)] font-medium">
                            <Check className="w-4 h-4" /> حاضر
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[var(--danger)] font-medium">
                            <X className="w-4 h-4" /> غائب
                          </span>
                        )}
                      </td>
                      {settings.show_recitation_to_parents && (
                        <td className="py-3.5 px-5 text-sm">
                          {ar.recitation_status === 'recited' ? (
                            <span className="text-[var(--eval-very-good)] font-medium">سمّع</span>
                          ) : (
                            <span className="text-[var(--ink-muted)]">لم يسمّع</span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeTab === 'points' && (
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] text-xs text-[var(--ink-muted)]">
                  <th className="py-3.5 px-5">التاريخ</th>
                  <th className="py-3.5 px-5">النقاط</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {points_history.length === 0 ? (
                  <tr>
                    <td colSpan={2} className="py-8 text-center text-sm text-[var(--ink-muted)]">
                      لا توجد عمليات نقاط مسجلة بعد.
                    </td>
                  </tr>
                ) : (
                  points_history.map((pt) => (
                    <tr key={pt.id}>
                      <td className="py-3.5 px-5 text-sm text-[var(--ink-secondary)] tabular-nums whitespace-nowrap">
                        {formatArabicDate(pt.transaction_date)}
                      </td>
                      <td
                        className="py-3.5 px-5 text-sm font-bold tabular-nums whitespace-nowrap"
                        style={{ color: pt.amount >= 0 ? 'var(--brand)' : 'var(--danger)' }}
                      >
                        {pt.amount >= 0 ? `+${pt.amount}` : pt.amount}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
