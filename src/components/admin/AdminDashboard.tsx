import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarCheck,
  ClipboardCheck,
  Coins,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  RefreshCw,
  Save,
  Settings,
  Star,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { ApiError, apiRequest } from '../../lib/api';
import {
  clearFailedQueue,
  flushPendingQueue,
  getFailedQueue,
  getPendingQueue,
  type FailedMutation,
} from '../../lib/syncQueue';
import { useLiveSync } from '../../lib/useLiveSync';
import { useRtlSwipe } from '../../lib/useRtlSwipe';
import type { AdminCircle, SessionRole, ThemeId } from '../../types';
import { PWAInstallButton } from '../ui/PWAInstallButton';
import { ThemeSwitcher } from '../ui/ThemeSwitcher';
import { AdminOverview } from './AdminOverview';
import { AttendanceManager } from './AttendanceManager';
import { CirclesManager } from './CirclesManager';
import { EvaluationsManager } from './EvaluationsManager';
import { PointsManager } from './PointsManager';
import { ReportsView } from './ReportsView';
import { SettingsManager } from './SettingsManager';
import { StarOfWeekManager } from './StarOfWeekManager';
import { StudentsManager } from './StudentsManager';

type MainSection = 'overview' | 'circles' | 'daily' | 'honor' | 'settings';
type CircleTab = 'daily' | 'students' | 'honor' | 'settings';
type CirclesSubTab = 'circles' | 'students';
type DailySubTab = 'attendance' | 'evaluations' | 'points';
type HonorSubTab = 'stars' | 'reports';

interface AdminDashboardProps {
  role: SessionRole;
  scopedCircleId: string | null;
  scopedCircleName: string | null;
  siteName: string;
  mosqueName: string;
  currentTheme: ThemeId;
  onThemeChange: (theme: ThemeId) => void;
  onLogout: () => void;
  onOpenCirclePublic: (shareToken: string) => void;
  onSettingsChanged: (theme: string, siteName: string, mosqueName?: string) => void;
}

/**
 * Simple circle-only settings panel for circle_admin.
 */
function ScopedCircleSettings({
  circle,
  onSaved,
  onOpenPublic,
}: {
  circle: AdminCircle;
  onSaved: () => void;
  onOpenPublic: (shareToken: string) => void;
}) {
  const [name, setName] = useState(circle.name);
  const [schedule, setSchedule] = useState(circle.schedule || '');
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setName(circle.name);
    setSchedule(circle.schedule || '');
  }, [circle.id, circle.name, circle.schedule]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('أدخل اسم الحلقة.');
      return;
    }
    setSaving(true);
    setError('');
    setSavedFlash(false);
    try {
      await apiRequest(
        `/api/admin/circles/${circle.id}`,
        { method: 'PUT', body: JSON.stringify({ name, schedule }) },
        true
      );
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 2000);
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر الحفظ.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 max-w-xl mx-auto animate-soft-in">
      <form onSubmit={handleSave} className="luxury-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={() => onOpenPublic(circle.share_token)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--brand-border)] bg-[var(--brand-soft)] text-[var(--brand)] cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>صفحة الأهالي</span>
          </button>
        </div>

        <div className="space-y-3.5">
          <div>
            <label className="block text-sm font-medium text-[var(--ink-secondary)] mb-1">
              اسم الحلقة
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[44px] px-3.5 text-sm rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--brand)]"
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
              className="w-full min-h-[44px] px-3.5 text-sm rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--brand)]"
            />
          </div>
        </div>

        {error && (
          <p className="text-xs font-medium text-[var(--danger)] bg-[var(--danger-bg)] border border-[var(--danger-border)] rounded-xl px-3.5 py-2">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-6 text-sm font-medium rounded-xl text-[var(--brand-ink)] bg-[var(--brand)] hover:bg-[var(--brand-hover)] disabled:opacity-60 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? '...' : savedFlash ? 'تم الحفظ' : 'حفظ'}</span>
        </button>
      </form>
    </div>
  );
}

