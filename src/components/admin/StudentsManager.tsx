import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Edit2,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ApiError, apiRequest, uploadImageFile } from '../../lib/api';
import { formatArabicDate, getStatusLabel, todayLocalISO } from '../../lib/format';
import { useSyncRefresh } from '../../lib/syncQueue';
import type { AdminCircle, AdminStudent, StudentStatus } from '../../types';
import { Avatar } from '../ui/Avatar';
import { ConfirmModal } from '../ui/ConfirmModal';

interface StudentsManagerProps {
  circles: AdminCircle[];
  initialCircleId?: string;
}

export function StudentsManager({ circles, initialCircleId = 'all' }: StudentsManagerProps) {
  const [circleFilter, setCircleFilter] = useState(initialCircleId);
  const [statusFilter, setStatusFilter] = useState<'all' | StudentStatus>('all');
  const [search, setSearch] = useState('');
  const [students, setStudents] = useState<AdminStudent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AdminStudent | null>(null);
  const [fullName, setFullName] = useState('');
  const [circleId, setCircleId] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [photoOriginalUrl, setPhotoOriginalUrl] = useState('');
  const [photoThumbUrl, setPhotoThumbUrl] = useState('');
  const [removePhoto, setRemovePhoto] = useState(false);
  const [guardianPhone, setGuardianPhone] = useState('');
  const [joinDate, setJoinDate] = useState(todayLocalISO());
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [saving, setSaving] = useState(false);

  // Transfer modal
  const [transferTarget, setTransferTarget] = useState<AdminStudent | null>(null);
  const [transferCircleId, setTransferCircleId] = useState('');
  const [moveHistory, setMoveHistory] = useState(false);

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<AdminStudent | null>(null);
  const [deleteImpact, setDeleteImpact] = useState<{
    attendance_records: number;
    evaluations: number;
    point_transactions: number;
    star_of_week: number;
  } | null>(null);

  useEffect(() => {
    if (initialCircleId) setCircleFilter(initialCircleId);
  }, [initialCircleId]);

  const loadStudents = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const qs = new URLSearchParams({
        circleId: circleFilter,
        status: statusFilter,
        search,
      });
      const res = await apiRequest<{ students: AdminStudent[] }>(
        `/api/admin/students?${qs.toString()}`,
        {},
        true
      );
      setStudents(res.students);
    } catch (err) {
      if (!silent) {
        setError(err instanceof ApiError ? err.message : 'تعذر تحميل قائمة الطلاب.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [circleFilter, statusFilter, search]);

  useEffect(() => {
    loadStudents(false);
  }, [loadStudents]);

  useSyncRefresh(['students', 'circles', 'points', 'attendance', 'stars'], () => loadStudents(true));

  const activeCircles = circles.filter((c) => !c.is_archived);

  const openAddModal = () => {
    setEditing(null);
    setFullName('');
    setCircleId(
      circleFilter !== 'all' ? circleFilter : activeCircles[0]?.id || circles[0]?.id || ''
    );
    setPhotoUrl('');
    setPhotoOriginalUrl('');
    setPhotoThumbUrl('');
    setRemovePhoto(false);
    setGuardianPhone('');
    setUploadSuccess(false);
    setJoinDate(todayLocalISO());
    setError('');
    setModalOpen(true);
  };

  const openEditModal = (s: AdminStudent) => {
    setEditing(s);
    setFullName(s.full_name);
    setCircleId(s.circle_id);
    setPhotoUrl(s.photo_url || '');
    setPhotoOriginalUrl(s.photo_original_url || '');
    setPhotoThumbUrl(s.photo_thumb_url || '');
    setRemovePhoto(false);
    setGuardianPhone(s.guardian_phone);
    setUploadSuccess(false);
    setJoinDate(s.join_date);
    setError('');
    setModalOpen(true);
  };

  const handlePhotoUpload = async (file: File) => {
    setUploading(true);
    setUploadProgress(0);
    setUploadSuccess(false);
    setError('');
    try {
      const res = await uploadImageFile(file, (pct) => setUploadProgress(pct));
      setPhotoUrl(res.url);
      setPhotoOriginalUrl(res.original_url);
      setPhotoThumbUrl(res.thumb_url);
      setRemovePhoto(false);
      setUploadSuccess(true);
      setTimeout(() => setUploadSuccess(false), 3000);
    } catch (err) {
      // Previous photoUrl/original/thumb state is strictly preserved on any failure
      setError(err instanceof ApiError ? err.message : 'تعذر رفع الصورة. تأكد من أن الملف صورة صالحة.');
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || (!editing && !circleId)) {
      setError('يرجى إدخال اسم الطالب وتحديد الحلقة.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      if (editing) {
        const body: Record<string, unknown> = {
          full_name: fullName,
          guardian_phone: guardianPhone,
          join_date: joinDate,
          expected_version: editing.version,
        };
        if (removePhoto) {
          body.remove_photo = true;
        } else if (photoUrl) {
          body.photo_url = photoUrl;
          if (photoOriginalUrl) body.photo_original_url = photoOriginalUrl;
          if (photoThumbUrl) body.photo_thumb_url = photoThumbUrl;
        }
        await apiRequest(
          `/api/admin/students/${editing.id}`,
          {
            method: 'PUT',
            body: JSON.stringify(body),
          },
          true
        );
      } else {
        await apiRequest(
          '/api/admin/students',
          {
            method: 'POST',
            body: JSON.stringify({
              circle_id: circleId,
              full_name: fullName,
              photo_url: photoUrl,
              photo_original_url: photoOriginalUrl,
              photo_thumb_url: photoThumbUrl,
              guardian_phone: guardianPhone,
              join_date: joinDate,
            }),
          },
          true
        );
      }
      setModalOpen(false);
      await loadStudents(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر حفظ بيانات الطالب.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (s: AdminStudent, status: StudentStatus) => {
    setError('');
    try {
      await apiRequest(
        `/api/admin/students/${s.id}`,
        { method: 'PUT', body: JSON.stringify({ status }) },
        true
      );
      await loadStudents();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر تحديث حالة الطالب.');
    }
  };

  const handleTransfer = async () => {
    if (!transferTarget || !transferCircleId) return;
    setSaving(true);
    try {
      await apiRequest(
        `/api/admin/students/${transferTarget.id}/transfer`,
        {
          method: 'POST',
          body: JSON.stringify({ target_circle_id: transferCircleId, move_history: moveHistory }),
        },
        true
      );
      setTransferTarget(null);
      await loadStudents();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر نقل الطالب.');
    } finally {
      setSaving(false);
    }
  };

  const openDeleteConfirm = async (s: AdminStudent) => {
    setDeleteTarget(s);
    setDeleteImpact(null);
    try {
      const res = await apiRequest<{
        affected: {
          attendance_records: number;
          evaluations: number;
          point_transactions: number;
          star_of_week: number;
        };
      }>(`/api/admin/students/${s.id}/impact`, {}, true);
      setDeleteImpact(res.affected);
    } catch {
      // keep modal usable with fallback description
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await apiRequest(
        `/api/admin/students/${deleteTarget.id}`,
        { method: 'DELETE', body: JSON.stringify({ confirm_delete: true }) },
        true
      );
      setDeleteTarget(null);
      setDeleteImpact(null);
      await loadStudents();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر حذف الطالب.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={openAddModal}
          disabled={activeCircles.length === 0}
          className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-xl text-[var(--brand-ink)] bg-[var(--brand)] hover:bg-[var(--brand-hover)] disabled:opacity-50 transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>إضافة طالب</span>
        </button>
      </div>

      {error && !modalOpen && (
        <div className="rounded-xl bg-[var(--danger-bg)] border border-[var(--danger-border)] px-4 py-2.5 text-sm text-[var(--danger)]">
          {error}
        </div>
      )}

      {/* Filters */}
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3">
        {circles.length > 1 && (
          <select
            value={circleFilter}
            onChange={(e) => setCircleFilter(e.target.value)}
            className="min-h-[44px] px-3 py-2 text-sm rounded-xl bg-[var(--surface)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--brand)]"
          >
            <option value="all">جميع الحلقات</option>
            {circles.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | StudentStatus)}
          className="min-h-[44px] px-3 py-2 text-sm rounded-xl bg-[var(--surface)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--brand)]"
        >
          <option value="all">كل الحالات</option>
          <option value="active">نشط</option>
          <option value="paused">متوقف مؤقتاً</option>
          <option value="archived">مؤرشف</option>
        </select>

        <div className="relative col-span-2 sm:flex-1 sm:min-w-[200px] sm:max-w-xs">
          <Search className="w-4 h-4 text-[var(--ink-muted)] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث..."
            className="w-full min-h-[44px] pr-9 pl-3 py-2 text-sm rounded-xl bg-[var(--surface)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--brand)]"
          />
        </div>
      </div>

      {/* Mobile Student Cards (zero horizontal scroll) */}
      <div className="md:hidden space-y-3">
        {loading ? (
          <div className="luxury-card rounded-2xl p-8 text-center text-sm text-[var(--ink-muted)]">
            جارٍ التحميل...
          </div>
        ) : students.length === 0 ? (
          <div className="luxury-card rounded-2xl p-8 text-center text-sm text-[var(--ink-muted)]">
            {activeCircles.length === 0
              ? 'أنشئ حلقة أولاً من قسم الحلقات لتتمكن من إضافة الطلاب.'
              : 'لا يوجد طلاب مطابقون للبحث.'}
          </div>
        ) : (
          students.map((s) => (
            <div key={s.id} className="luxury-card rounded-2xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar src={s.photo_url} name={s.full_name} size="md" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[var(--ink)] truncate">{s.full_name}</div>
                    <div className="text-xs text-[var(--ink-muted)] truncate mt-0.5">
                      {s.circle_name} · {getStatusLabel(s.status)}
                    </div>
                  </div>
                </div>
                <div className="text-left shrink-0 tabular-nums">
                  <div className="font-display text-xl font-bold text-[var(--brand)] leading-none">
                    {(s.total_points ?? 0).toLocaleString('en-US')}
                  </div>
                  <div className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                    <span className="text-[var(--brand)]">{s.present_count ?? 0}</span>/
                    <span className="text-[var(--danger)]">{s.absent_count ?? 0}</span>
                  </div>
                </div>
              </div>

              {s.guardian_phone && (
                <div className="text-xs text-[var(--ink-muted)] flex items-center justify-end pt-2 border-t border-[var(--border-hairline)]">
                  <span dir="ltr" className="tabular-nums">
                    {s.guardian_phone}
                  </span>
                </div>
              )}

              <div className="pt-2 border-t border-[var(--border-hairline)] grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={() => openEditModal(s)}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1 text-xs font-medium rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-[var(--ink)] cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>تعديل</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTransferTarget(s);
                    const other = activeCircles.find((c) => c.id !== s.circle_id);
                    setTransferCircleId(other?.id || '');
                    setMoveHistory(false);
                  }}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1 text-xs font-medium rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-[var(--ink-secondary)] cursor-pointer"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  <span>نقل</span>
                </button>
                {s.status === 'active' ? (
                  <button
                    type="button"
                    onClick={() => handleStatusChange(s, 'paused')}
                    className="min-h-[42px] inline-flex items-center justify-center gap-1 text-xs font-medium rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-[var(--gold-ink)] cursor-pointer"
                  >
                    <PauseCircle className="w-3.5 h-3.5" />
                    <span>إيقاف</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleStatusChange(s, 'active')}
                    className="min-h-[42px] inline-flex items-center justify-center gap-1 text-xs font-medium rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-[var(--brand)] cursor-pointer"
                  >
                    <PlayCircle className="w-3.5 h-3.5" />
                    <span>تفعيل</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openDeleteConfirm(s)}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1 text-xs font-medium rounded-xl bg-[var(--danger-bg)] border border-[var(--danger-border)] text-[var(--danger)] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>حذف</span>
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Desktop Students Table */}
      <div className="hidden md:block luxury-card rounded-2xl overflow-x-auto">
        <table className="w-full text-right border-collapse min-w-[760px]">
          <thead>
            <tr className="border-b border-[var(--border-hairline)] text-xs text-[var(--ink-muted)]">
              <th className="py-3.5 px-4">الطالب</th>
              <th className="py-3.5 px-4">الحلقة</th>
              <th className="py-3.5 px-4">الهاتف</th>
              <th className="py-3.5 px-4">الحالة</th>
              <th className="py-3.5 px-4">الحضور / الغياب</th>
              <th className="py-3.5 px-4">النقاط</th>
              <th className="py-3.5 px-4 w-44">إجراءات</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hairline)]">
            {loading ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-sm text-[var(--ink-muted)]">
                  جارٍ التحميل...
                </td>
              </tr>
            ) : students.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-sm text-[var(--ink-muted)]">
                  {activeCircles.length === 0
                    ? 'أنشئ حلقة أولاً من قسم الحلقات لتتمكن من إضافة الطلاب.'
                    : 'لا يوجد طلاب مطابقون للبحث.'}
                </td>
              </tr>
            ) : (
              students.map((s) => (
                <tr key={s.id} className="hover:bg-[var(--surface-subtle)] transition-colors">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      <Avatar src={s.photo_url} name={s.full_name} size="sm" />
                      <div>
                        <div className="text-sm font-semibold text-[var(--ink)]">{s.full_name}</div>
                        <div className="text-xs text-[var(--ink-muted)]">
                          انضم: {formatArabicDate(s.join_date)}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-sm text-[var(--ink-secondary)]">{s.circle_name}</td>
                  <td className="py-3 px-4 text-xs text-[var(--ink-secondary)]">
                    {s.guardian_phone ? (
                      <div dir="ltr" className="text-right tabular-nums text-[var(--ink-muted)]">
                        {s.guardian_phone}
                      </div>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs font-medium text-[var(--ink-secondary)]">
                    {getStatusLabel(s.status)}
                  </td>
                  <td className="py-3 px-4 text-sm tabular-nums">
                    <span className="text-[var(--brand)]">{s.present_count ?? 0}</span>
                    <span className="mx-1 text-[var(--ink-muted)]">/</span>
                    <span className="text-[var(--danger)]">{s.absent_count ?? 0}</span>
                  </td>
                  <td className="py-3 px-4 text-sm font-bold tabular-nums text-[var(--ink)]">
                    {(s.total_points ?? 0).toLocaleString('en-US')}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(s)}
                        className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-muted)] cursor-pointer"
                        title="تعديل"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTransferTarget(s);
                          const other = activeCircles.find((c) => c.id !== s.circle_id);
                          setTransferCircleId(other?.id || '');
                          setMoveHistory(false);
                        }}
                        className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--brand)] hover:bg-[var(--surface-muted)] cursor-pointer"
                        title="نقل إلى حلقة أخرى"
                      >
                        <ArrowLeftRight className="w-4 h-4" />
                      </button>
                      {s.status === 'active' ? (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(s, 'paused')}
                          className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--gold)] hover:bg-[var(--surface-muted)] cursor-pointer"
                          title="إيقاف مؤقت"
                        >
                          <PauseCircle className="w-4 h-4" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(s, 'active')}
                          className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--brand)] hover:bg-[var(--surface-muted)] cursor-pointer"
                          title="تفعيل"
                        >
                          <PlayCircle className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openDeleteConfirm(s)}
                        className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-bg)] cursor-pointer"
                        title="حذف"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Add / Edit Student Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl bg-[var(--surface)] border border-[var(--border-hairline)] p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-xl font-semibold text-[var(--ink)]">
                {editing ? 'تعديل بيانات الطالب' : 'إضافة طالب جديد'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              {/* Photo upload */}
              <div className="flex items-center gap-4">
                <Avatar src={removePhoto ? '' : photoUrl} name={fullName || 'طالب'} size="lg" />
                <div className="space-y-1.5">
                  <label className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] hover:bg-[var(--surface-muted)] cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {uploading
                        ? uploadProgress !== null
                          ? `جارٍ الرفع ${uploadProgress}%`
                          : 'جارٍ الرفع...'
                        : uploadSuccess
                        ? 'تم حفظ الصورة'
                        : photoUrl && !removePhoto
                        ? 'تغيير الصورة'
                        : 'رفع صورة'}
                    </span>
                    <input
                      type="file"
                      accept="image/*,.heic,.heif,.webp,.jpg,.jpeg,.png,.gif,.bmp"
                      className="hidden"
                      disabled={uploading}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handlePhotoUpload(file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {photoUrl && !removePhoto && (
                    <button
                      type="button"
                      onClick={() => {
                        setRemovePhoto(true);
                        setPhotoUrl('');
                        setPhotoOriginalUrl('');
                        setPhotoThumbUrl('');
                      }}
                      className="block text-xs text-[var(--danger)] hover:underline cursor-pointer"
                    >
                      إزالة الصورة
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-[var(--ink-secondary)] mb-1">
                    اسم الطالب *
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="مثال: أحمد أو أحمد محمد أو أحمد بن محمد"
                    className="w-full px-3.5 py-2 text-sm rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--brand)]"
                  />
                </div>
                {!editing && (
                  <div>
                    <label className="block text-sm font-medium text-[var(--ink-secondary)] mb-1">
                      الحلقة *
                    </label>
                    <select
                      value={circleId}
                      onChange={(e) => setCircleId(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--brand)]"
                    >
                      {activeCircles.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label className="block text-sm font-medium text-[var(--ink-secondary)] mb-1">
                    الهاتف
                  </label>
                  <input
                    type="tel"
                    dir="ltr"
                    value={guardianPhone}
                    onChange={(e) => setGuardianPhone(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm text-right rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--brand)]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[var(--ink-secondary)] mb-1">
                    تاريخ الانضمام
                  </label>
                  <input
                    type="date"
                    value={joinDate}
                    onChange={(e) => setJoinDate(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--brand)]"
                  />
                </div>
                {editing && (
                  <div>
                    <label className="block text-sm font-medium text-[var(--ink-secondary)] mb-1">
                      الحالة
                    </label>
                    <select
                      defaultValue={editing.status}
                      onChange={(e) => handleStatusChange(editing, e.target.value as StudentStatus)}
                      className="w-full px-3.5 py-2 text-sm rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-hairline)]"
                    >
                      <option value="active">نشط</option>
                      <option value="paused">متوقف مؤقتاً</option>
                      <option value="archived">مؤرشف</option>
                    </select>
                  </div>
                )}
              </div>

              {error && <p className="text-sm text-[var(--danger)]">{error}</p>}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-[var(--border-hairline)] text-[var(--ink-secondary)] cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="px-5 py-2 text-sm font-medium rounded-lg text-[var(--brand-ink)] bg-[var(--brand)] hover:bg-[var(--brand-hover)] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'جارٍ الحفظ...' : editing ? 'حفظ التعديلات' : 'إضافة الطالب'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Transfer Modal */}
      {transferTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
          onClick={() => setTransferTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-xl bg-[var(--surface)] border border-[var(--border-hairline)] p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold text-[var(--ink)]">
              نقل الطالب: {transferTarget.full_name}
            </h3>
            <div>
              <label className="block text-sm font-medium text-[var(--ink-secondary)] mb-1.5">
                إلى الحلقة
              </label>
              <select
                value={transferCircleId}
                onChange={(e) => setTransferCircleId(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-hairline)]"
              >
                <option value="">اختر الحلقة الهدف...</option>
                {activeCircles
                  .filter((c) => c.id !== transferTarget.circle_id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>
            <label className="flex items-start gap-2.5 text-sm text-[var(--ink-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={moveHistory}
                onChange={(e) => setMoveHistory(e.target.checked)}
                className="mt-1"
              />
              <span>نقل سجل الحضور والنقاط والتقييمات السابقة مع الطالب إلى الحلقة الجديدة أيضاً</span>
            </label>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setTransferTarget(null)}
                className="px-4 py-2 text-sm rounded-lg border border-[var(--border-hairline)] cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={!transferCircleId || saving}
                onClick={handleTransfer}
                className="px-4 py-2 text-sm font-medium rounded-lg text-[var(--brand-ink)] bg-[var(--brand)] disabled:opacity-50 cursor-pointer"
              >
                تنفيذ النقل
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={!!deleteTarget}
        danger
        loading={saving}
        title="حذف الطالب"
        description={
          deleteTarget
            ? deleteImpact
              ? `سيتم حذف «${deleteTarget.full_name}» نهائياً مع السجلات التالية: ${deleteImpact.attendance_records} سجل حضور، ${deleteImpact.evaluations} تقييم، ${deleteImpact.point_transactions} عملية نقاط، ${deleteImpact.star_of_week} سجل نجم أسبوع.`
              : `حذف «${deleteTarget.full_name}» وجميع سجلاته نهائياً؟`
            : ''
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
