import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { AdminLoginModal } from './components/public/AdminLoginModal';
import { PublicPortal } from './components/public/PublicPortal';
import { UpdateNoticeBanner } from './components/ui/UpdateNoticeBanner';
import { apiRequest, registerUnauthorizedHandler, setAuthToken } from './lib/api';
import { THEME_OPTIONS } from './lib/format';
import type { SessionInfo, SessionRole, ThemeId } from './types';

const AdminDashboard = lazy(() =>
  import('./components/admin/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);

const THEME_CACHE_KEY = 'halaqat_theme_pref';
const VALID_THEMES = new Set<ThemeId>(['dark', 'light', 'emerald', 'elegant', 'midnight']);

function readShareTokenFromUrl(): string | null {
  const pathMatch = window.location.pathname.match(/^\/h\/([A-Za-z0-9_-]+)\/?$/);
  if (pathMatch) return pathMatch[1];
  const params = new URLSearchParams(window.location.search);
  const c = params.get('c');
  if (c && c.trim().length >= 8) return c.trim();
  return null;
}

function normalizeTheme(val?: string | null): ThemeId {
  if (val && VALID_THEMES.has(val as ThemeId)) return val as ThemeId;
  return 'dark';
}

function hasLocalThemePref(): boolean {
  try {
    const cached = window.localStorage.getItem(THEME_CACHE_KEY);
    return Boolean(cached && VALID_THEMES.has(cached as ThemeId));
  } catch {
    return false;
  }
}

function readInitialTheme(): ThemeId {
  try {
    const cached = window.localStorage.getItem(THEME_CACHE_KEY);
    if (cached && VALID_THEMES.has(cached as ThemeId)) return cached as ThemeId;
  } catch {
    // ignore storage errors
  }
  return 'dark';
}

export default function App() {
  const [view, setView] = useState<'public' | 'admin'>('public');
  const [shareToken, setShareToken] = useState<string | null>(() => readShareTokenFromUrl());
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [siteName, setSiteName] = useState('حلقات القرآن');
  const [mosqueName, setMosqueName] = useState('مسجد الرضوان');
  const [currentTheme, setCurrentTheme] = useState<ThemeId>(() => readInitialTheme());
  const [refreshKey, setRefreshKey] = useState(0);

  const [sessionRole, setSessionRole] = useState<SessionRole>('super_admin');
  const [scopedCircleId, setScopedCircleId] = useState<string | null>(null);
  const [scopedCircleName, setScopedCircleName] = useState<string | null>(null);
  const userAuthActionRef = useRef(false);

  const applyTheme = useCallback(
    (themeInput: string, name?: string, mosque?: string, cacheLocally = true) => {
      const theme = normalizeTheme(themeInput);
      setCurrentTheme(theme);
      document.documentElement.setAttribute('data-theme', theme);
      const meta = THEME_OPTIONS.find((t) => t.id === theme);
      const themeColorMeta = document.querySelector('meta[name="theme-color"]');
      if (meta && themeColorMeta) {
        themeColorMeta.setAttribute('content', meta.themeColor);
      }
      if (cacheLocally) {
        try {
          window.localStorage.setItem(THEME_CACHE_KEY, theme);
        } catch {
          // ignore
        }
      }
      if (name) {
        setSiteName(name);
        document.title = `${name} — ${mosque || mosqueName}`;
      }
      if (mosque) setMosqueName(mosque);
    },
    [mosqueName]
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', currentTheme);
  }, [currentTheme]);

  const handleAdminThemeChange = useCallback(
    async (theme: ThemeId) => {
      applyTheme(theme, undefined, undefined, true);
      if (sessionRole !== 'super_admin') return;
      try {
        await apiRequest(
          '/api/admin/settings',
          { method: 'PUT', body: JSON.stringify({ settings: { theme } }) },
          true
        );
      } catch {
        // non-blocking
      }
    },
    [applyTheme, sessionRole]
  );

  const handleLocalThemeChange = useCallback(
    (theme: ThemeId) => {
      applyTheme(theme, undefined, undefined, true);
    },
    [applyTheme]
  );

  useEffect(() => {
    const onPopState = () => {
      setShareToken(readShareTokenFromUrl());
      setView('public');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateToToken = useCallback((token: string) => {
    window.history.pushState({}, '', `/h/${encodeURIComponent(token)}`);
    setShareToken(token);
    setView('public');
    setRefreshKey((k) => k + 1);
    window.scrollTo({ top: 0 });
  }, []);

  const handleLogout = useCallback(async () => {
    userAuthActionRef.current = true;
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' }, true);
    } catch {
      // ignore
    }
    setAuthToken(null);
    setSessionRole('super_admin');
    setScopedCircleId(null);
    setScopedCircleName(null);
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    setShareToken(null);
    setView('public');
    setRefreshKey((k) => k + 1);
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      setAuthToken(null);
      setScopedCircleId(null);
      setScopedCircleName(null);
      setView('public');
      if (readShareTokenFromUrl()) {
        setLoginModalOpen(true);
      }
    });
    return () => registerUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    if (shareToken) return;
    apiRequest<{ settings: { theme: ThemeId; site_name: string; mosque_name: string } }>(
      '/api/public/config'
    )
      .then((res) => {
        if (hasLocalThemePref()) {
          if (res.settings.site_name) {
            setSiteName(res.settings.site_name);
            document.title = `${res.settings.site_name} — ${res.settings.mosque_name || mosqueName}`;
          }
          if (res.settings.mosque_name) setMosqueName(res.settings.mosque_name);
        } else {
          applyTheme(res.settings.theme, res.settings.site_name, res.settings.mosque_name, true);
        }
      })
      .catch(() => {
        // keep cached theme
      });
  }, [shareToken, applyTheme, mosqueName]);

  // Auto-resume persistent HttpOnly session across browser/app restarts
  useEffect(() => {
    let cancelled = false;
    apiRequest<SessionInfo>('/api/auth/session')
      .then((session) => {
        if (cancelled || userAuthActionRef.current || !session.authenticated) return;
        setSessionRole(session.role || 'super_admin');
        setScopedCircleId(session.circle_id || null);
        setScopedCircleName(session.circle_name || null);
        if (!readShareTokenFromUrl()) {
          setView('admin');
        }
      })
      .catch(() => {
        // no active session — stay on homepage login
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLoginSuccess = useCallback(
    (payload: {
      token: string;
      role: SessionRole;
      circle_id: string | null;
      circle_name: string | null;
    }) => {
      userAuthActionRef.current = true;
      setAuthToken(payload.token);
      const role: SessionRole = payload.role === 'circle_admin' ? 'circle_admin' : 'super_admin';
      setSessionRole(role);
      setScopedCircleId(role === 'circle_admin' ? payload.circle_id || null : null);
      setScopedCircleName(role === 'circle_admin' ? payload.circle_name || null : null);
      setLoginModalOpen(false);
      setView('admin');
      window.scrollTo({ top: 0 });
    },
    []
  );

  if (view === 'admin') {
    return (
      <>
        <Suspense
          fallback={
            <div className="min-h-screen flex items-center justify-center bg-[var(--canvas)] text-sm text-[var(--ink-muted)]">
              جارٍ التحميل...
            </div>
          }
        >
          <AdminDashboard
            key={sessionRole === 'circle_admin' ? `circle-${scopedCircleId}` : 'super-admin'}
            role={sessionRole}
            scopedCircleId={scopedCircleId}
            scopedCircleName={scopedCircleName}
            siteName={siteName}
            mosqueName={mosqueName}
            currentTheme={currentTheme}
            onThemeChange={handleAdminThemeChange}
            onLogout={handleLogout}
            onOpenCirclePublic={navigateToToken}
            onSettingsChanged={(theme, name, mosque) => applyTheme(theme, name, mosque, true)}
          />
        </Suspense>
        <UpdateNoticeBanner />
      </>
    );
  }

  return (
    <>
      <PublicPortal
        shareToken={shareToken}
        currentTheme={currentTheme}
        onSelectLocalTheme={handleLocalThemeChange}
        refreshKey={refreshKey}
        onSecretTrigger={() => setLoginModalOpen(true)}
        onDirectLoginSuccess={handleLoginSuccess}
        onSettingsLoaded={(theme, name, mosque) => {
          if (hasLocalThemePref()) {
            if (name) {
              setSiteName(name);
              document.title = `${name} — ${mosque || mosqueName}`;
            }
            if (mosque) setMosqueName(mosque);
          } else {
            applyTheme(theme, name, mosque, true);
          }
        }}
      />
      <AdminLoginModal
        open={loginModalOpen}
        onClose={() => setLoginModalOpen(false)}
        onSuccess={handleLoginSuccess}
      />
      <UpdateNoticeBanner />
    </>
  );
}