export function AdminDashboard({
  role,
  scopedCircleId,
  scopedCircleName,
  siteName,
  mosqueName,
  currentTheme,
  onThemeChange,
  onLogout,
  onOpenCirclePublic,
  onSettingsChanged,
}: AdminDashboardProps) {
  const isCircleAdmin = role === 'circle_admin';

  // Super Admin nav (5 items)
  const navItems: Array<{ id: MainSection; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'الرئيسية', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'circles', label: 'الحلقات', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'daily', label: 'اليومي', icon: <CalendarCheck className="w-4 h-4" /> },
    { id: 'honor', label: 'التحفيز', icon: <Star className="w-4 h-4" /> },
    { id: 'settings', label: 'الإعدادات', icon: <Settings className="w-4 h-4" /> },
  ];

  // Simplified Single-Circle nav (4 direct items, starts straight on Daily!)
  const circleNavItems: Array<{ id: CircleTab; label: string; icon: React.ReactNode }> = [
    { id: 'daily', label: 'اليومي', icon: <CalendarCheck className="w-4 h-4" /> },
    { id: 'students', label: 'الطلاب', icon: <Users className="w-4 h-4" /> },
    { id: 'honor', label: 'التحفيز', icon: <Star className="w-4 h-4" /> },
    { id: 'settings', label: 'الإعدادات', icon: <Settings className="w-4 h-4" /> },
  ];

  const [section, setSection] = useState<MainSection>('overview');
  const [circleTab, setCircleTab] = useState<CircleTab>('daily');
  const [circlesSub, setCirclesSub] = useState<CirclesSubTab>('circles');
  const [dailySub, setDailySub] = useState<DailySubTab>('attendance');
  const [honorSub, setHonorSub] = useState<HonorSubTab>('stars');
  const [targetCircleId, setTargetCircleId] = useState<string | undefined>(
    scopedCircleId || undefined
  );
  const [circles, setCircles] = useState<AdminCircle[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [pendingCount, setPendingCount] = useState(() => getPendingQueue().length);
  const [failedWrites, setFailedWrites] = useState<FailedMutation[]>(() => getFailedQueue());

  const loadCircles = useCallback(async () => {
    try {
      const res = await apiRequest<{ circles: AdminCircle[] }>('/api/admin/circles', {}, true);
      setCircles(res.circles);
      if (isCircleAdmin && res.circles.length > 0) {
        setTargetCircleId(res.circles[0].id);
      }
    } catch {
      // handled by auth interceptor
    }
  }, [isCircleAdmin]);

  useEffect(() => {
    loadCircles();
  }, [loadCircles]);

  useEffect(() => {
    const onQueueChange = (ev: Event) => {
      const detail = (ev as CustomEvent<{ count?: number }>).detail;
      setPendingCount(typeof detail?.count === 'number' ? detail.count : getPendingQueue().length);
    };
    const onSyncError = () => {
      setFailedWrites(getFailedQueue());
    };
    const onOnline = () => {
      flushPendingQueue().catch(() => undefined);
    };
    window.addEventListener('halaqat:queue-change', onQueueChange);
    window.addEventListener('halaqat:sync-error', onSyncError);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('halaqat:queue-change', onQueueChange);
      window.removeEventListener('halaqat:sync-error', onSyncError);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  const { status: syncStatus } = useLiveSync({
    channel: 'admin',
    enabled: true,
    onSync: useCallback(
      (ev) => {
        if (ev.scope === 'circles' || ev.scope === 'students' || ev.scope === 'all') {
          loadCircles();
        }
        if (ev.scope === 'settings' && !isCircleAdmin) {
          apiRequest<{ settings: Record<string, string> }>('/api/admin/settings', {}, true)
            .then((res) => {
              onSettingsChanged(
                res.settings.theme || 'dark',
                res.settings.site_name || siteName,
                res.settings.mosque_name || mosqueName
              );
            })
            .catch(() => undefined);
        }
        window.dispatchEvent(new CustomEvent('halaqat:sync', { detail: ev }));
      },
      [loadCircles, onSettingsChanged, siteName, mosqueName, isCircleAdmin]
    ),
  });

  useEffect(() => {
    if (syncStatus === 'connected' && getPendingQueue().length > 0) {
      flushPendingQueue().catch(() => undefined);
    }
  }, [syncStatus]);

  const handleNavigate = useCallback(
    (tab: string, circleId?: string) => {
      if (circleId && !isCircleAdmin) setTargetCircleId(circleId);
      setDrawerOpen(false);
      switch (tab) {
        case 'overview':
          setSection('overview');
          break;
        case 'circles':
          setSection('circles');
          setCirclesSub('circles');
          break;
        case 'students':
          setSection('circles');
          setCirclesSub('students');
          setCircleTab('students');
          break;
        case 'attendance':
        case 'daily':
          setSection('daily');
          setDailySub('attendance');
          setCircleTab('daily');
          break;
        case 'evaluations':
          setSection('daily');
          setDailySub('evaluations');
          setCircleTab('daily');
          break;
        case 'points':
          setSection('daily');
          setDailySub('points');
          setCircleTab('daily');
          break;
        case 'stars':
        case 'honor':
          setSection('honor');
          setHonorSub('stars');
          setCircleTab('honor');
          break;
        case 'reports':
          setSection('honor');
          setHonorSub('reports');
          setCircleTab('honor');
          break;
        case 'settings':
          setSection('settings');
          setCircleTab('settings');
          break;
        default:
          setSection('overview');
      }
      window.scrollTo({ top: 0 });
    },
    [isCircleAdmin]
  );

  const activeCircles = circles.filter((c) => !c.is_archived);
  const selectedCircle = isCircleAdmin
    ? circles.find((c) => c.id === scopedCircleId) || circles[0]
    : activeCircles.find((c) => c.id === targetCircleId) || activeCircles[0];

  const circleTabOrder: CircleTab[] = ['daily', 'students', 'honor', 'settings'];
  const superSectionOrder: MainSection[] = ['overview', 'circles', 'daily', 'honor', 'settings'];

  const circleSwipeRef = useRtlSwipe<HTMLElement>({
    enabled: isCircleAdmin,
    onNext: () => {
      const idx = circleTabOrder.indexOf(circleTab);
      if (idx >= 0 && idx < circleTabOrder.length - 1) {
        setCircleTab(circleTabOrder[idx + 1]);
        window.scrollTo({ top: 0 });
      }
    },
    onPrev: () => {
      const idx = circleTabOrder.indexOf(circleTab);
      if (idx > 0) {
        setCircleTab(circleTabOrder[idx - 1]);
        window.scrollTo({ top: 0 });
      }
    },
  });

  const superSwipeRef = useRtlSwipe<HTMLElement>({
    enabled: !isCircleAdmin && !drawerOpen,
    onNext: () => {
      const idx = superSectionOrder.indexOf(section);
      if (idx >= 0 && idx < superSectionOrder.length - 1) {
        handleNavigate(superSectionOrder[idx + 1], selectedCircle?.id);
      }
    },
    onPrev: () => {
      const idx = superSectionOrder.indexOf(section);
      if (idx > 0) {
        handleNavigate(superSectionOrder[idx - 1], selectedCircle?.id);
      }
    },
  });

  const syncDot =
    pendingCount > 0 ? (
      <span
        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--gold-soft)] border border-[var(--gold-border)] text-[11px] font-semibold text-[var(--gold-ink)] tabular-nums"
        title="تعديلات بانتظار المزامنة عند عودة الاتصال"
      >
        <RefreshCw className="w-3.5 h-3.5" />
        <span>{pendingCount}</span>
      </span>
    ) : syncStatus === 'connected' ? (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--eval-excellent)]" title="متزامن">
        <Wifi className="w-3.5 h-3.5" />
      </span>
    ) : syncStatus === 'reconnecting' ? (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--gold)]" title="جارٍ المزامنة">
        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--danger)]" title="غير متصل">
        <WifiOff className="w-3.5 h-3.5" />
      </span>
    );

  const renderSubTabs = <T extends string>(
    items: Array<{ id: T; label: string; icon: React.ReactNode }>,
    current: T,
    onSelect: (id: T) => void
  ) => (
    <div className="mb-4 sm:mb-5 grid grid-flow-col auto-cols-fr sm:inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-hairline)] max-w-full no-print">
      {items.map((item) => {
        const active = current === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item.id)}
            className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-1.5 text-xs sm:text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              active
                ? 'bg-[var(--surface)] text-[var(--brand)] shadow-sm'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
            }`}
          >
            {item.icon}
            <span className="truncate">{item.label}</span>
          </button>
        );
      })}
    </div>
  );

  /* =========================================================================
     SINGLE-CIRCLE WORKSPACE (Ultra-clean, mobile-first, circle name on top)
     ========================================================================= */
  if (isCircleAdmin) {
    const circleTitle = selectedCircle?.name || scopedCircleName || 'الحلقة';

    return (
      <div className="min-h-screen flex flex-col bg-[var(--canvas)] bg-canvas-ornament">
        {/* Top Bar with Circle Name Prominently Centered/Right */}
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 bg-[var(--surface)] border-b border-[var(--border-hairline)] no-print">
          <div className="max-w-5xl mx-auto h-full flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-2.5 h-2.5 rounded-full bg-[var(--brand)] shrink-0" aria-hidden="true" />
              <h1 className="font-display text-xl sm:text-2xl font-bold text-[var(--ink)] truncate">
                {circleTitle}
              </h1>
            </div>

            {/* Desktop / iPad Inline Tabs */}
            <nav className="hidden md:flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-hairline)]">
              {circleNavItems.map((item) => {
                const active = circleTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setCircleTab(item.id);
                      window.scrollTo({ top: 0 });
                    }}
                    className={`min-h-[38px] inline-flex items-center gap-1.5 px-3.5 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[var(--surface)] text-[var(--brand)] shadow-sm'
                        : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="flex items-center gap-2 shrink-0">
              {syncDot}
              {selectedCircle && (
                <button
                  type="button"
                  onClick={() => onOpenCirclePublic(selectedCircle.share_token)}
                  title="صفحة الأهالي"
                  className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[var(--brand-border)] bg-[var(--brand-soft)] text-[var(--brand)] cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">الأهالي</span>
                </button>
              )}
              <ThemeSwitcher currentTheme={currentTheme} onSelectTheme={onThemeChange} compact />
              <button
                type="button"
                onClick={onLogout}
                title="خروج"
                aria-label="خروج"
                className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-[var(--danger)] hover:bg-[var(--danger-bg)] cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Compact Circle Stats Strip */}
        {selectedCircle && circleTab === 'daily' && (
          <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 pt-4 no-print">
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
              <div className="luxury-card rounded-xl px-3.5 py-2.5 flex items-center justify-between">
                <span className="text-[11px] sm:text-xs text-[var(--ink-muted)]">الطلاب</span>
                <span className="font-display text-lg sm:text-xl font-bold text-[var(--ink)] tabular-nums">
                  {selectedCircle.active_students ?? 0}
                </span>
              </div>
              <div className="luxury-card rounded-xl px-3.5 py-2.5 flex items-center justify-between">
                <span className="text-[11px] sm:text-xs text-[var(--ink-muted)]">الحضور</span>
                <span className="font-display text-lg sm:text-xl font-bold text-[var(--brand)] tabular-nums">
                  {selectedCircle.attendance_count ?? 0}
                </span>
              </div>
              <div className="luxury-card rounded-xl px-3.5 py-2.5 flex items-center justify-between">
                <span className="text-[11px] sm:text-xs text-[var(--ink-muted)]">النقاط</span>
                <span className="font-display text-lg sm:text-xl font-bold text-[var(--gold)] tabular-nums">
                  {(selectedCircle.total_points ?? 0).toLocaleString('en-US')}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Main Content Area */}
        <main ref={circleSwipeRef} className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 pt-4 pb-24 md:pb-10">
          {!selectedCircle ? (
            <div className="p-8 text-center text-sm text-[var(--ink-muted)]">جارٍ التحميل...</div>
          ) : (
            <>
              {circleTab === 'daily' && (
                <div>
                  {renderSubTabs<DailySubTab>(
                    [
                      { id: 'attendance', label: 'الحضور', icon: <CalendarCheck className="w-4 h-4" /> },
                      { id: 'evaluations', label: 'التقييم', icon: <ClipboardCheck className="w-4 h-4" /> },
                      { id: 'points', label: 'النقاط', icon: <Coins className="w-4 h-4" /> },
                    ],
                    dailySub,
                    setDailySub
                  )}
                  {dailySub === 'attendance' && (
                    <AttendanceManager
                      key={`at-${selectedCircle.id}`}
                      circles={[selectedCircle]}
                      initialCircleId={selectedCircle.id}
                    />
                  )}
                  {dailySub === 'evaluations' && (
                    <EvaluationsManager
                      key={`ev-${selectedCircle.id}`}
                      circles={[selectedCircle]}
                      initialCircleId={selectedCircle.id}
                    />
                  )}
                  {dailySub === 'points' && <PointsManager circles={[selectedCircle]} />}
                </div>
              )}

              {circleTab === 'students' && (
                <StudentsManager
                  key={`st-${selectedCircle.id}`}
                  circles={[selectedCircle]}
                  initialCircleId={selectedCircle.id}
                />
              )}

              {circleTab === 'honor' && (
                <div>
                  {renderSubTabs<HonorSubTab>(
                    [
                      { id: 'stars', label: 'نجم الأسبوع', icon: <Star className="w-4 h-4" /> },
                      { id: 'reports', label: 'التقارير', icon: <BarChart3 className="w-4 h-4" /> },
                    ],
                    honorSub,
                    setHonorSub
                  )}
                  {honorSub === 'stars' && (
                    <StarOfWeekManager circles={[selectedCircle]} mosqueName={mosqueName} />
                  )}
                  {honorSub === 'reports' && (
                    <ReportsView circles={[selectedCircle]} mosqueName={mosqueName} />
                  )}
                </div>
              )}

              {circleTab === 'settings' && (
                <ScopedCircleSettings
                  circle={selectedCircle}
                  onSaved={loadCircles}
                  onOpenPublic={onOpenCirclePublic}
                />
              )}
            </>
          )}
        </main>

        {/* Native-feeling Mobile Bottom Navigation Bar */}
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-[var(--surface)] border-t border-[var(--border-hairline)] grid grid-cols-4 no-print">
          {circleNavItems.map((item) => {
            const active = circleTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setCircleTab(item.id);
                  window.scrollTo({ top: 0 });
                }}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium cursor-pointer ${
                  active ? 'text-[var(--brand)] font-semibold' : 'text-[var(--ink-muted)]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    );
  }

  /* =========================================================================
     SUPER ADMIN WORKSPACE (All circles, passwords, global settings, backups)
     ========================================================================= */
  return (
    <div className="min-h-screen flex bg-[var(--canvas)] bg-canvas-ornament">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-60 shrink-0 bg-[var(--surface)] border-l border-[var(--border-hairline)] sticky top-0 h-screen no-print">
        <div className="px-5 h-16 flex items-center gap-3 border-b border-[var(--border-hairline)]">
          <img
            src="/src/assets/images/mosque_emblem_1798016809827.jpg"
            alt=""
            className="w-8 h-8 rounded-lg object-cover border border-[var(--gold-border)]"
          />
          <div className="min-w-0">
            <div className="font-display text-lg font-bold text-[var(--ink)] truncate leading-tight">
              {siteName}
            </div>
            <div className="text-[11px] text-[var(--gold)] font-medium truncate">
              الإدارة العامة
            </div>
          </div>
        </div>

        {activeCircles.length > 0 && (
          <div className="px-3 pt-3 pb-1">
            <select
              value={selectedCircle?.id || ''}
              onChange={(e) => setTargetCircleId(e.target.value)}
              aria-label="الحلقة النشطة"
              className="w-full min-h-[38px] px-3 text-xs font-medium rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-[var(--ink)] focus:outline-none focus:border-[var(--brand)]"
            >
              {activeCircles.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {navItems.map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id, selectedCircle?.id)}
                className={`w-full min-h-[42px] flex items-center gap-3 px-3.5 text-sm font-medium rounded-xl transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--brand)] text-[var(--brand-ink)] shadow-sm'
                    : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[var(--border-hairline)] space-y-1.5">
          {selectedCircle && (
            <button
              type="button"
              onClick={() => onOpenCirclePublic(selectedCircle.share_token)}
              className="w-full min-h-[38px] flex items-center gap-2 px-3 text-xs font-medium rounded-xl text-[var(--brand)] bg-[var(--brand-soft)] border border-[var(--brand-border)] hover:opacity-90 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>صفحة الأهالي</span>
            </button>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="w-full min-h-[38px] flex items-center gap-2 px-3 text-xs font-medium rounded-xl text-[var(--danger)] hover:bg-[var(--danger-bg)] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>خروج</span>
          </button>
        </div>
      </aside>

      {/* Mobile / Tablet Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-black/55"
          onClick={() => setDrawerOpen(false)}
        >
          <aside
            className="w-72 max-w-[85vw] h-full bg-[var(--surface)] border-l border-[var(--border-hairline)] flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 h-16 flex items-center justify-between border-b border-[var(--border-hairline)]">
              <span className="font-display text-xl font-bold text-[var(--ink)]">{siteName}</span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-2 rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {activeCircles.length > 0 && (
              <div className="px-3 pt-3">
                <select
                  value={selectedCircle?.id || ''}
                  onChange={(e) => setTargetCircleId(e.target.value)}
                  className="w-full min-h-[42px] px-3 text-xs font-medium rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-[var(--ink)]"
                >
                  {activeCircles.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {navItems.map((item) => {
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id, selectedCircle?.id)}
                    className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 text-sm font-medium rounded-xl cursor-pointer ${
                      active
                        ? 'bg-[var(--brand)] text-[var(--brand-ink)]'
                        : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)]'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-[var(--border-hairline)] space-y-1.5">
              {selectedCircle && (
                <button
                  type="button"
                  onClick={() => onOpenCirclePublic(selectedCircle.share_token)}
                  className="w-full min-h-[42px] flex items-center gap-2 px-3.5 text-xs font-medium rounded-xl text-[var(--brand)] bg-[var(--brand-soft)]"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>صفحة الأهالي</span>
                </button>
              )}
              <button
                type="button"
                onClick={onLogout}
                className="w-full min-h-[42px] flex items-center gap-2 px-3.5 text-xs font-medium rounded-xl text-[var(--danger)] hover:bg-[var(--danger-bg)]"
              >
                <LogOut className="w-4 h-4" />
                <span>خروج</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 bg-[var(--surface)] border-b border-[var(--border-hairline)] flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden min-w-[42px] min-h-[42px] inline-flex items-center justify-center rounded-lg text-[var(--ink)] hover:bg-[var(--surface-muted)] cursor-pointer"
              aria-label="القائمة"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="font-display text-xl sm:text-2xl font-bold text-[var(--ink)] truncate">
              {navItems.find((i) => i.id === section)?.label}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {syncDot}
            <PWAInstallButton compact className="hidden sm:inline-flex" />
            <ThemeSwitcher currentTheme={currentTheme} onSelectTheme={onThemeChange} compact />
          </div>
        </header>

        <main ref={superSwipeRef} className="flex-1 p-3.5 sm:p-6 max-w-6xl w-full mx-auto pb-24 lg:pb-10">
          {failedWrites.length > 0 && (
            <div className="mb-4 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--danger)]">
              <span>
                تعذر تأكيد حفظ {failedWrites.length} تعديل من جهاز آخر أو بسبب انتهاء الجلسة ({failedWrites[0].label}: {failedWrites[0].error}). يرجى مراجعة البيانات وإعادة الحفظ.
              </span>
              <button
                type="button"
                onClick={() => clearFailedQueue()}
                className="px-2.5 py-1 rounded-lg border border-[var(--danger-border)] bg-[var(--surface)] font-medium cursor-pointer"
              >
                إخفاء التنبيه
              </button>
            </div>
          )}
          {section === 'overview' && (
            <AdminOverview
              onNavigate={handleNavigate}
              onOpenCirclePublic={onOpenCirclePublic}
              onCirclesChanged={loadCircles}
            />
          )}

          {section === 'circles' && (
            <div>
              {renderSubTabs<CirclesSubTab>(
                [
                  { id: 'circles', label: 'الحلقات', icon: <BookOpen className="w-4 h-4" /> },
                  { id: 'students', label: 'الطلاب', icon: <Users className="w-4 h-4" /> },
                ],
                circlesSub,
                setCirclesSub
              )}
              {circlesSub === 'circles' && (
                <CirclesManager
                  onCirclesChanged={loadCircles}
                  onManageStudents={(cid) => {
                    setTargetCircleId(cid);
                    setCirclesSub('students');
                  }}
                  onOpenCirclePublic={onOpenCirclePublic}
                />
              )}
              {circlesSub === 'students' && (
                <StudentsManager
                  key={`st-${selectedCircle?.id || 'all'}`}
                  circles={circles}
                  initialCircleId={selectedCircle?.id}
                />
              )}
            </div>
          )}

          {section === 'daily' && (
            <div>
              {renderSubTabs<DailySubTab>(
                [
                  { id: 'attendance', label: 'الحضور', icon: <CalendarCheck className="w-4 h-4" /> },
                  { id: 'evaluations', label: 'التقييم', icon: <ClipboardCheck className="w-4 h-4" /> },
                  { id: 'points', label: 'النقاط', icon: <Coins className="w-4 h-4" /> },
                ],
                dailySub,
                setDailySub
              )}
              {dailySub === 'attendance' && (
                <AttendanceManager
                  key={`at-${selectedCircle?.id || ''}`}
                  circles={circles}
                  initialCircleId={selectedCircle?.id}
                />
              )}
              {dailySub === 'evaluations' && (
                <EvaluationsManager
                  key={`ev-${selectedCircle?.id || ''}`}
                  circles={circles}
                  initialCircleId={selectedCircle?.id}
                />
              )}
              {dailySub === 'points' && <PointsManager circles={circles} />}
            </div>
          )}

          {section === 'honor' && (
            <div>
              {renderSubTabs<HonorSubTab>(
                [
                  { id: 'stars', label: 'نجم الأسبوع', icon: <Star className="w-4 h-4" /> },
                  { id: 'reports', label: 'التقارير', icon: <BarChart3 className="w-4 h-4" /> },
                ],
                honorSub,
                setHonorSub
              )}
              {honorSub === 'stars' && (
                <StarOfWeekManager circles={circles} mosqueName={mosqueName} />
              )}
              {honorSub === 'reports' && (
                <ReportsView circles={circles} mosqueName={mosqueName} />
              )}
            </div>
          )}

          {section === 'settings' && (
            <SettingsManager
              onSettingsSaved={(theme, name, mosque) => onSettingsChanged(theme, name, mosque)}
            />
          )}
        </main>

        {/* Native-feeling Mobile Bottom Navigation Bar for Super Admin */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-[var(--surface)] border-t border-[var(--border-hairline)] grid grid-cols-5 no-print">
          {navItems.map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id, selectedCircle?.id)}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium cursor-pointer ${
                  active ? 'text-[var(--brand)] font-semibold' : 'text-[var(--ink-muted)]'
                }`}
              >
                {item.icon}
                <span className="truncate max-w-full px-0.5">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
