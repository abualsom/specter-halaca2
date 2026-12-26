import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Eye, EyeOff, Star, Trash2, Upload } from 'lucide-react';
import { ApiError, apiRequest, uploadImageFile } from '../../lib/api';
import { formatArabicDate, getCurrentWeekRange } from '../../lib/format';
import { renderShareableHonorCard } from '../../lib/photoEnhancer';
import { ENCOURAGEMENT_PRESETS, pickRandomStarTemplate } from '../../lib/starTemplates';
import { useSyncRefresh } from '../../lib/syncQueue';
import type { AdminCircle, AdminStudent, StarDesignTemplate, StarRecord } from '../../types';
import { ConfirmModal } from '../ui/ConfirmModal';
import { StarPlaque } from '../ui/StarPlaque';

interface StarOfWeekManagerProps {
  circles: AdminCircle[];
  mosqueName: string;
}

export function StarOfWeekManager({ circles, mosqueName }: StarOfWeekManagerProps) {
  const activeCircles = circles.filter((c) => !c.is_archived);
  const weekDef = getCurrentWeekRange();

  const [circleId, setCircleId] = useState(activeCircles[0]?.id || '');
  const [students, setStudents] = useState<AdminStudent[]>([]);
  const [studentId, setStudentId] = useState('');
  const [stars, setStars] = useState<StarRecord[]>([]);

  const [weekLabel, setWeekLabel] = useState(weekDef.label);
  const [encouragement, setEncouragement] = useState(ENCOURAGEMENT_PRESETS[0]);
  // Automatically chosen at random — NO manual design picker shown
  const [designTemplate, setDesignTemplate] = useState<StarDesignTemplate>(() =>
    pickRandomStarTemplate()
  );
  const pickedForCircleRef = useRef<string>('');
  const [showPhoto, setShowPhoto] = useState(true);

  const [photoUrl, setPhotoUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState(false);

  const [publishing, setPublishing] = useState(false);
  const [publishedFlash, setPublishedFlash] = useState(false);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<StarRecord | null>(null);

  const loadCircleData = useCallback(async () => {
    if (!circleId) return;
    const [stuRes, starRes] = await Promise.all([
      apiRequest<{ students: AdminStudent[] }>(
        `/api/admin/students?circleId=${encodeURIComponent(circleId)}&status=active`,
        {},
        true
      ),
      apiRequest<{ stars: StarRecord[] }>(
        `/api/admin/stars?circleId=${encodeURIComponent(circleId)}`,
        {},
        true
      ),
    ]);
    setStudents(stuRes.students);
    setStars(starRes.stars);

    // Pick a fresh random template once per circle load (preferring one different from the latest star)
    if (pickedForCircleRef.current !== circleId) {
      pickedForCircleRef.current = circleId;
      const lastTemplate = starRes.stars[0]?.design_template || null;
      setDesignTemplate(pickRandomStarTemplate(lastTemplate));
    }

    if (stuRes.students.length > 0 && !stuRes.students.some((s) => s.id === studentId)) {
      const first = stuRes.students[0];
      setStudentId(first.id);
      setPhotoUrl(first.photo_url || '');
    }
  }, [circleId, studentId]);

  useEffect(() => {
    loadCircleData();
  }, [loadCircleData]);

  useSyncRefresh(['stars', 'students', 'circles'], () => {
    loadCircleData();
  });

  const handleStudentChange = (id: string) => {
    setStudentId(id);
    const stu = students.find((s) => s.id === id);
    setPhotoUrl(stu?.photo_url || '');
    setUploadSuccess(false);
    setError('');
  };

  const handleUploadNewPhoto = async (file: File) => {
    setUploadingPhoto(true);
    setUploadProgress(0);
    setUploadSuccess(false);
    setError('');
    try {
      const res = await uploadImageFile(file, (pct) => setUploadProgress(pct));
      setPhotoUrl(res.url);
      setUploadSuccess(true);
      setTimeout(() => setUploadSuccess(false), 2500);
    } catch (err) {
      // Previous photoUrl is intentionally preserved untouched on any failure
      setError(err instanceof ApiError ? err.message : 'تعذر رفع الصورة، يرجى المحاولة مرة أخرى.');
    } finally {
      setUploadingPhoto(false);
      setUploadProgress(null);
    }
  };

  const handleDownloadCard = async () => {
    const student = students.find((s) => s.id === studentId);
    const circle = activeCircles.find((c) => c.id === circleId);
    if (!student || !circle) return;

    const cardDataUrl = await renderShareableHonorCard({
      portraitDataUrl: photoUrl || student.photo_url,
      studentName: student.full_name,
      circleName: circle.name,
      weekLabel,
      encouragement,
      mosqueName,
      designTemplate,
      showPhoto,
    });
    const a = document.createElement('a');
    a.href = cardDataUrl;
    a.download = `نجم-الأسبوع-${student.full_name}.png`;
    a.click();
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!circleId || !studentId || !weekLabel.trim()) {
      setError('يرجى تحديد الطالب وتسمية الأسبوع.');
      return;
    }

    setPublishing(true);
    setError('');
    setPublishedFlash(false);
    const chosenTemplate = designTemplate;
    try {
      await apiRequest(
        '/api/admin/stars',
        {
          method: 'POST',
          body: JSON.stringify({
            circle_id: circleId,
            student_id: studentId,
            week_label: weekLabel,
            week_start_date: weekDef.start,
            week_end_date: weekDef.end,
            photo_url: photoUrl,
            enhanced_photo_url: '',
            encouragement,
            design_template: chosenTemplate,
            show_photo: showPhoto ? 1 : 0,
          }),
        },
        true
      );

      setPublishedFlash(true);
      setTimeout(() => setPublishedFlash(false), 2000);
      // Roll a fresh random design for the NEXT star created (saved star stays permanent!)
      setDesignTemplate(pickRandomStarTemplate(chosenTemplate));
      await loadCircleData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر نشر نجم الأسبوع.');
    } finally {
      setPublishing(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setError('');
    try {
      await apiRequest(`/api/admin/stars/${deleteTarget.id}`, { method: 'DELETE' }, true);
      setDeleteTarget(null);
      await loadCircleData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر حذف نجم الأسبوع.');
    }
  };

  const selectedStudent = students.find((s) => s.id === studentId);
  const selectedCircle = activeCircles.find((c) => c.id === circleId);

  return (
    <div className="space-y-6">
      <form onSubmit={handlePublish} className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Ultra-Simple Automatic Creation Form (NO design picker!) */}
        <div className="lg:col-span-7 luxury-card p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {activeCircles.length > 1 && (
              <div>
                <label className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                  الحلقة
                </label>
                <select
                  value={circleId}
                  onChange={(e) => setCircleId(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 text-sm rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)]"
                >
                  {activeCircles.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className={activeCircles.length > 1 ? '' : 'sm:col-span-1'}>
              <label className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                الطالب
              </label>
              <select
                value={studentId}
                onChange={(e) => handleStudentChange(e.target.value)}
                className="w-full min-h-[44px] px-3.5 text-sm rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)]"
              >
                {students.length === 0 && <option value="">لا يوجد طلاب نشطون</option>}
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--ink-secondary)] mb-1.5">
                عنوان الأسبوع
              </label>
              <input
                type="text"
                value={weekLabel}
                onChange={(e) => setWeekLabel(e.target.value)}
                placeholder="مثال: الأسبوع الأول"
                className="w-full min-h-[44px] px-3.5 text-sm rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)]"
              />
            </div>
          </div>

          {/* Photo Upload + Show/Hide Toggle */}
          <div className="pt-3 border-t border-[var(--border-hairline)] flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 text-sm font-medium rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] hover:bg-[var(--surface-muted)] cursor-pointer transition-colors">
              <Upload className="w-4 h-4 text-[var(--brand)]" />
              <span>
                {uploadingPhoto
                  ? uploadProgress !== null
                    ? `جارٍ الرفع ${uploadProgress}%`
                    : 'جارٍ الرفع...'
                  : uploadSuccess
                  ? 'تم حفظ الصورة'
                  : 'رفع صورة'}
              </span>
              <input
                type="file"
                accept="image/*,.heic,.heif,.webp,.jpg,.jpeg,.png,.gif,.bmp"
                className="hidden"
                disabled={uploadingPhoto}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadNewPhoto(f);
                  e.currentTarget.value = '';
                }}
              />
            </label>

            <button
              type="button"
              onClick={() => setShowPhoto((v) => !v)}
              className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-4 text-sm font-medium rounded-xl border transition-colors cursor-pointer ${
                showPhoto
                  ? 'bg-[var(--brand-soft)] text-[var(--brand)] border-[var(--brand-border)]'
                  : 'bg-[var(--surface-muted)] text-[var(--ink-secondary)] border-[var(--border-hairline)]'
              }`}
            >
              {showPhoto ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
              <span>{showPhoto ? 'إظهار الصورة' : 'إخفاء الصورة'}</span>
            </button>
          </div>

          {/* Encouragement Message */}
          <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-[var(--ink-secondary)]">
                عبارة التكريم
              </label>
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) setEncouragement(e.target.value);
                }}
                aria-label="عبارات جاهزة"
                className="min-h-[32px] px-2.5 text-xs rounded-lg bg-[var(--surface-muted)] border border-[var(--border-hairline)] text-[var(--ink-secondary)] max-w-[160px]"
              >
                <option value="">عبارات جاهزة</option>
                {ENCOURAGEMENT_PRESETS.map((preset) => (
                  <option key={preset} value={preset}>
                    {preset}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              value={encouragement}
              onChange={(e) => setEncouragement(e.target.value)}
              rows={2}
              placeholder="اكتب عبارة تشجيعية..."
              className="w-full px-3.5 py-2 text-sm rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)]"
            />
          </div>

          {error && (
            <div className="rounded-xl bg-[var(--danger-bg)] border border-[var(--danger-border)] px-4 py-2.5 text-sm text-[var(--danger)]">
              {error}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-1">
            {selectedStudent && (
              <button
                type="button"
                onClick={handleDownloadCard}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 text-sm font-medium rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-muted)] cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>تحميل</span>
              </button>
            )}
            <button
              type="submit"
              disabled={publishing || uploadingPhoto || !studentId}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-6 text-sm font-semibold rounded-xl text-[var(--brand-ink)] bg-[var(--brand)] hover:bg-[var(--brand-hover)] disabled:opacity-50 cursor-pointer"
            >
              <Star className="w-4 h-4" />
              <span>{publishing ? '...' : publishedFlash ? 'تم النشر' : 'نشر'}</span>
            </button>
          </div>
        </div>

        {/* Live Certificate Preview (auto-randomized per creation, persisted on publish) */}
        <div className="lg:col-span-5 lg:sticky lg:top-20">
          <StarPlaque
            star={{
              id: 'preview',
              student_id: studentId || 'preview',
              student_name: selectedStudent?.full_name || 'اسم الطالب',
              circle_name: selectedCircle?.name || 'الحلقة',
              week_label: weekLabel || 'الأسبوع الحالي',
              week_start_date: weekDef.start,
              week_end_date: weekDef.end,
              photo_url: photoUrl,
              enhanced_photo_url: '',
              encouragement,
              design_template: designTemplate,
              show_photo: showPhoto ? 1 : 0,
            }}
          />
        </div>
      </form>

      {/* Active Current Star Summary Only (Past Stars Archive Removed) */}
      {(() => {
        const currentStar = stars.find((s) => s.is_current === 1);
        if (!currentStar) return null;
        return (
          <div className="luxury-card rounded-2xl p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[var(--ink)] flex items-center gap-2 flex-wrap">
                <Star className="w-4 h-4 shrink-0 text-[var(--gold)] fill-[var(--gold)]" />
                <span>{currentStar.student_name}</span>
                <span className="text-xs text-[var(--brand)] font-medium">· النجم الحالي</span>
              </div>
              <div className="text-xs text-[var(--ink-muted)] mt-0.5 leading-relaxed">
                {currentStar.week_label} · {formatArabicDate(currentStar.week_start_date)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDeleteTarget(currentStar)}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[var(--ink-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-bg)] cursor-pointer shrink-0"
              title="حذف النجم الحالي"
              aria-label="حذف النجم الحالي"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        );
      })()}

      <ConfirmModal
        open={!!deleteTarget}
        danger
        title="حذف نجم الأسبوع"
        description={`هل أنت متأكد من حذف تكريم «${deleteTarget?.student_name || ''}»؟`}
        confirmLabel="حذف"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
