import React, { useCallback, useEffect, useState } from 'react';
import {
  ChevronDown,
  Database,
  Download,
  Eye,
  HardDriveDownload,
  KeyRound,
  Palette,
  Save,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  ApiError,
  apiRequest,
  downloadProtectedFile,
  uploadImageFile,
} from '../../lib/api';
import { formatArabicDate, formatBytes } from '../../lib/format';
import { useSyncRefresh } from '../../lib/syncQueue';
import type { AuditLogRow, BackupRow, ThemeId } from '../../types';
import { ConfirmModal } from '../ui/ConfirmModal';
import { PWAInstallButton } from '../ui/PWAInstallButton';
import { ThemeSwitcher } from '../ui/ThemeSwitcher';

interface SettingsManagerProps {
  onSettingsSaved: (theme: string, siteName: string, mosqueName?: string) => void;
}

type SettingsTab = 'identity' | 'parents' | 'security' | 'backups';

export function SettingsManager({ onSettingsSaved }: SettingsManagerProps) {
  const [tab, setTab] = useState<SettingsTab>('identity');
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [backups, setBackups] = useState<BackupRow[]>([]);
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const [error, setError] = useState('');
  const [health, setHealth] = useState<{
    storage_engine: string;
    is_shared_cloud_db: boolean;
    counts: Record<string, number>;
    latest_backup_at: string | null;
  } | null>(null);
  const [pendingRestore, setPendingRestore] = useState<{
    filename: string;
    data: Record<string, unknown>;
    incomingCircles: number;
    incomingStudents: number;
    incomingImages: number | null;
  } | null>(null);
  const [restoring, setRestoring] = useState(false);

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwMessage, setPwMessage] = useState('');
  const [pwError, setPwError] = useState('');

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [sRes, bRes, lRes, hRes] = await Promise.all([
        apiRequest<{ settings: Record<string, string> }>('/api/admin/settings', {}, true),
        apiRequest<{ backups: BackupRow[] }>('/api/admin/backups', {}, true),
        apiRequest<{ logs: AuditLogRow[] }>('/api/admin/audit-logs', {}, true),
        apiRequest<{
          storage_engine: string;
          is_shared_cloud_db: boolean;
          counts: Record<string, number>;
          latest_backup_at: string | null;
        }>('/api/admin/data-health', {}, true).catch(() => null),
      ]);
      setSettings(sRes.settings);
      setBackups(bRes.backups);
      setLogs(lRes.logs);
      if (hRes) setHealth(hRes);
    } catch (err) {
      if (!silent) {
        setError(err instanceof ApiError ? err.message : 'تعذر تحميل الإعدادات.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  useSyncRefresh(['settings'], () => loadAll(true));

  const setVal = (key: string, val: string) => {
    setSettings((prev) => ({ ...prev, [key]: val }));
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSavedFlash(false);
    try {
      const res = await apiRequest<{ settings: Record<string, string> }>(
        '/api/admin/settings',
        { method: 'PUT', body: JSON.stringify({ settings }) },
        true
      );
      setSettings(res.settings);
      onSettingsSaved(
        res.settings.theme || 'dark',
        res.settings.site_name || 'حلقات القرآن',
        res.settings.mosque_name || 'مسجد الرضوان'
      );
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 2000);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر حفظ الإعدادات.');
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (file: File) => {
    setUploadingLogo(true);
    setError('');
    try {
      const res = await uploadImageFile(file);
      setVal('logo_url', res.url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر رفع الشعار.');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError('');
    setPwMessage('');
    if (newPassword.length < 4) {
      setPwError('يجب أن تكون كلمة المرور الجديدة 4 أحرف على الأقل.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('كلمتا المرور غير متطابقتين.');
      return;
    }
    try {
      await apiRequest(
        '/api/admin/settings/password',
        {
          method: 'POST',
          body: JSON.stringify({
            current_password: currentPassword,
            new_password: newPassword,
          }),
        },
        true
      );
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwMessage('تم تغيير كلمة المرور وتأمينها بنجاح.');
      await loadAll();
    } catch (err) {
      setPwError(err instanceof ApiError ? err.message : 'تعذر تغيير كلمة المرور.');
    }
  };

  const handleCreateBackup = async () => {
    setError('');
    try {
      await apiRequest('/api/admin/backups', { method: 'POST' }, true);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر إنشاء النسخة الاحتياطية.');
    }
  };

  const handleRestoreFile = async (file: File) => {
    setError('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.circles) || !Array.isArray(parsed.students)) {
        setError('ملف النسخة الاحتياطية غير صالح.');
        return;
      }
      setPendingRestore({
        filename: file.name,
        data: parsed,
        incomingCircles: parsed.circles.length,
        incomingStudents: parsed.students.length,
        incomingImages: Array.isArray(parsed.stored_images) ? parsed.stored_images.length : null,
      });
    } catch {
      setError('ملف النسخة الاحتياطية غير صالح.');
    }
  };

  const confirmRestore = async () => {
    if (!pendingRestore) return;
    setRestoring(true);
    setError('');
    try {
      await apiRequest(
        '/api/admin/backups/restore',
        {
          method: 'POST',
          body: JSON.stringify({ data: pendingRestore.data, confirm_replace: true }),
        },
        true
      );
      setPendingRestore(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذرت استعادة النسخة الاحتياطية.');
    } finally {
      setRestoring(false);
    }
  };

  if (loading) {
    return <div className="p-8 text-sm text-[var(--ink-muted)]">جارٍ تحميل الإعدادات...</div>;
  }

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'identity', label: 'العامة', icon: <Palette className="w-4 h-4" /> },
    { id: 'parents', label: 'الأهالي', icon: <Eye className="w-4 h-4" /> },
    { id: 'security', label: 'الأمان', icon: <ShieldCheck className="w-4 h-4" /> },
    { id: 'backups', label: 'النسخ', icon: <Database className="w-4 h-4" /> },
  ];

  return (
    <div className="space-y-4 sm:space-y-5 animate-soft-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-hairline)]">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setError('');
              }}
              className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                tab === t.id
                  ? 'bg-[var(--surface)] text-[var(--brand)] shadow-sm'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
        <PWAInstallButton showInstalledState compact />
      </div>

      {error && (
        <div className="rounded-xl bg-[var(--danger-bg)] border border-[var(--danger-border)] px-4 py-2.5 text-sm text-[var(--danger)]">
          {error}
        </div>
      )}

      {/* TAB 1: Identity & 5 Themes */}
      {tab === 'identity' && (
        <form onSubmit={handleSaveSettings} className="rounded-2xl luxury-card p-6 space-y-6">
          <div className="flex flex-wrap items-center gap-4">
            <img
              src={settings.logo_url || '/src/assets/images/mosque_emblem_1798016809827.jpg'}
              alt="شعار المنصة"
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-2xl object-cover border border-[var(--gold-border)]"
            />
            <label className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] hover:bg-[var(--surface-muted)] text-[var(--ink)] cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{uploadingLogo ? 'جارٍ الرفع...' : 'تغيير شعار المسجد'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleLogoUpload(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-[var(--ink-secondary)] mb-1">
                اسم المنصة
              </label>
              <input
                type="text"
                value={settings.site_name || ''}
                onChange={(e) => setVal('site_name', e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[var(--ink-secondary)] mb-1">
                اسم المسجد
              </label>
              <input
                type="text"
                value={settings.mosque_name || ''}
                onChange={(e) => setVal('mosque_name', e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
          </div>

          {/* Theme Selector Dropdown (Never displays all 5 themes permanently) */}
          <div className="flex items-center justify-between gap-3 pt-3 border-t border-[var(--border-hairline)]">
            <span className="text-sm font-medium text-[var(--ink-secondary)]">الثيم</span>
            <ThemeSwitcher
              currentTheme={(settings.theme as ThemeId) || 'dark'}
              onSelectTheme={(t) => {
                setVal('theme', t);
                onSettingsSaved(
                  t,
                  settings.site_name || 'حلقات القرآن',
                  settings.mosque_name || 'مسجد الرضوان'
                );
              }}
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-medium rounded-xl text-[var(--brand-ink)] bg-[var(--brand)] hover:bg-[var(--brand-hover)] disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? '...' : savedFlash ? 'تم الحفظ' : 'حفظ'}</span>
            </button>
          </div>
        </form>
      )}

      {/* TAB 2: Parent Visibility & Rules */}
      {tab === 'parents' && (
        <form onSubmit={handleSaveSettings} className="rounded-2xl luxury-card p-6 space-y-6">
          <div>
            <h2 className="text-base font-semibold text-[var(--ink)]">العرض للأهالي</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-sm text-[var(--ink-secondary)]">
            {[
              { key: 'show_attendance_to_parents', label: 'إظهار الحضور والغياب' },
              { key: 'show_recitation_to_parents', label: 'إظهار حالة التسميع' },
              { key: 'show_evaluations_to_parents', label: 'إظهار التقييمات اليومية' },
              { key: 'show_points_to_parents', label: 'إظهار النقاط' },
              { key: 'show_leaderboard_to_parents', label: 'إظهار لوحة الصدارة' },
              { key: 'show_student_join_date', label: 'إظهار تاريخ انضمام الطالب' },
              { key: 'allow_negative_points', label: 'السماح بخصم النقاط' },
              { key: 'auto_backup_enabled', label: 'النسخ الاحتياطي التلقائي' },
            ].map((item) => (
              <label
                key={item.key}
                className="flex items-center gap-3 p-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] cursor-pointer hover:border-[var(--brand-border)] transition-colors"
              >
                <input
                  type="checkbox"
                  checked={settings[item.key] !== '0'}
                  onChange={(e) => setVal(item.key, e.target.checked ? '1' : '0')}
                  className="accent-[var(--brand)] w-4 h-4"
                />
                <span className="text-[var(--ink)]">{item.label}</span>
              </label>
            ))}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-medium rounded-xl text-[var(--brand-ink)] bg-[var(--brand)] hover:bg-[var(--brand-hover)] disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? '...' : savedFlash ? 'تم الحفظ' : 'حفظ'}</span>
            </button>
          </div>
        </form>
      )}

      {/* TAB 3: Security & Session Timeout */}
      {tab === 'security' && (
        <div className="space-y-5">
          <form onSubmit={handleChangePassword} className="rounded-2xl luxury-card p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-5 h-5 text-[var(--gold)]" />
              <h2 className="text-base font-semibold text-[var(--ink)]">كلمة مرور الإدارة</h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="كلمة المرور الحالية"
                className="px-3.5 py-2.5 text-sm rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)]"
              />
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="كلمة المرور الجديدة"
                className="px-3.5 py-2.5 text-sm rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)]"
              />
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="تأكيد كلمة المرور الجديدة"
                className="px-3.5 py-2.5 text-sm rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)]"
              />
            </div>
            {pwMessage && <p className="text-sm text-[var(--eval-excellent)]">{pwMessage}</p>}
            {pwError && <p className="text-sm text-[var(--danger)]">{pwError}</p>}
            <div className="flex justify-end">
              <button
                type="submit"
                className="px-5 py-2.5 text-sm font-medium rounded-xl text-[var(--brand-ink)] bg-[var(--brand)] hover:bg-[var(--brand-hover)] cursor-pointer"
              >
                تحديث كلمة المرور
              </button>
            </div>
          </form>

          <form onSubmit={handleSaveSettings} className="rounded-2xl luxury-card p-6 flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-xs w-full">
              <label className="block text-sm font-medium text-[var(--ink-secondary)] mb-1">
                مهلة انتهاء الجلسة (بالدقائق)
              </label>
              <input
                type="number"
                min={5}
                max={240}
                value={settings.session_timeout_minutes || '30'}
                onChange={(e) => setVal('session_timeout_minutes', e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] tabular-nums"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-xl text-[var(--brand-ink)] bg-[var(--brand)] hover:bg-[var(--brand-hover)] disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>حفظ المهلة</span>
            </button>
          </form>
        </div>
      )}

      {/* TAB 4: Backups & Audit Log */}
      {tab === 'backups' && (
        <div className="space-y-5">
          {health && (
            <div className="rounded-2xl border border-[var(--gold-border)] bg-[var(--surface)] px-5 py-4 space-y-2 text-xs">
              <div className="font-semibold text-[var(--ink)]">
                حالة قاعدة البيانات الحالية:{' '}
                <span className="text-[var(--gold)]">
                  {health.is_shared_cloud_db ? 'سحابية مشتركة' : 'محلية داخل الخادم (SQLite)'}
                </span>
              </div>
              {!health.is_shared_cloud_db && (
                <p className="text-[var(--ink-secondary)] leading-relaxed">
                  المعاينة والموقع المنشور لا يتشاركان ملف قاعدة البيانات المحلي تلقائياً. احرص على تنزيل نسخة احتياطية كاملة قبل أي نشر أو انتقال لقاعدة بيانات سحابية مشتركة.
                </p>
              )}
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[var(--ink-muted)] tabular-nums">
                <span>الحلقات: {health.counts.circles ?? 0}</span>
                <span>الطلاب: {health.counts.students ?? 0}</span>
                <span>الحضور: {health.counts.attendance_records ?? 0}</span>
                <span>التقييمات: {health.counts.evaluations ?? 0}</span>
                <span>النقاط: {health.counts.point_transactions ?? 0}</span>
                <span>الصور: {health.counts.stored_images ?? 0}</span>
              </div>
            </div>
          )}
          <div className="rounded-2xl luxury-card p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[var(--ink)]">النسخ الاحتياطية</h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCreateBackup}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl text-[var(--brand-ink)] bg-[var(--brand)] hover:bg-[var(--brand-hover)] cursor-pointer"
                >
                  <HardDriveDownload className="w-4 h-4" />
                  <span>نسخة الآن</span>
                </button>
                <button
                  type="button"
                  onClick={() => downloadProtectedFile('/api/admin/backups/export', 'quran-circles-backup.json')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--ink)] cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>تنزيل البيانات</span>
                </button>
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--ink)] cursor-pointer">
                  <Upload className="w-4 h-4" />
                  <span>استعادة ملف</span>
                  <input
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) handleRestoreFile(f);
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] rounded-xl">
              {backups.length === 0 ? (
                <div className="p-6 text-center text-xs text-[var(--ink-muted)]">
                  لا توجد نسخ محفوظة على الخادم بعد.
                </div>
              ) : (
                backups.map((b) => (
                  <div key={b.id} className="px-4 py-3 flex items-center justify-between gap-4 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-[var(--ink)] truncate">{b.filename}</div>
                      <div className="text-[var(--ink-muted)] mt-0.5 tabular-nums">
                        {formatArabicDate(b.created_at)} · {formatBytes(b.size_bytes)} ·{' '}
                        {b.trigger_type === 'manual' ? 'يدوية' : 'تلقائية'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => downloadProtectedFile(`/api/admin/backups/${b.id}/download`, b.filename)}
                      className="text-[var(--brand)] hover:underline cursor-pointer shrink-0"
                    >
                      تنزيل
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Collapsible Audit Log Dropdown (Closed by Default) */}
          <div className="rounded-2xl luxury-card overflow-hidden">
            <button
              type="button"
              onClick={() => setLogsOpen((o) => !o)}
              aria-expanded={logsOpen}
              className="w-full min-h-[48px] px-5 py-3 flex items-center justify-between gap-3 text-right hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
            >
              <span className="text-sm font-semibold text-[var(--ink)] flex items-center gap-2">
                <span>آخر العمليات</span>
                <span className="text-xs font-normal text-[var(--ink-muted)] tabular-nums">
                  ({logs.length})
                </span>
              </span>
              <ChevronDown
                className={`w-4 h-4 text-[var(--ink-muted)] transition-transform duration-200 ${
                  logsOpen ? 'rotate-180' : ''
                }`}
              />
            </button>
            {logsOpen && (
              <div className="border-t border-[var(--border-hairline)] max-h-72 overflow-y-auto divide-y divide-[var(--border-hairline)]">
                {logs.length === 0 ? (
                  <div className="py-6 text-center text-xs text-[var(--ink-muted)]">لا توجد سجلات.</div>
                ) : (
                  logs.map((l) => (
                    <div key={l.id} className="px-5 py-2.5 flex items-center justify-between gap-4 text-xs">
                      <span className="text-[var(--ink)]">{l.details}</span>
                      <span className="text-[var(--ink-muted)] whitespace-nowrap tabular-nums">
                        {new Date(l.created_at).toLocaleString('ar', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}
      <ConfirmModal
        open={!!pendingRestore}
        danger
        loading={restoring}
        title="تأكيد استعادة النسخة الاحتياطية"
        description={
          pendingRestore
            ? `سيتم حفظ نسخة احتياطية تلقائية قبل الاستعادة ثم استبدال البيانات الحالية بمحتوى «${pendingRestore.filename}» (${pendingRestore.incomingCircles} حلقة، ${pendingRestore.incomingStudents} طالب${pendingRestore.incomingImages !== null ? `، ${pendingRestore.incomingImages} صورة` : '، الصور الحالية محفوظة كما هي'}).`
            : ''
        }
        confirmLabel="تأكيد الاستعادة"
        onConfirm={confirmRestore}
        onCancel={() => setPendingRestore(null)}
      />
    </div>
  );
}
