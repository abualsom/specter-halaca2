import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, Check, CheckCheck, CloudOff, Save, X } from 'lucide-react';
import { ApiError, apiRequest, isNetworkError } from '../../lib/api';
import { formatArabicDate, todayLocalISO } from '../../lib/format';
import { enqueuePendingMutation, useSyncRefresh } from '../../lib/syncQueue';
import type { AdminCircle, AttendanceStatus, RecitationStatus } from '../../types';
import { Avatar } from '../ui/Avatar';
import { ConfirmModal } from '../ui/ConfirmModal';

interface AttendanceManagerProps {
  circles: AdminCircle[];
  initialCircleId?: string;
}

interface AttendanceRow {
  student_id: string;
  full_name: string;
  photo_url: string;
  record_id: string | null;
  attendance_status: AttendanceStatus | null;
  recitation_status: RecitationStatus | null;
  total_present: number;
  total_absent: number;
}

interface MonthlyData {
  month: string;
  dates: string[];
  students: Array<{
    id: string;
    full_name: string;
    present_count: number;
    absent_count: number;
    recited_count: number;
    not_recited_count: number;
  }>;
  records: Array<{
    student_id: string;
    record_date: string;
    attendance_status: AttendanceStatus;
    recitation_status: RecitationStatus;
  }>;
}

type SaveState = 'idle' | 'saving' | 'saved' | 'pending_offline' | 'error';

