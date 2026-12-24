import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Lock, X } from 'lucide-react';
import { ApiError, apiRequest } from '../../lib/api';
import type { SessionRole } from '../../types';

interface LoginResponsePayload {
  token: string;
  role: SessionRole;
  circle_id: string | null;
  circle_name: string | null;
  expires_at: number;
  timeout_minutes: number;
  is_default_password: boolean;
}

interface AdminLoginModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (payload: LoginResponsePayload) => void;
}

export function AdminLoginModal({ open, onClose, onSuccess }: AdminLoginModalProps) {
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setPassword('');
      setShowPw(false);
      setError('');
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = password.trim();
    if (!trimmed) {
      setError('أدخل كلمة المرور.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await apiRequest<LoginResponsePayload>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ password: trimmed }),
      });
      setPassword('');
      onSuccess({
        ...res,
        role: res.role === 'circle_admin' ? 'circle_admin' : 'super_admin',
        circle_id: res.circle_id || null,
        circle_name: res.circle_name || null,
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('كلمة المرور غير صحيحة.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-login-title"
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-[var(--surface)] border border-[var(--border-hairline)] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" />
            </div>
            <h2 id="admin-login-title" className="text-lg font-semibold text-[var(--ink)]">
              دخول
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="relative">
            <input
              ref={inputRef}
              id="admin-password-input"
              type={showPw ? 'text' : 'password'}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError('');
              }}
              autoComplete="current-password"
              className="w-full min-h-[46px] px-4 pl-11 text-base rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-[var(--ink)] focus:outline-none focus:border-[var(--brand)]"
              placeholder="كلمة المرور"
            />
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              className="absolute left-3 top-1/2 -translate-y-1/2 p-1 text-[var(--ink-muted)] cursor-pointer"
              aria-label={showPw ? 'إخفاء' : 'إظهار'}
            >
              {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {error && (
            <p className="text-xs font-medium text-[var(--danger)] bg-[var(--danger-bg)] border border-[var(--danger-border)] rounded-xl px-3 py-2 text-center">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-medium rounded-xl border border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 text-sm font-semibold rounded-xl text-[var(--brand-ink)] bg-[var(--brand)] hover:bg-[var(--brand-hover)] transition-colors disabled:opacity-60 cursor-pointer"
            >
              {submitting ? '...' : 'دخول'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
