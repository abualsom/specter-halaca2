import React, { useCallback, useEffect, useState } from 'react';
import { CloudOff, Minus, Plus, RotateCcw } from 'lucide-react';
import { ApiError, apiRequest, isNetworkError } from '../../lib/api';
import { formatArabicDate, todayLocalISO } from '../../lib/format';
import { enqueuePendingMutation, useSyncRefresh } from '../../lib/syncQueue';
import type { AdminCircle, AdminStudent, PointTransaction } from '../../types';

interface PointsManagerProps {
  circles: AdminCircle[];
}

export function PointsManager({ circles }: PointsManagerProps) {
  const activeCircles = circles.filter((c) => !c.is_archived);
  const [circleFilter, setCircleFilter] = useState(activeCircles[0]?.id || 'all');
  const [students, setStudents] = useState<AdminStudent[]>([]);
  const [transactions, setTransactions] = useState<PointTransaction[]>([]);
  const [includeVoided, setIncludeVoided] = useState(false);

  // Add/Deduct form
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [mode, setMode] = useState<'add' | 'deduct'>('add');
  const [amount, setAmount] = useState('10');
  const [txDate, setTxDate] = useState(todayLocalISO());
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  const [message, setMessage] = useState('');
  const [savedFlash, setSavedFlash] = useState(false);
  const [isPendingOffline, setIsPendingOffline] = useState(false);
  const [error, setError] = useState('');

  // Void/Correction modal
  const [voidTarget, setVoidTarget] = useState<PointTransaction | null>(null);
  const [replacementAmount, setReplacementAmount] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [stuRes, txRes] = await Promise.all([
        apiRequest<{ students: AdminStudent[] }>(
          `/api/admin/students?circleId=${encodeURIComponent(circleFilter)}&status=active`,
          {},
          true
        ),
        apiRequest<{ transactions: PointTransaction[] }>(
          `/api/admin/points?circleId=${encodeURIComponent(circleFilter)}&includeVoided=${includeVoided ? '1' : '0'}`,
          {},
          true
        ),
      ]);
      setStudents(stuRes.students);
      setTransactions(txRes.transactions);
      if (stuRes.students.length > 0 && !stuRes.students.some((s) => s.id === selectedStudentId)) {
        setSelectedStudentId(stuRes.students[0].id);
      }
    } catch {
      // silent refresh failure kept non-fatal
    }
  }, [circleFilter, includeVoided, selectedStudentId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useSyncRefresh(['points', 'students', 'circles'], loadData);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Math.abs(Math.trunc(Number(amount)));
    if (!selectedStudentId || !Number.isFinite(numeric) || numeric <= 0) {
      setError('يرجى اختيار الطالب وإدخال عدد نقاط صحيح أكبر من صفر.');
      return;
    }

    setSubmitting(true);
    setError('');
    setMessage('');
    setIsPendingOffline(false);
    const signed = mode === 'add' ? numeric : -numeric;
    const body = JSON.stringify({
      student_id: selectedStudentId,
      amount: signed,
      transaction_date: txDate,
      idempotency_key: idempotencyKey,
    });

    try {
      const res = await apiRequest<{ duplicate_ignored?: boolean; new_balance?: number }>(
        '/api/admin/points',
        {
          method: 'POST',
          body,
        },
        true
      );
      setIdempotencyKey(crypto.randomUUID());
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 1800);
      await loadData();
    } catch (err) {
      if ((err instanceof ApiError && err.code === 'NETWORK_OFFLINE') || isNetworkError(err)) {
        enqueuePendingMutation({
          id: `pts:${idempotencyKey}`,
          path: '/api/admin/points',
          method: 'POST',
          body,
          label: `${signed > 0 ? '+' : ''}${signed} نقطة`,
        });
        setIsPendingOffline(true);
        setMessage('لا يوجد اتصال حالياً. حُفظت العملية مؤقتاً وستُرسل تلقائياً عند عودة الإنترنت بدون تكرار.');
        setIdempotencyKey(crypto.randomUUID());
      } else {
        setError(err instanceof ApiError ? err.message : 'تعذر تسجيل النقاط.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleVoid = async () => {
    if (!voidTarget) return;
    setSubmitting(true);
    setError('');
    try {
      await apiRequest(
        `/api/admin/points/${voidTarget.id}/void`,
        {
          method: 'POST',
          body: JSON.stringify({
            void_reason: 'تصحيح',
            replacement_amount: replacementAmount.trim() !== '' ? Number(replacementAmount) : undefined,
          }),
        },
        true
      );
      setVoidTarget(null);
      setReplacementAmount('');
      setIsPendingOffline(false);
      setMessage('');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر تصحيح العملية.');
    } finally {
      setSubmitting(false);
    }
  };

  const presets = [5, 10, 15, 20, 50];

  return (
    <div className="space-y-4 sm:space-y-5">
      {activeCircles.length > 1 && (
        <div className="flex justify-end">
          <select
            value={circleFilter}
            onChange={(e) => setCircleFilter(e.target.value)}
            className="min-h-[44px] px-3.5 py-2 text-sm rounded-xl bg-[var(--surface)] border border-[var(--border-hairline)]"
          >
            <option value="all">جميع الحلقات</option>
            {activeCircles.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Add / Deduct Form */}
      <form onSubmit={handleSubmit} className="luxury-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--surface-muted)] border border-[var(--border-hairline)]">
          <button
            type="button"
            onClick={() => setMode('add')}
            className={`min-h-[34px] inline-flex items-center justify-center gap-1 px-3.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              mode === 'add'
                ? 'bg-[var(--brand)] text-[var(--brand-ink)]'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
          >
            <Plus className="w-3.5 h-3.5" /> إضافة
          </button>
          <button
            type="button"
            onClick={() => setMode('deduct')}
            className={`min-h-[34px] inline-flex items-center justify-center gap-1 px-3.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              mode === 'deduct'
                ? 'bg-[var(--danger-solid)] text-white'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
          >
            <Minus className="w-3.5 h-3.5" /> خصم
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-[var(--ink-secondary)] mb-1">
              الطالب *
            </label>
            <select
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="w-full min-h-[40px] px-3 py-1.5 text-sm rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)]"
            >
              {students.length === 0 && <option value="">لا يوجد طلاب</option>}
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name} ({s.total_points ?? 0} نقطة)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-[var(--ink-secondary)] mb-1">
              عدد النقاط *
            </label>
            <input
              type="number"
              min="1"
              step="1"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setIdempotencyKey(crypto.randomUUID());
              }}
              className="w-full min-h-[40px] px-3 py-1.5 text-sm rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] tabular-nums"
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {presets.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    setAmount(String(p));
                    setIdempotencyKey(crypto.randomUUID());
                  }}
                  className="min-h-[32px] min-w-[36px] px-2 py-0.5 text-xs font-medium rounded-lg bg-[var(--surface-muted)] hover:bg-[var(--border-hairline)] text-[var(--ink-secondary)] tabular-nums cursor-pointer"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
              التاريخ
            </label>
            <input
              type="date"
              value={txDate}
              onChange={(e) => setTxDate(e.target.value)}
              className="w-full sm:w-[140px] min-h-[36px] px-2.5 py-1 text-xs rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-hairline)] tabular-nums"
            />
          </div>
        </div>

        {isPendingOffline && message && (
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

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting || !selectedStudentId}
            className="w-full sm:w-auto min-h-[46px] px-6 py-2.5 text-sm font-semibold rounded-xl transition-colors disabled:opacity-50 cursor-pointer"
            style={{
              backgroundColor: mode === 'add' ? 'var(--brand)' : 'var(--danger-solid)',
              color: mode === 'add' ? 'var(--brand-ink)' : '#ffffff',
            }}
          >
            {submitting
              ? '...'
              : savedFlash
              ? 'تم'
              : mode === 'add'
              ? 'إضافة النقاط'
              : 'خصم النقاط'}
          </button>
        </div>
      </form>

      {/* Ledger History */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl sm:text-2xl font-bold text-[var(--ink)]">السجل</h2>
          <label className="inline-flex items-center gap-2 text-xs text-[var(--ink-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={includeVoided}
              onChange={(e) => setIncludeVoided(e.target.checked)}
            />
            <span>الملغاة</span>
          </label>
        </div>

        {/* Mobile Ledger Cards */}
        <div className="md:hidden space-y-2.5">
          {transactions.length === 0 ? (
            <div className="luxury-card rounded-2xl p-8 text-center text-sm text-[var(--ink-muted)]">
              لا توجد عمليات نقاط مسجلة بعد.
            </div>
          ) : (
            transactions.map((tx) => (
              <div
                key={tx.id}
                className={`luxury-card rounded-2xl p-4 space-y-2 ${tx.is_voided ? 'opacity-55' : ''}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className={`text-sm font-semibold text-[var(--ink)] truncate ${tx.is_voided ? 'line-through' : ''}`}>
                      {tx.student_name}
                    </div>
                    <div className="text-xs text-[var(--ink-muted)] mt-0.5 tabular-nums">
                      {tx.circle_name} · {formatArabicDate(tx.transaction_date)}
                    </div>
                  </div>
                  <div
                    className={`font-display text-xl font-bold tabular-nums shrink-0 ${tx.is_voided ? 'line-through' : ''}`}
                    style={{ color: tx.amount >= 0 ? 'var(--brand)' : 'var(--danger)' }}
                  >
                    {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                  </div>
                </div>
                {tx.is_voided === 1 && (
                  <div className="text-xs text-[var(--danger)]">ملغاة</div>
                )}
                {tx.is_voided === 0 && (
                  <div className="pt-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setVoidTarget(tx);
                        setReplacementAmount('');
                      }}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>إلغاء / تصحيح</span>
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Desktop Ledger Table */}
        <div className="hidden md:block luxury-card rounded-2xl overflow-x-auto">
          <table className="w-full text-right border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] text-xs text-[var(--ink-muted)]">
                <th className="py-3 px-4">التاريخ</th>
                <th className="py-3 px-4">الطالب</th>
                <th className="py-3 px-4">الحلقة</th>
                <th className="py-3 px-4">القيمة</th>
                <th className="py-3 px-4 w-28">تصحيح</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {transactions.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-sm text-[var(--ink-muted)]">
                    لا توجد عمليات نقاط مسجلة بعد.
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => (
                  <tr key={tx.id} className={tx.is_voided ? 'opacity-55 line-through' : ''}>
                    <td className="py-3 px-4 text-sm tabular-nums text-[var(--ink-secondary)] whitespace-nowrap">
                      {formatArabicDate(tx.transaction_date)}
                    </td>
                    <td className="py-3 px-4 text-sm font-semibold text-[var(--ink)]">
                      {tx.student_name}
                    </td>
                    <td className="py-3 px-4 text-sm text-[var(--ink-secondary)]">
                      {tx.circle_name}
                    </td>
                    <td
                      className="py-3 px-4 text-sm font-bold tabular-nums whitespace-nowrap"
                      style={{ color: tx.amount >= 0 ? 'var(--brand)' : 'var(--danger)' }}
                    >
                      {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                    </td>
                    <td className="py-3 px-4">
                      {tx.is_voided === 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setVoidTarget(tx);
                            setReplacementAmount('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md border border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>إلغاء/تصحيح</span>
                        </button>
                      ) : (
                        <span className="text-xs text-[var(--danger)]">ملغاة</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Void / Correct Modal */}
      {voidTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
          onClick={() => setVoidTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[var(--surface)] border border-[var(--border-hairline)] p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold text-[var(--ink)]">
              تصحيح ({voidTarget.amount >= 0 ? `+${voidTarget.amount}` : voidTarget.amount})
            </h3>
            <div>
              <label className="block text-sm font-medium text-[var(--ink-secondary)] mb-1">
                قيمة بديلة (اختياري)
              </label>
              <input
                type="number"
                value={replacementAmount}
                onChange={(e) => setReplacementAmount(e.target.value)}
                placeholder="اتركها فارغة للإلغاء"
                className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] tabular-nums"
              />
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                className="min-h-[42px] px-4 py-2 text-sm rounded-xl border border-[var(--border-hairline)] cursor-pointer"
              >
                تراجع
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleVoid}
                className="min-h-[42px] px-4 py-2 text-sm font-medium rounded-xl text-white bg-[var(--danger-solid)] cursor-pointer"
              >
                تنفيذ التصحيح
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