export function AttendanceManager({ circles, initialCircleId }: AttendanceManagerProps) {
  const activeCircles = circles.filter((c) => !c.is_archived);
  const [circleId, setCircleId] = useState(initialCircleId || activeCircles[0]?.id || '');
  const [mode, setMode] = useState<'daily' | 'monthly'>('daily');
  const [date, setDate] = useState(todayLocalISO());
  const [month, setMonth] = useState(todayLocalISO().slice(0, 7));

  const [rows, setRows] = useState<AttendanceRow[]>([]);
  const [draft, setDraft] = useState<Record<string, { att: AttendanceStatus; rec: RecitationStatus }>>({});
  const [alreadyRecorded, setAlreadyRecorded] = useState(false);
  const [monthly, setMonthly] = useState<MonthlyData | null>(null);

  const [loading, setLoading] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [duplicateConfirmOpen, setDuplicateConfirmOpen] = useState(false);

  useEffect(() => {
    if (initialCircleId) setCircleId(initialCircleId);
    else if (!circleId && activeCircles[0]?.id) setCircleId(activeCircles[0].id);
  }, [initialCircleId, activeCircles, circleId]);

  const loadDaily = useCallback(async (silent = false) => {
    if (!circleId) return;
    if (!silent) {
      setLoading(true);
      setError('');
      setMessage('');
    }
    try {
      const res = await apiRequest<{
        already_recorded: boolean;
        rows: AttendanceRow[];
      }>(`/api/admin/attendance?circleId=${encodeURIComponent(circleId)}&date=${date}`, {}, true);
      setRows(res.rows);
      setAlreadyRecorded(res.already_recorded);
      const nextDraft: Record<string, { att: AttendanceStatus; rec: RecitationStatus }> = {};
      for (const r of res.rows) {
        nextDraft[r.student_id] = {
          att: r.attendance_status || 'present',
          rec: r.recitation_status || 'not_recited',
        };
      }
      setDraft(nextDraft);
    } catch (err) {
      if (!silent) {
        setError(err instanceof ApiError ? err.message : 'تعذر تحميل سجل الحضور.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [circleId, date]);

  const loadMonthly = useCallback(async (silent = false) => {
    if (!circleId) return;
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const res = await apiRequest<MonthlyData>(
        `/api/admin/attendance/monthly?circleId=${encodeURIComponent(circleId)}&month=${month}`,
        {},
        true
      );
      setMonthly(res);
    } catch (err) {
      if (!silent) {
        setError(err instanceof ApiError ? err.message : 'تعذر تحميل التقرير الشهري.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [circleId, month]);

  useEffect(() => {
    if (mode === 'daily') loadDaily(false);
    else loadMonthly(false);
  }, [mode, loadDaily, loadMonthly]);

  useSyncRefresh(['attendance', 'students', 'circles'], () => {
    if (mode === 'daily') loadDaily(true);
    else loadMonthly(true);
  });

  const setStudentDraft = (studentId: string, patch: Partial<{ att: AttendanceStatus; rec: RecitationStatus }>) => {
    setSaveState('idle');
    setDraft((prev) => ({
      ...prev,
      [studentId]: { ...prev[studentId], ...patch },
    }));
  };

  const markAllPresent = () => {
    setSaveState('idle');
    const next = { ...draft };
    for (const r of rows) {
      next[r.student_id] = { ...next[r.student_id], att: 'present' };
    }
    setDraft(next);
  };

  const submitAttendance = async (overwrite: boolean) => {
    if (!circleId || rows.length === 0) return;
    setSaveState('saving');
    setError('');
    setMessage('');
    const entries = rows.map((r) => ({
      student_id: r.student_id,
      attendance_status: draft[r.student_id]?.att || 'present',
      recitation_status: draft[r.student_id]?.rec || 'not_recited',
    }));
    const payload = JSON.stringify({ circle_id: circleId, record_date: date, overwrite, entries });

    try {
      await apiRequest(
        '/api/admin/attendance',
        {
          method: 'POST',
          body: payload,
        },
        true
      );
      setDuplicateConfirmOpen(false);
      setAlreadyRecorded(true);
      setSaveState('saved');
      setTimeout(() => setSaveState((s) => (s === 'saved' ? 'idle' : s)), 2000);
      await loadDaily(true);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'DUPLICATE_ATTENDANCE_DATE') {
        setSaveState('idle');
        setDuplicateConfirmOpen(true);
      } else if ((err instanceof ApiError && err.code === 'NETWORK_OFFLINE') || isNetworkError(err)) {
        enqueuePendingMutation({
          id: `att:${circleId}:${date}`,
          path: '/api/admin/attendance',
          method: 'POST',
          body: payload,
          label: `حضور ${date}`,
        });
        setSaveState('pending_offline');
        setMessage('لا يوجد اتصال حالياً. حُفظ التعديل مؤقتاً في قائمة الانتظار وسيُرفع تلقائياً عند عودة الإنترنت.');
      } else {
        setSaveState('error');
        setError(err instanceof ApiError ? err.message : 'تعذر حفظ السجل.');
      }
    }
  };

  const saving = saveState === 'saving';
  const presentCount = rows.filter((r) => (draft[r.student_id]?.att || 'present') === 'present').length;
  const absentCount = rows.length - presentCount;

  return (
    <div className="space-y-4 pb-20 md:pb-0">
      {/* Compact Selector & Mode Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {activeCircles.length > 1 && (
          <select
            value={circleId}
            onChange={(e) => setCircleId(e.target.value)}
            className="min-h-[36px] px-2.5 py-1 text-xs rounded-lg bg-[var(--surface)] border border-[var(--border-hairline)]"
          >
            {activeCircles.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}

        <div className="flex items-center gap-1.5 flex-nowrap w-full sm:w-auto flex-1 sm:flex-initial">
          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--surface-muted)] border border-[var(--border-hairline)] shrink-0">
            <button
              type="button"
              onClick={() => setMode('daily')}
              className={`min-h-[32px] px-2.5 py-0.5 text-[11px] font-medium rounded-md cursor-pointer whitespace-nowrap ${
                mode === 'daily' ? 'bg-[var(--surface)] text-[var(--brand)] shadow-sm' : 'text-[var(--ink-muted)]'
              }`}
            >
              يومي
            </button>
            <button
              type="button"
              onClick={() => setMode('monthly')}
              className={`min-h-[32px] px-2.5 py-0.5 text-[11px] font-medium rounded-md cursor-pointer whitespace-nowrap ${
                mode === 'monthly' ? 'bg-[var(--surface)] text-[var(--brand)] shadow-sm' : 'text-[var(--ink-muted)]'
              }`}
            >
              شهري
            </button>
          </div>

          {mode === 'daily' ? (
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="flex-1 min-w-0 sm:flex-initial sm:w-[130px] min-h-[36px] px-2 py-1 text-[11px] sm:text-xs rounded-lg bg-[var(--surface)] border border-[var(--border-hairline)] tabular-nums"
            />
          ) : (
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="flex-1 min-w-0 sm:flex-initial sm:w-[130px] min-h-[36px] px-2 py-1 text-[11px] sm:text-xs rounded-lg bg-[var(--surface)] border border-[var(--border-hairline)] tabular-nums"
            />
          )}

          {mode === 'daily' && rows.length > 0 && (
            <button
              type="button"
              onClick={markAllPresent}
              className="shrink-0 min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 text-[11px] sm:text-xs font-medium rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] cursor-pointer whitespace-nowrap"
            >
              <CheckCheck className="w-3.5 h-3.5 text-[var(--brand)]" />
              <span>الكل حاضر</span>
            </button>
          )}
        </div>

        {mode === 'daily' && rows.length > 0 && (
          <button
            type="button"
            onClick={() => submitAttendance(alreadyRecorded)}
            disabled={saving}
            className="hidden md:inline-flex min-h-[36px] items-center gap-1.5 px-4 py-1 text-xs font-medium rounded-lg text-[var(--brand-ink)] bg-[var(--brand)] hover:bg-[var(--brand-hover)] disabled:opacity-60 cursor-pointer mr-auto"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? '...' : saveState === 'saved' ? 'تم الحفظ' : alreadyRecorded ? 'تحديث' : 'حفظ'}</span>
          </button>
        )}
      </div>

      {saveState === 'pending_offline' && message && (
        <div className="rounded-xl px-4 py-2.5 text-sm flex items-center gap-2 border bg-[var(--warning-bg)] border-[var(--warning-border)] text-[var(--warning-ink)]">
          <CloudOff className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="rounded-xl bg-[var(--danger-bg)] border border-[var(--danger-border)] px-4 py-2.5 text-sm text-[var(--danger)]">
          {error}
        </div>
      )}

      {mode === 'daily' ? (
        <>
          {/* Mobile Stacked Student Cards (zero horizontal scroll) */}
          <div className="md:hidden space-y-3">
            {loading ? (
              <div className="luxury-card rounded-2xl p-8 text-center text-sm text-[var(--ink-muted)]">
                جارٍ التحميل...
              </div>
            ) : rows.length === 0 ? (
              <div className="luxury-card rounded-2xl p-8 text-center text-sm text-[var(--ink-muted)]">
                لا يوجد طلاب نشطون في هذه الحلقة.
              </div>
            ) : (
              rows.map((r) => {
                const st = draft[r.student_id] || { att: 'present', rec: 'not_recited' };
                return (
                  <div key={r.student_id} className="luxury-card rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar src={r.photo_url} name={r.full_name} size="sm" />
                        <div className="text-sm font-semibold text-[var(--ink)] truncate">{r.full_name}</div>
                      </div>
                      <div className="text-xs tabular-nums shrink-0">
                        <span className="text-[var(--brand)] font-semibold">{r.total_present}</span>
                        <span className="mx-1 text-[var(--ink-muted)]">/</span>
                        <span className="text-[var(--danger)] font-semibold">{r.total_absent}</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setStudentDraft(r.student_id, { att: 'present' })}
                        className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 text-sm font-medium rounded-xl border transition-colors cursor-pointer ${
                          st.att === 'present'
                            ? 'bg-[var(--brand)] text-[var(--brand-ink)] border-[var(--brand)]'
                            : 'bg-[var(--surface-subtle)] text-[var(--ink-secondary)] border-[var(--border-hairline)]'
                        }`}
                      >
                        <Check className="w-4 h-4" />
                        <span>حاضر</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setStudentDraft(r.student_id, { att: 'absent' })}
                        className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 text-sm font-medium rounded-xl border transition-colors cursor-pointer ${
                          st.att === 'absent'
                            ? 'bg-[var(--danger-solid)] text-white border-[var(--danger-solid)]'
                            : 'bg-[var(--surface-subtle)] text-[var(--ink-secondary)] border-[var(--border-hairline)]'
                        }`}
                      >
                        <X className="w-4 h-4" />
                        <span>غائب</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setStudentDraft(r.student_id, { rec: 'recited' })}
                        className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 text-xs font-medium rounded-xl border transition-colors cursor-pointer ${
                          st.rec === 'recited'
                            ? 'bg-[var(--eval-very-good)] text-white border-[var(--eval-very-good)]'
                            : 'bg-[var(--surface-subtle)] text-[var(--ink-secondary)] border-[var(--border-hairline)]'
                        }`}
                      >
                        <BookOpen className="w-4 h-4" />
                        <span>سمّع</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setStudentDraft(r.student_id, { rec: 'not_recited' })}
                        className={`min-h-[44px] inline-flex items-center justify-center px-3 text-xs font-medium rounded-xl border transition-colors cursor-pointer ${
                          st.rec === 'not_recited'
                            ? 'bg-[var(--surface-muted)] text-[var(--ink)] border-[var(--border-strong)] font-semibold'
                            : 'bg-[var(--surface-subtle)] text-[var(--ink-muted)] border-[var(--border-hairline)]'
                        }`}
                      >
                        لم يسمّع
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block luxury-card rounded-2xl overflow-x-auto">
            <table className="w-full text-right border-collapse min-w-[680px]">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] text-xs text-[var(--ink-muted)]">
                  <th className="py-3.5 px-4">الطالب</th>
                  <th className="py-3.5 px-4">حالة الحضور</th>
                  <th className="py-3.5 px-4">حالة التسميع</th>
                  <th className="py-3.5 px-4">إجمالي الحضور / الغياب</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {loading ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-sm text-[var(--ink-muted)]">
                      جارٍ التحميل...
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-sm text-[var(--ink-muted)]">
                      لا يوجد طلاب نشطون في هذه الحلقة.
                    </td>
                  </tr>
                ) : (
                  rows.map((r) => {
                    const st = draft[r.student_id] || { att: 'present', rec: 'not_recited' };
                    return (
                      <tr key={r.student_id}>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <Avatar src={r.photo_url} name={r.full_name} size="sm" />
                            <span className="text-sm font-semibold text-[var(--ink)]">{r.full_name}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setStudentDraft(r.student_id, { att: 'present' })}
                              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                                st.att === 'present'
                                  ? 'bg-[var(--brand)] text-[var(--brand-ink)] border-[var(--brand)]'
                                  : 'bg-[var(--surface-subtle)] text-[var(--ink-secondary)] border-[var(--border-hairline)] hover:bg-[var(--surface-muted)]'
                              }`}
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>حاضر</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setStudentDraft(r.student_id, { att: 'absent' })}
                              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                                st.att === 'absent'
                                  ? 'bg-[var(--danger-solid)] text-white border-[var(--danger-solid)]'
                                  : 'bg-[var(--surface-subtle)] text-[var(--ink-secondary)] border-[var(--border-hairline)] hover:bg-[var(--surface-muted)]'
                              }`}
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>غائب</span>
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setStudentDraft(r.student_id, { rec: 'recited' })}
                              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                                st.rec === 'recited'
                                  ? 'bg-[var(--eval-very-good)] text-white border-[var(--eval-very-good)]'
                                  : 'bg-[var(--surface-subtle)] text-[var(--ink-secondary)] border-[var(--border-hairline)] hover:bg-[var(--surface-muted)]'
                              }`}
                            >
                              <BookOpen className="w-3.5 h-3.5" />
                              <span>سمّع</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setStudentDraft(r.student_id, { rec: 'not_recited' })}
                              className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                                st.rec === 'not_recited'
                                  ? 'bg-[var(--surface-muted)] text-[var(--ink)] border-[var(--border-strong)] font-semibold'
                                  : 'bg-[var(--surface-subtle)] text-[var(--ink-muted)] border-[var(--border-hairline)] hover:bg-[var(--surface-muted)]'
                              }`}
                            >
                              لم يسمّع
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-sm tabular-nums text-[var(--ink-secondary)]">
                          <span className="text-[var(--brand)] font-medium">{r.total_present}</span>
                          <span className="mx-1.5 text-[var(--ink-muted)]">/</span>
                          <span className="text-[var(--danger)] font-medium">{r.total_absent}</span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Compact Sticky Save Bar (above bottom nav) */}
          {rows.length > 0 && (
            <div className="md:hidden fixed bottom-16 inset-x-0 z-20 px-3.5 py-2 bg-[var(--surface)]/95 backdrop-blur-sm border-t border-[var(--border-hairline)] flex items-center justify-between gap-3">
              <div className="text-xs tabular-nums text-[var(--ink-secondary)]">
                حاضر: <strong className="text-[var(--brand)]">{presentCount}</strong> · غائب:{' '}
                <strong className="text-[var(--danger)]">{absentCount}</strong>
              </div>
              <button
                type="button"
                onClick={() => submitAttendance(alreadyRecorded)}
                disabled={saving}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-5 text-sm font-semibold rounded-xl text-[var(--brand-ink)] bg-[var(--brand)] hover:bg-[var(--brand-hover)] disabled:opacity-60 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? '...' : saveState === 'saved' ? 'تم الحفظ' : alreadyRecorded ? 'تحديث' : 'حفظ'}</span>
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          {/* Mobile Monthly Cards */}
          <div className="md:hidden space-y-3">
            {monthly && monthly.students.length > 0 ? (
              monthly.students.map((st) => (
                <div key={st.id} className="luxury-card rounded-2xl p-4 space-y-2.5">
                  <div className="text-sm font-semibold text-[var(--ink)]">{st.full_name}</div>
                  <div className="grid grid-cols-4 gap-2 text-center text-xs tabular-nums">
                    <div className="rounded-xl bg-[var(--surface-subtle)] py-2">
                      <div className="text-[var(--ink-muted)] text-[10px]">حاضر</div>
                      <div className="font-bold text-[var(--brand)] mt-0.5">{st.present_count}</div>
                    </div>
                    <div className="rounded-xl bg-[var(--surface-subtle)] py-2">
                      <div className="text-[var(--ink-muted)] text-[10px]">غائب</div>
                      <div className="font-bold text-[var(--danger)] mt-0.5">{st.absent_count}</div>
                    </div>
                    <div className="rounded-xl bg-[var(--surface-subtle)] py-2">
                      <div className="text-[var(--ink-muted)] text-[10px]">سمّع</div>
                      <div className="font-bold text-[var(--eval-very-good)] mt-0.5">{st.recited_count}</div>
                    </div>
                    <div className="rounded-xl bg-[var(--surface-subtle)] py-2">
                      <div className="text-[var(--ink-muted)] text-[10px]">لم يسمّع</div>
                      <div className="font-bold text-[var(--ink-secondary)] mt-0.5">{st.not_recited_count}</div>
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="luxury-card rounded-2xl p-8 text-center text-sm text-[var(--ink-muted)]">
                لا توجد سجلات حضور مسجلة في هذا الشهر.
              </div>
            )}
          </div>

          {/* Desktop Monthly Matrix */}
          <div className="hidden md:block luxury-card rounded-2xl overflow-x-auto">
            {monthly && monthly.students.length > 0 ? (
              <table className="w-full text-right border-collapse min-w-[680px]">
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] text-xs text-[var(--ink-muted)]">
                    <th className="py-3 px-4">الطالب</th>
                    <th className="py-3 px-3">حاضر</th>
                    <th className="py-3 px-3">غائب</th>
                    <th className="py-3 px-3">سمّع</th>
                    <th className="py-3 px-3">لم يسمّع</th>
                    {monthly.dates.map((d) => (
                      <th key={d} className="py-3 px-2 text-center tabular-nums">
                        {d.slice(8)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {monthly.students.map((st) => (
                    <tr key={st.id}>
                      <td className="py-3 px-4 text-sm font-semibold text-[var(--ink)] whitespace-nowrap">
                        {st.full_name}
                      </td>
                      <td className="py-3 px-3 text-sm tabular-nums text-[var(--brand)] font-medium">
                        {st.present_count}
                      </td>
                      <td className="py-3 px-3 text-sm tabular-nums text-[var(--danger)] font-medium">
                        {st.absent_count}
                      </td>
                      <td className="py-3 px-3 text-sm tabular-nums text-[var(--eval-very-good)]">
                        {st.recited_count}
                      </td>
                      <td className="py-3 px-3 text-sm tabular-nums text-[var(--ink-muted)]">
                        {st.not_recited_count}
                      </td>
                      {monthly.dates.map((d) => {
                        const rec = monthly.records.find(
                          (x) => x.student_id === st.id && x.record_date === d
                        );
                        return (
                          <td key={d} className="py-3 px-2 text-center text-xs whitespace-nowrap">
                            {!rec ? (
                              <span className="text-[var(--border-strong)]">—</span>
                            ) : rec.attendance_status === 'present' ? (
                              <span
                                title={rec.recitation_status === 'recited' ? 'حاضر وسمّع' : 'حاضر ولم يسمّع'}
                                className="text-[var(--brand)] font-bold"
                              >
                                {rec.recitation_status === 'recited' ? 'ح✓' : 'ح'}
                              </span>
                            ) : (
                              <span title="غائب" className="text-[var(--danger)] font-bold">
                                غ
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="py-10 text-center text-sm text-[var(--ink-muted)]">
                لا توجد سجلات حضور مسجلة في هذا الشهر.
              </div>
            )}
          </div>
        </>
      )}

      <ConfirmModal
        open={duplicateConfirmOpen}
        title="سجل مسجل مسبقاً لهذا اليوم"
        description={`يوجد سجل حضور وتسميع محفوظ ليوم ${formatArabicDate(date)}. هل تريد تحديث البيانات الحالية؟`}
        confirmLabel="نعم، تحديث السجل"
        onConfirm={() => submitAttendance(true)}
        onCancel={() => setDuplicateConfirmOpen(false)}
      />
    </div>
  );
}

