import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, WifiOff } from 'lucide-react';
import { ApiError, apiRequest } from '../../lib/api';
import { useLiveSync } from '../../lib/useLiveSync';
import type {
  LeaderboardEntry,
  PublicCirclePortalResponse,
  PublicSettings,
  PublicStudentDetailResponse,
  SessionRole,
  ThemeId,
} from '../../types';
import { PWAInstallButton } from '../ui/PWAInstallButton';
import { ThemeSwitcher } from '../ui/ThemeSwitcher';
import { CirclePortalView } from './CirclePortalView';
import { StudentProfileView } from './StudentProfileView';

interface DirectLoginPayload {
  token: string;
  role: SessionRole;
  circle_id: string | null;
  circle_name: string | null;
}

interface PublicPortalProps {
  shareToken: string | null;
  currentTheme: ThemeId;
  onSelectLocalTheme: (theme: ThemeId) => void;
  onSecretTrigger: () => void;
  onDirectLoginSuccess?: (payload: DirectLoginPayload) => void;
  onSettingsLoaded?: (theme: ThemeId, siteName: string, mosqueName: string) => void;
  refreshKey?: number;
}

export function PublicPortal({
  shareToken,
  currentTheme,
  onSelectLocalTheme,
  onSecretTrigger,
  onDirectLoginSuccess,
  onSettingsLoaded,
  refreshKey = 0,
}: PublicPortalProps) {
  const [config, setConfig] = useState<PublicSettings | null>(null);
  const [portalData, setPortalData] = useState<PublicCirclePortalResponse | null>(null);
  const [invalidToken, setInvalidToken] = useState(false);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [studentDetail, setStudentDetail] = useState<PublicStudentDetailResponse | null>(null);

  const [leaderboardPeriod, setLeaderboardPeriod] = useState<'weekly' | 'monthly' | 'total'>('total');
  const [leaderboardEntries, setLeaderboardEntries] = useState<LeaderboardEntry[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [loading, setLoading] = useState(Boolean(shareToken));
  const [liveNonce, setLiveNonce] = useState(0);

  // Direct homepage password login state
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loginSubmitting, setLoginSubmitting] = useState(false);

  // Triple-tap secret trigger (for parent share-link pages)
  const tapTimesRef = useRef<number[]>([]);
  const handleTitleTap = useCallback(() => {
    const now = Date.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 750);
    recent.push(now);
    tapTimesRef.current = recent;
    if (recent.length >= 3) {
      tapTimesRef.current = [];
      onSecretTrigger();
    }
  }, [onSecretTrigger]);

  // Real-time SSE sync for this circle ONLY (zero cross-circle leakage)
  const { isOnline } = useLiveSync({
    channel: 'circle',
    shareToken,
    enabled: Boolean(shareToken),
    onSync: useCallback(() => {
      setLiveNonce((n) => n + 1);
    }, []),
  });

  // Load branding config ONLY when no shareToken
  useEffect(() => {
    if (shareToken) return;
    apiRequest<{ settings: PublicSettings }>('/api/public/config')
      .then((res) => {
        setConfig(res.settings);
        onSettingsLoaded?.(res.settings.theme, res.settings.site_name, res.settings.mosque_name);
      })
      .catch(() => {
        // non-blocking
      });
  }, [shareToken, onSettingsLoaded, refreshKey]);

  // Load isolated circle by share_token directly
  useEffect(() => {
    if (!shareToken) {
      setPortalData(null);
      setInvalidToken(false);
      setLoading(false);
      return;
    }

    let cancelled = false;
    if (!portalData) setLoading(true);
    setInvalidToken(false);
    apiRequest<PublicCirclePortalResponse>(`/api/public/h/${encodeURIComponent(shareToken)}`)
      .then((res) => {
        if (cancelled) return;
        setPortalData(res);
        setConfig(res.settings);
        onSettingsLoaded?.(res.settings.theme, res.settings.site_name, res.settings.mosque_name);
      })
      .catch(() => {
        if (cancelled) return;
        setPortalData(null);
        setInvalidToken(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [shareToken, onSettingsLoaded, refreshKey, liveNonce]);

  // Always load leaderboard on the single-page parent portal
  useEffect(() => {
    if (!shareToken) return;
    let cancelled = false;
    setLeaderboardLoading(true);
    apiRequest<{ entries: LeaderboardEntry[] }>(
      `/api/public/h/${encodeURIComponent(shareToken)}/leaderboard?period=${leaderboardPeriod}`
    )
      .then((res) => {
        if (!cancelled) setLeaderboardEntries(res.entries || []);
      })
      .catch(() => {
        if (!cancelled) setLeaderboardEntries([]);
      })
      .finally(() => {
        if (!cancelled) setLeaderboardLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [shareToken, leaderboardPeriod, refreshKey, liveNonce]);

  useEffect(() => {
    if (!shareToken || !selectedStudentId) {
      setStudentDetail(null);
      return;
    }
    let cancelled = false;
    apiRequest<PublicStudentDetailResponse>(
      `/api/public/h/${encodeURIComponent(shareToken)}/students/${encodeURIComponent(selectedStudentId)}`
    )
      .then((res) => {
        if (!cancelled) setStudentDetail(res);
      })
      .catch(() => {
        if (!cancelled) setSelectedStudentId(null);
      });
    return () => {
      cancelled = true;
    };
  }, [shareToken, selectedStudentId, refreshKey, liveNonce]);

  const handleDirectLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = loginPassword.trim();
    if (!trimmed) {
      setLoginError('أدخل كلمة المرور.');
      return;
    }
    setLoginSubmitting(true);
    setLoginError('');
    try {
      const res = await apiRequest<DirectLoginPayload>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ password: trimmed }),
      });
      setLoginPassword('');
      const payload: DirectLoginPayload = {
        token: res.token,
        role: res.role === 'circle_admin' ? 'circle_admin' : 'super_admin',
        circle_id: res.circle_id || null,
        circle_name: res.circle_name || null,
      };
      if (onDirectLoginSuccess) {
        onDirectLoginSuccess(payload);
      }
    } catch (err) {
      setLoginError(err instanceof ApiError ? err.message : 'كلمة المرور غير صحيحة.');
    } finally {
      setLoginSubmitting(false);
    }
  };

  const fallbackSettings: PublicSettings = config || {
    site_name: 'حلقات القرآن',
    mosque_name: 'مسجد الرضوان',
    logo_url: '/src/assets/images/mosque_emblem_1798016809827.jpg',
    welcome_title: '',
    welcome_subtitle: '',
    theme: 'dark',
    show_attendance_to_parents: true,
    show_recitation_to_parents: true,
    show_evaluations_to_parents: true,
    show_points_to_parents: true,
    show_leaderboard_to_parents: true,
    show_badges_to_parents: true,
    show_student_join_date: true,
  };

  // Root homepage (/): direct, minimal login right into circle or admin panel
  if (!shareToken || (!loading && invalidToken)) {
    return (
      <div className="min-h-screen flex flex-col bg-[var(--canvas)] bg-canvas-ornament">
        <header className="h-16 px-4 sm:px-8 flex items-center justify-end gap-2">
          <PWAInstallButton compact />
          <ThemeSwitcher currentTheme={currentTheme} onSelectTheme={onSelectLocalTheme} compact />
        </header>

        <main className="flex-1 flex items-center justify-center px-5 pb-16">
          <div className="w-full max-w-sm space-y-6 animate-soft-in">
            <div className="text-center space-y-2.5">
              <img
                src={fallbackSettings.logo_url || '/src/assets/images/mosque_emblem_1798016809827.jpg'}
                alt=""
                referrerPolicy="no-referrer"
                className="w-20 h-20 rounded-2xl object-cover mx-auto border border-[var(--gold-border)] shadow-[var(--shadow-plaque)]"
              />
              <h1 className="font-display text-4xl font-bold text-[var(--ink)] tracking-tight pt-1">
                {fallbackSettings.site_name}
              </h1>
              <div className="text-sm font-medium text-[var(--gold)]">
                {fallbackSettings.mosque_name}
              </div>
            </div>

            {invalidToken ? (
              <div className="luxury-card rounded-2xl p-6 text-center space-y-4">
                <p className="text-sm text-[var(--danger)]">الرابط غير متاح حالياً.</p>
                <a
                  href="/"
                  className="inline-flex items-center justify-center gap-2 w-full min-h-[44px] px-4 text-sm font-medium rounded-xl bg-[var(--brand)] text-[var(--brand-ink)] hover:bg-[var(--brand-hover)]"
                >
                  <span>العودة للرئيسية</span>
                </a>
              </div>
            ) : (
              <form
                onSubmit={handleDirectLogin}
                className="luxury-card rounded-2xl p-5 sm:p-6 space-y-4"
              >
                <div className="space-y-2">
                  <label
                    htmlFor="home-password-input"
                    className="flex items-center gap-2 text-sm font-medium text-[var(--ink-secondary)]"
                  >
                    <Lock className="w-4 h-4 text-[var(--gold)]" />
                    <span>كلمة المرور</span>
                  </label>
                  <div className="relative">
                    <input
                      id="home-password-input"
                      type={showPassword ? 'text' : 'password'}
                      value={loginPassword}
                      onChange={(e) => {
                        setLoginPassword(e.target.value);
                        if (loginError) setLoginError('');
                      }}
                      autoComplete="current-password"
                      autoFocus
                      placeholder="••••"
                      className="w-full min-h-[48px] px-4 pl-11 text-base rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-[var(--ink)] focus:outline-none focus:border-[var(--brand)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'إخفاء' : 'إظهار'}
                      className="absolute left-3 top-1/2 -translate-y-1/2 p-1 text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {loginError && (
                  <p className="text-xs font-medium text-[var(--danger)] bg-[var(--danger-bg)] border border-[var(--danger-border)] rounded-xl px-3 py-2 text-center">
                    {loginError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loginSubmitting}
                  className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 text-sm font-semibold rounded-xl text-[var(--brand-ink)] bg-[var(--brand)] hover:bg-[var(--brand-hover)] transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <span>{loginSubmitting ? 'جارٍ الدخول...' : 'دخول'}</span>
                  <ArrowLeft className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        </main>

        <footer className="py-5 text-center text-xs text-[var(--ink-muted)]">
          {fallbackSettings.site_name} · {fallbackSettings.mosque_name}
        </footer>
      </div>
    );
  }

  if (loading || !portalData) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--canvas)] text-sm text-[var(--ink-muted)]">
        جارٍ التحميل...
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--canvas)] bg-canvas-ornament">
      {!isOnline && (
        <div className="bg-[var(--warning-bg)] border-b border-[var(--warning-border)] text-[var(--warning-ink)] px-4 py-1.5 text-center text-xs font-medium flex items-center justify-center gap-2 no-print">
          <WifiOff className="w-3.5 h-3.5" />
          <span>غير متصل — آخر بيانات محفوظة</span>
        </div>
      )}

      {/* Single-page minimal header: NO navigation tabs */}
      <header className="sticky top-0 z-30 bg-[var(--surface)]/95 backdrop-blur-sm border-b border-[var(--border-hairline)] no-print">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 shrink-0 select-none min-w-0">
            <img
              src={portalData.settings.logo_url || '/src/assets/images/mosque_emblem_1798016809827.jpg'}
              alt=""
              referrerPolicy="no-referrer"
              onClick={handleTitleTap}
              className="w-9 h-9 rounded-xl object-cover shrink-0 border border-[var(--border-hairline)] cursor-pointer"
            />
            <button
              type="button"
              onClick={() => {
                handleTitleTap();
                if (selectedStudentId) setSelectedStudentId(null);
              }}
              className="text-right cursor-pointer focus:outline-none min-w-0"
            >
              <span className="block font-display text-xl sm:text-2xl font-bold text-[var(--ink)] whitespace-nowrap truncate max-w-[190px] sm:max-w-[320px] leading-tight">
                {portalData.circle.name}
              </span>
              <span className="block text-[11px] font-medium text-[var(--gold)] truncate leading-none">
                {portalData.settings.mosque_name}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact className="hidden sm:inline-flex" />
            <ThemeSwitcher currentTheme={currentTheme} onSelectTheme={onSelectLocalTheme} compact />
          </div>
        </div>
      </header>

      <main className="flex-1 pb-16 sm:pb-24">
        {selectedStudentId && studentDetail ? (
          <StudentProfileView
            data={studentDetail}
            onBack={() => setSelectedStudentId(null)}
          />
        ) : (
          <CirclePortalView
            data={portalData}
            leaderboardEntries={leaderboardEntries}
            leaderboardPeriod={leaderboardPeriod}
            leaderboardLoading={leaderboardLoading}
            onChangeLeaderboardPeriod={setLeaderboardPeriod}
            onSelectStudent={(id) => {
              setSelectedStudentId(id);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}
      </main>

      <footer className="border-t border-[var(--border-hairline)] bg-[var(--surface)] no-print">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
          <div className="flex items-center gap-2">
            <span className="font-display text-base font-bold text-[var(--ink)]">
              {portalData.settings.site_name}
            </span>
            <span aria-hidden="true">·</span>
            <span>{portalData.settings.mosque_name}</span>
          </div>
          <PWAInstallButton compact className="sm:hidden" />
        </div>
      </footer>
    </div>
  );
}
