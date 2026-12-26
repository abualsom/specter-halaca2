import { useEffect, useRef } from 'react';
import { apiRequest, isNetworkError } from './api';

export interface QueuedMutation {
  id: string;
  path: string;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body: string;
  createdAt: string;
  label: string;
}

export interface FailedMutation extends QueuedMutation {
  error: string;
  status: number;
  failedAt: string;
}

const QUEUE_KEY = 'halaqat_pending_sync_queue_v1';
const FAILED_QUEUE_KEY = 'halaqat_failed_sync_queue_v1';

export function getPendingQueue(): QueuedMutation[] {
  try {
    const raw = window.localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getFailedQueue(): FailedMutation[] {
  try {
    const raw = window.localStorage.getItem(FAILED_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function savePendingQueue(items: QueuedMutation[]): void {
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(QUEUE_KEY);
    } else {
      window.localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
    }
    window.dispatchEvent(new CustomEvent('halaqat:queue-change', { detail: { count: items.length } }));
  } catch {
    // ignore storage errors
  }
}

function saveFailedQueue(items: FailedMutation[]): void {
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(FAILED_QUEUE_KEY);
    } else {
      window.localStorage.setItem(FAILED_QUEUE_KEY, JSON.stringify(items));
    }
    window.dispatchEvent(new CustomEvent('halaqat:sync-error', { detail: { count: items.length, items } }));
  } catch {
    // ignore storage errors
  }
}

export function clearFailedQueue(): void {
  saveFailedQueue([]);
}

export function enqueuePendingMutation(item: Omit<QueuedMutation, 'createdAt'>): void {
  const existing = getPendingQueue().filter((x) => x.id !== item.id);
  existing.push({ ...item, createdAt: new Date().toISOString() });
  savePendingQueue(existing);
}

let flushing = false;

export async function flushPendingQueue(): Promise<{ flushed: number; remaining: number; failed: number }> {
  if (flushing || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return { flushed: 0, remaining: getPendingQueue().length, failed: getFailedQueue().length };
  }
  const items = getPendingQueue();
  if (items.length === 0) return { flushed: 0, remaining: 0, failed: getFailedQueue().length };

  flushing = true;
  let flushed = 0;
  const remaining: QueuedMutation[] = [];
  const newlyFailed: FailedMutation[] = [];

  try {
    for (const item of items) {
      try {
        await apiRequest(
          item.path,
          {
            method: item.method,
            body: item.body,
          },
          true
        );
        flushed += 1;
      } catch (err) {
        if (isNetworkError(err)) {
          remaining.push(item);
        } else {
          // NEVER silently drop failed writes: keep record and notify the user explicitly
          const status = typeof (err as { status?: unknown })?.status === 'number' ? (err as { status: number }).status : 0;
          const message = err instanceof Error ? err.message : 'تعذر تأكيد الحفظ على الخادم.';
          newlyFailed.push({
            ...item,
            error: message,
            status,
            failedAt: new Date().toISOString(),
          });
        }
      }
    }
    savePendingQueue(remaining);
    if (newlyFailed.length > 0) {
      const existingFailed = getFailedQueue().filter((f) => !newlyFailed.some((n) => n.id === f.id));
      saveFailedQueue([...existingFailed, ...newlyFailed]);
    }
    if (flushed > 0) {
      window.dispatchEvent(new CustomEvent('halaqat:sync', { detail: { scope: 'all', flushed } }));
    }
    return { flushed, remaining: remaining.length, failed: getFailedQueue().length };
  } finally {
    flushing = false;
  }
}

/**
 * Listens for live cross-device SSE sync events dispatched by AdminDashboard
 * and triggers a fresh server refetch whenever matching scopes change.
 */
export function useSyncRefresh(scopes: string[], callback: () => void): void {
  const cbRef = useRef(callback);
  cbRef.current = callback;
  const scopesKey = scopes.join(',');

  useEffect(() => {
    const allowed = new Set([...scopesKey.split(','), 'all', 'demo']);
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<{ scope?: string }>).detail;
      const scope = detail?.scope || 'all';
      if (allowed.has(scope)) {
        cbRef.current();
      }
    };
    window.addEventListener('halaqat:sync', handler);
    return () => window.removeEventListener('halaqat:sync', handler);
  }, [scopesKey]);
}
