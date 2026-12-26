import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Check,
  Copy,
  Edit2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Link2Off,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { ApiError, apiRequest } from '../../lib/api';
import { formatArabicDate } from '../../lib/format';
import { useSyncRefresh } from '../../lib/syncQueue';
import type { AdminCircle } from '../../types';
import { ConfirmModal } from '../ui/ConfirmModal';

interface CirclesManagerProps {
  onCirclesChanged: () => void;
  onManageStudents: (circleId: string) => void;
  onOpenCirclePublic: (shareToken: string) => void;
}

export function CirclesManager({
  onCirclesChanged,
  onManageStudents,
  onOpenCirclePublic,
}: CirclesManagerProps) {
  const [circles, setCircles] = useState<AdminCircle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminCircle | null>(null);
  const [name, setName] = useState('');
  const [schedule, setSchedule] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AdminCircle | null>(null);
  const [deleteImpact, setDeleteImpact] = useState<{
    students: number;
    attendance_records: number;
    evaluations: number;
    point_transactions: number;
    star_of_week: number;
  } | null>(null);
  const [rotateTarget, setRotateTarget] = useState<AdminCircle | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Per-circle password modal (accepts ANY length >= 1, e.g. "7")
  const [pwTarget, setPwTarget] = useState<AdminCircle | null>(null);
  const [pwValue, setPwValue] = useState('');
  const [pwShow, setPwShow] = useState(false);
  const [pwError, setPwError] = useState('');
  const [pwSaving, setPwSaving] = useState(false);

  const loadCircles = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await apiRequest<{ circles: AdminCircle[] }>('/api/admin/circles', {}, true);
      setCircles(res.circles);
    } catch (err) {
      if (!silent) setError(err instanceof ApiError ? err.message : 'تعذر التحميل.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCircles(false);
  }, [loadCircles]);

  useSyncRefresh(['circles', 'students', 'points'], () => loadCircles(true));

  const getShareUrl = (token: string) => `${window.location.origin}/h/${token}`;

  const handleCopy = async (c: AdminCircle) => {
    try {
      await navigator.clipboard.writeText(getShareUrl(c.share_token));
      setCopiedId(c.id);
      setTimeout(() => setCopiedId((prev) => (prev === c.id ? null : prev)), 2200);
    } catch {
      setError('تعذر النسخ.');
    }
  };

  const handleRotateToken = async () => {
    if (!rotateTarget) return;
    setSaving(true);
    setError('');
    try {
      await apiRequest(`/api/admin/circles/${rotateTarget.id}/share-token/rotate`, { method: 'POST' }, true);
      setRotateTarget(null);
      await loadCircles();
      onCirclesChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر تجديد الرابط.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleShare = async (c: AdminCircle) => {
    setError('');
    try {
      await apiRequest(
        `/api/admin/circles/${c.id}/share-token/toggle`,
        {
          method: 'PUT',
          body: JSON.stringify({ enabled: c.share_enabled ? 0 : 1 }),
        },
        true
      );
      await loadCircles();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر تحديث حالة الرابط.');
    }
  };

  const openPasswordModal = (c: AdminCircle) => {
    setPwTarget(c);
    setPwValue('');
    setPwShow(true);
    setPwError('');
  };

  const handleSaveCirclePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwTarget) return;
    const trimmed = pwValue.trim();
    if (!trimmed) {
      setPwError('أدخل كلمة المرور.');
      return;
    }
    setPwSaving(true);
    setPwError('');
    try {
      await apiRequest<{ revoked_sessions?: number }>(
        `/api/admin/circles/${pwTarget.id}/password`,
        {
          method: 'PUT',
          body: JSON.stringify({ password: trimmed, enabled: true }),
        },
        true
      );
      setPwTarget(null);
      await loadCircles();
      onCirclesChanged();
    } catch (err) {
      setPwError(err instanceof ApiError ? err.message : 'تعذر الحفظ.');
    } finally {
      setPwSaving(false);
    }
  };

  const handleToggleCirclePassword = async (c: AdminCircle) => {
    setError('');
    try {
      const nextEnabled = !c.admin_password_enabled;
      await apiRequest(
        `/api/admin/circles/${c.id}/password`,
        { method: 'PUT', body: JSON.stringify({ enabled: nextEnabled }) },
        true
      );
      await loadCircles();
      onCirclesChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر التحديث.');
    }
  };

  const handleDeleteCirclePassword = async (c: AdminCircle) => {
    setPwSaving(true);
    setPwError('');
    try {
      await apiRequest(`/api/admin/circles/${c.id}/password`, { method: 'DELETE' }, true);
      setPwTarget(null);
      await loadCircles();
      onCirclesChanged();
    } catch (err) {
      setPwError(err instanceof ApiError ? err.message : 'تعذر الحذف.');
    } finally {
      setPwSaving(false);
    }
  };

  const openCreate = () => {
    setEditing(null);
    setName('');
    setSchedule('');
    setError('');
    setFormOpen(true);
  };

  const openEdit = (c: AdminCircle) => {
    setEditing(c);
    setName(c.name);
    setSchedule(c.schedule);
    setError('');
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('أدخل اسم الحلقة.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      if (editing) {
        await apiRequest(
          `/api/admin/circles/${editing.id}`,
          { method: 'PUT', body: JSON.stringify({ name, schedule }) },
          true
        );
      } else {
        await apiRequest(
          '/api/admin/circles',
          { method: 'POST', body: JSON.stringify({ name, schedule }) },
          true
        );
      }
      setFormOpen(false);
      await loadCircles();
      onCirclesChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر الحفظ.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleArchive = async (c: AdminCircle) => {
    setError('');
    try {
      await apiRequest(
        `/api/admin/circles/${c.id}`,
        { method: 'PUT', body: JSON.stringify({ is_archived: c.is_archived ? 0 : 1 }) },
        true
      );
      await loadCircles();
      onCirclesChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر تحديث حالة الحلقة.');
    }
  };

  const openDeleteConfirm = async (c: AdminCircle) => {
    setDeleteTarget(c);
    setDeleteImpact(null);
    try {
      const res = await apiRequest<{
        affected: {
          students: number;
          attendance_records: number;
          evaluations: number;
          point_transactions: number;
          star_of_week: number;
        };
      }>(`/api/admin/circles/${c.id}/impact`, {}, true);
      setDeleteImpact(res.affected);
    } catch {
      // keep modal usable with fallback student count
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await apiRequest(
        `/api/admin/circles/${deleteTarget.id}`,
        { method: 'DELETE', body: JSON.stringify({ confirm_delete: true }) },
        true
      );
      setDeleteTarget(null);
      setDeleteImpact(null);
      await loadCircles();
      onCirclesChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر حذف الحلقة.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={openCreate}
          className="min-h-[42px] inline-flex items-center gap-1.5 px-4 text-sm font-medium rounded-xl text-[var(--brand-ink)] bg-[var(--brand)] hover:bg-[var(--brand-hover)] transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>حلقة جديدة</span>
        </button>
      </div>

      {error && !formOpen && (
        <div className="rounded-xl bg-[var(--danger-bg)] border border-[var(--danger-border)] px-4 py-2 text-sm text-[var(--danger)]">
          {error}
        </div>
      )}

      {formOpen && (
        <form onSubmit={handleSave} className="luxury-card rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-semibold text-[var(--ink)]">
            {editing ? 'تعديل الحلقة' : 'حلقة جديدة'}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-sm font-medium text-[var(--ink-secondary)] mb-1">
                الاسم *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثال: حلقة الفجر"
                className="w-full min-h-[42px] px-3.5 text-sm rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[var(--ink-secondary)] mb-1">
                الموعد
              </label>
              <input
                type="text"
                value={schedule}
                onChange={(e) => setSchedule(e.target.value)}
                placeholder="مثال: بعد العصر"
                className="w-full min-h-[42px] px-3.5 text-sm rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
          </div>
          {error && <p className="text-xs text-[var(--danger)]">{error}</p>}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-xl border border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium rounded-xl text-[var(--brand-ink)] bg-[var(--brand)] hover:bg-[var(--brand-hover)] disabled:opacity-60 cursor-pointer"
            >
              {saving ? '...' : 'حفظ'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="p-8 text-sm text-[var(--ink-muted)]">جارٍ التحميل...</div>
      ) : circles.length === 0 ? (
        <div className="luxury-card rounded-2xl p-10 text-center text-sm text-[var(--ink-muted)]">
          لا توجد حلقات.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {circles.map((c) => {
            const shareActive = c.share_enabled === 1 && c.is_archived === 0;
            const hasPw = Boolean(c.has_admin_password);
            const pwEnabled = hasPw && c.admin_password_enabled === 1 && c.is_archived === 0;

            return (
              <div
                key={c.id}
                className={`luxury-card rounded-2xl p-5 flex flex-col justify-between gap-4 ${
                  c.is_archived ? 'opacity-70' : ''
                }`}
              >
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-display text-2xl font-bold text-[var(--ink)] truncate">
                        {c.name}
                      </h3>
                      <div className="text-xs text-[var(--ink-muted)] mt-0.5">
                        {c.is_archived ? 'مؤرشفة' : c.schedule || '—'}
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(c)}
                        className="p-2 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-muted)] cursor-pointer"
                        title="تعديل"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleArchive(c)}
                        className="p-2 rounded-lg text-[var(--ink-muted)] hover:text-[var(--brand)] hover:bg-[var(--surface-muted)] cursor-pointer"
                        title={c.is_archived ? 'استعادة' : 'أرشفة'}
                      >
                        {c.is_archived ? (
                          <ArchiveRestore className="w-4 h-4" />
                        ) : (
                          <Archive className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => openDeleteConfirm(c)}
                        className="p-2 rounded-lg text-[var(--ink-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-bg)] cursor-pointer"
                        title="حذف"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Circle Password Box */}
                  <div className="rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] p-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs min-w-0">
                      {pwEnabled ? (
                        <ShieldCheck className="w-4 h-4 text-[var(--eval-excellent)] shrink-0" />
                      ) : (
                        <ShieldOff className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
                      )}
                      <div>
                        <div className="font-semibold text-[var(--ink)]">
                          كلمة الدخول:{' '}
                          <span
                            style={{
                              color: pwEnabled
                                ? 'var(--eval-excellent)'
                                : hasPw
                                  ? 'var(--gold)'
                                  : 'var(--ink-muted)',
                            }}
                          >
                            {pwEnabled ? 'مفعّلة' : hasPw ? 'موقوفة' : 'غير معيّنة'}
                          </span>
                        </div>
                        {hasPw && c.admin_password_updated_at && (
                          <div className="text-[10px] text-[var(--ink-muted)] tabular-nums">
                            {formatArabicDate(c.admin_password_updated_at)}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openPasswordModal(c)}
                        className="min-h-[40px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--gold-border)] bg-[var(--gold-soft)] text-[var(--gold-ink)] cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>{hasPw ? 'تغيير' : 'تعيين'}</span>
                      </button>
                      {hasPw && (
                        <button
                          type="button"
                          onClick={() => handleToggleCirclePassword(c)}
                          className="min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--surface)] text-[var(--ink-secondary)] cursor-pointer"
                        >
                          {c.admin_password_enabled ? 'إيقاف' : 'تفعيل'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Private Share Link Box */}
                  <div className="rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink)]">
                        {shareActive ? (
                          <Link2 className="w-3.5 h-3.5 text-[var(--brand)]" />
                        ) : (
                          <Link2Off className="w-3.5 h-3.5 text-[var(--danger)]" />
                        )}
                        <span>رابط الأهالي</span>
                      </span>
                      <span
                        className="font-medium"
                        style={{ color: shareActive ? 'var(--eval-excellent)' : 'var(--danger)' }}
                      >
                        {shareActive ? 'مفعّل' : 'معطّل'}
                      </span>
                    </div>

                    <div
                      dir="ltr"
                      className="px-2.5 py-1.5 text-[11px] rounded-lg bg-[var(--surface)] border border-[var(--border-hairline)] text-[var(--ink-secondary)] truncate font-mono"
                    >
                      {getShareUrl(c.share_token)}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCopy(c)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg text-[var(--brand-ink)] bg-[var(--brand)] cursor-pointer"
                      >
                        {copiedId === c.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedId === c.id ? 'تم' : 'نسخ'}</span>
                      </button>

                      {shareActive && (
                        <button
                          type="button"
                          onClick={() => onOpenCirclePublic(c.share_token)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--surface)] text-[var(--ink)] cursor-pointer"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>معاينة</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleToggleShare(c)}
                        className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--surface)] text-[var(--ink-secondary)] cursor-pointer"
                      >
                        {c.share_enabled ? 'تعطيل' : 'تفعيل'}
                      </button>

                      <button
                        type="button"
                        onClick={() => setRotateTarget(c)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--danger)] cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>تجديد</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between gap-3">
                  <div className="text-xs text-[var(--ink-muted)] tabular-nums">
                    {c.active_students ?? 0} طالب · {(c.total_points ?? 0).toLocaleString('en-US')} نقطة
                  </div>
                  <button
                    type="button"
                    onClick={() => onManageStudents(c.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--brand)] hover:underline cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>الطلاب</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Clean Single-Field Circle Password Modal (NO minimum length!) */}
      {pwTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55"
          onClick={() => setPwTarget(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[var(--surface)] border border-[var(--border-hairline)] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[var(--ink)] truncate">
                كلمة مرور «{pwTarget.name}»
              </h2>
              <button
                type="button"
                onClick={() => setPwTarget(null)}
                className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCirclePassword} className="space-y-3.5">
              <div className="relative">
                <input
                  type={pwShow ? 'text' : 'password'}
                  value={pwValue}
                  onChange={(e) => {
                    setPwValue(e.target.value);
                    if (pwError) setPwError('');
                  }}
                  autoFocus
                  placeholder="7 أو ٧"
                  className="w-full min-h-[46px] px-4 pl-11 text-base rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--brand)]"
                />
                <button
                  type="button"
                  onClick={() => setPwShow((v) => !v)}
                  className="absolute left-3 top-1/2 -translate-y-1/2 p-1 text-[var(--ink-muted)] cursor-pointer"
                  aria-label={pwShow ? 'إخفاء' : 'إظهار'}
                >
                  {pwShow ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {pwError && (
                <p className="text-xs text-[var(--danger)] bg-[var(--danger-bg)] border border-[var(--danger-border)] rounded-xl px-3 py-2">
                  {pwError}
                </p>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                {pwTarget.has_admin_password ? (
                  <button
                    type="button"
                    disabled={pwSaving}
                    onClick={() => handleDeleteCirclePassword(pwTarget)}
                    className="px-3 py-2 text-xs font-medium rounded-xl text-[var(--danger)] bg-[var(--danger-bg)] border border-[var(--danger-border)] cursor-pointer disabled:opacity-60"
                  >
                    حذف
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPwTarget(null)}
                    className="px-4 py-2 text-xs font-medium rounded-xl border border-[var(--border-hairline)] text-[var(--ink-secondary)] cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={pwSaving}
                    className="px-5 py-2 text-xs font-semibold rounded-xl bg-[var(--brand)] text-[var(--brand-ink)] cursor-pointer disabled:opacity-60"
                  >
                    {pwSaving ? '...' : 'حفظ'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={!!rotateTarget}
        danger
        loading={saving}
        title="تجديد الرابط"
        description={`سيتوقف الرابط القديم لحلقة «${rotateTarget?.name || ''}».`}
        confirmLabel="تجديد"
        onConfirm={handleRotateToken}
        onCancel={() => setRotateTarget(null)}
      />

      <ConfirmModal
        open={!!deleteTarget}
        danger
        loading={saving}
        title="حذف الحلقة"
        description={
          deleteImpact
            ? `سيتم حذف «${deleteTarget?.name || ''}» نهائياً مع السجلات التالية: ${deleteImpact.students} طالب، ${deleteImpact.attendance_records} سجل حضور، ${deleteImpact.evaluations} تقييم، ${deleteImpact.point_transactions} عملية نقاط، ${deleteImpact.star_of_week} سجل نجم أسبوع.`
            : `حذف «${deleteTarget?.name || ''}» وجميع طلابها (${deleteTarget?.total_students ?? 0}) نهائياً؟`
        }
        confirmLabel="تأكيد الحذف النهائي"
        onConfirm={handleDelete}
        onCancel={() => {
          setDeleteTarget(null);
          setDeleteImpact(null);
        }}
      />
    </div>
  );
}
