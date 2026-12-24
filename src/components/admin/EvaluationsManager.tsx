import React, { useCallback, useEffect, useState } from 'react';
import { CloudOff, Save } from 'lucide-react';
import { ApiError, apiRequest, isNetworkError } from '../../lib/api';
import { RATINGS, scoreToRatingLabel, todayLocalISO } from '../../lib/format';
import { enqueuePendingMutation, useSyncRefresh } from '../../lib/syncQueue';
import type { AdminCircle, EvaluationRating } from '../../types';
import { Avatar } from '../ui/Avatar';
import { RatingIcon } from '../ui/RatingDisplay';

interface EvaluationsManagerProps {
  circles: AdminCircle[];
  initialCircleId?: string;
}

interface EvalRow {
  student_id: string;
  full_name: string;
  photo_url: string;
  rating: EvaluationRating | null;
  note: string | null;
  week_avg: number | null;
  month_avg: number | null;
}

type SaveState = 'idle' | 'saving' | 'saved' | 'pending_offline' | 'error';

export function EvaluationsManager({ circles, initialCircleId }: EvaluationsManagerProps) {
  const activeCircles = circles.filter((c) => !c.is_archived);
  const [circleId, setCircleId] = useState(initialCircleId || activeCircles[0]?.id || '');
  const [date, setDate] = useState(todayLocalISO());
  const [rows, setRows] = useState<EvalRow[]>([]);
  const [draft, setDraft] = useState<Record<string, EvaluationRating | ''>>({});
  const [loading, setLoading] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (initialCircleId) setCircleId(initialCircleId);
    else if (!circleId && activeCircles[0]?.id) setCircleId(activeCircles[0].id);
  }, [initialCircleId, activeCircles, circleId]);

  const loadEvaluations = useCallback(async (silent = false) => {
    if (!circleId) return;
    if (!silent) {
      setLoading(true);
      setMessage('');
      setError('');
    }
    try {
      const res = await apiRequest<{ rows: EvalRow[] }>(
        `/api/admin/evaluations?circleId=${encodeURIComponent(circleId)}&date=${date}`,
        {},
        true
      );
      setRows(res.rows);
      const nextDraft: Record<string, EvaluationRating | ''> = {};
      for (const r of res.rows) {
        nextDraft[r.student_id] = r.rating || '';
      }
      setDraft(nextDraft);
    } catch (err) {
      if (!silent) {
        setError(err instanceof ApiError ? err.message : 'تعذر تحميل التقييمات.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [circleId, date]);

  useEffect(() => {
    loadEvaluations(false);
  }, [loadEvaluations]);

  useSyncRefresh(['evaluations', 'students', 'circles'], () => loadEvaluations(true));

  const ratedCount = rows.filter((r) => (draft[r.student_id] || '') !== '').length;

  const handleSave = async () => {
    const entries = rows
      .map((r) => ({
        student_id: r.student_id,
        rating: draft[r.student_id] || '',
      }))
      .filter((e) => e.rating !== '');

    if (entries.length === 0) {
      setError('يرجى اختيار تقييم لطالب واحد على الأقل قبل الحفظ.');
      return;
    }

    setSaveState('saving');
    setError('');
    setMessage('');
    const payload = JSON.stringify({ circle_id: circleId, record_date: date, entries });

    try {
      await apiRequest(
        '/api/admin/evaluations',
        {
          method: 'POST',
          body: payload,
        },
        true
      );
      setSaveState('saved');
      setTimeout(() => setSaveState((s) => (s === 'saved' ? 'idle' : s)), 2000);
      await loadEvaluations(true);
    } catch (err) {
      if ((err instanceof ApiError && err.code === 'NETWORK_OFFLINE') || isNetworkError(err)) {
        enqueuePendingMutation({
          id: `eval:${circleId}:${date}`,
          path: '/api/admin/evaluations',
          method: 'POST',
          body: payload,
          label: `تقييم ${date}`,
        });
        setSaveState('pending_offline');
        setMessage('لا يوجد اتصال حالياً. حُفظت التقييمات مؤقتاً وستُرفع تلقائياً عند عودة الإنترنت.');
      } else {
        setSaveState('error');
        setError(err instanceof ApiError ? err.message : 'تعذر حفظ التقييمات.');
      }
    }
  };

  const saving = saveState === 'saving';

  return (
    <div className="space-y-4 pb-20 md:pb-0">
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

        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="w-[132px] min-h-[36px] px-2 py-1 text-[11px] sm:text-xs rounded-lg bg-[var(--surface)] border border-[var(--border-hairline)] tabular-nums"
        />

        {rows.length > 0 && (
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="hidden md:inline-flex min-h-[36px] items-center gap-1.5 px-4 py-1 text-xs font-medium rounded-lg text-[var(--brand-ink)] bg-[var(--brand)] hover:bg-[var(--brand-hover)] disabled:opacity-60 cursor-pointer mr-auto"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? '...' : saveState === 'saved' ? 'تم الحفظ' : 'حفظ'}</span>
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

      <div className="space-y-3">
        {loading ? (
          <div className="luxury-card rounded-2xl p-10 text-center text-sm text-[var(--ink-muted)]">
            جارٍ التحميل...
          </div>
        ) : rows.length === 0 ? (
          <div className="luxury-card rounded-2xl p-10 text-center text-sm text-[var(--ink-muted)]">
            لا يوجد طلاب نشطون في هذه الحلقة.
          </div>
        ) : (
          rows.map((r) => {
            const currentRating = draft[r.student_id] || '';
            return (
              <div key={r.student_id} className="luxury-card rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar src={r.photo_url} name={r.full_name} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[var(--ink)] truncate">{r.full_name}</div>
                      <div className="text-xs text-[var(--ink-muted)]">
                        الأسبوع: {scoreToRatingLabel(r.week_avg)} · الشهر:{' '}
                        {scoreToRatingLabel(r.month_avg)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Exact 5 required ratings */}
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                  {RATINGS.map((opt) => {
                    const selected = currentRating === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => {
                          setSaveState('idle');
                          setDraft((prev) => ({
                            ...prev,
                            [r.student_id]: opt.key,
                          }));
                        }}
                        className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border transition-colors cursor-pointer"
                        style={
                          selected
                            ? {
                                backgroundColor: opt.colorVar,
                                borderColor: opt.colorVar,
                                color: '#ffffff',
                              }
                            : {
                                backgroundColor: opt.bgVar,
                                borderColor: 'transparent',
                                color: opt.colorVar,
                              }
                        }
                      >
                        <RatingIcon rating={opt.key} className="w-3.5 h-3.5" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Mobile Compact Sticky Save Bar */}
      {rows.length > 0 && (
        <div className="md:hidden fixed bottom-16 inset-x-0 z-20 px-3.5 py-2 bg-[var(--surface)]/95 backdrop-blur-sm border-t border-[var(--border-hairline)] flex items-center justify-between gap-3">
          <div className="text-xs tabular-nums text-[var(--ink-secondary)]">
            مُقيّم: <strong className="text-[var(--brand)]">{ratedCount}</strong> / {rows.length}
          </div>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-5 text-sm font-semibold rounded-xl text-[var(--brand-ink)] bg-[var(--brand)] hover:bg-[var(--brand-hover)] disabled:opacity-60 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? '...' : saveState === 'saved' ? 'تم الحفظ' : 'حفظ'}</span>
          </button>
        </div>
      )}
    </div>
  );
}

