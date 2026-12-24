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

const QUEUE_KEY = 'halaqat_pending_sync_queue_v1';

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

export function enqueuePendingMutation(item: Omit<QueuedMutation, 'createdAt'>): void {
  const existing = getPendingQueue().filter((x) => x.id !== item.id);
  existing.push({ ...item, createdAt: new Date().toISOString() });
  savePendingQueue(existing);
}

let flushing = false;

export async function flushPendingQueue(): Promise<{ flushed: number; remaining: number }> {
  if (flushing || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return { flushed: 0, remaining: getPendingQueue().length };
  }
  const items = getPendingQueue();
  if (items.length === 0) return { flushed: 0, remaining: 0 };

  flushing = true;
  let flushed = 0;
  const remaining: QueuedMutation[] = [];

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
        }
        // Non-network server conflicts (e.g. 409/400) are dropped from silent retry to prevent corrupting newer data
      }
    }
    savePendingQueue(remaining);
    if (flushed > 0) {
      window.dispatchEvent(new CustomEvent('halaqat:sync', { detail: { scope: 'all', flushed } }));
    }
    return { flushed, remaining: remaining.length };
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
