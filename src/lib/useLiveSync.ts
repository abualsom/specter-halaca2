import { useEffect, useRef, useState } from 'react';
import { getAuthToken } from './api';

export interface LiveSyncEvent {
  version: number;
  scope: string;
  circle_id?: string | null;
  action?: string;
  at: string;
}

export type ConnectionState = 'connected' | 'reconnecting' | 'offline';

interface UseLiveSyncOptions {
  channel: 'admin' | 'circle';
  shareToken?: string | null;
  enabled?: boolean;
  onSync: (event: LiveSyncEvent) => void;
}

export function useLiveSync({
  channel,
  shareToken,
  enabled = true,
  onSync,
}: UseLiveSyncOptions): {
  status: ConnectionState;
  lastSyncedAt: string | null;
  isOnline: boolean;
} {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [status, setStatus] = useState<ConnectionState>(
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting'
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const onSyncRef = useRef(onSync);
  onSyncRef.current = onSync;

  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => {
      setIsOnline(false);
      setStatus('offline');
    };
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  useEffect(() => {
    if (!enabled || !isOnline) {
      if (!isOnline) setStatus('offline');
      return;
    }

    let url = '';
    if (channel === 'admin') {
      const token = getAuthToken();
      url = token
        ? `/api/events/stream?channel=admin&token=${encodeURIComponent(token)}`
        : '/api/events/stream?channel=admin';
    } else {
      if (!shareToken) return;
      url = `/api/events/stream?channel=circle&shareToken=${encodeURIComponent(shareToken)}`;
    }

    let es: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let attempt = 0;
    let closed = false;

    const connect = () => {
      if (closed) return;
      try {
        es = new EventSource(url);
      } catch {
        setStatus('reconnecting');
        return;
      }

      es.addEventListener('connected', (e) => {
        attempt = 0;
        setStatus('connected');
        try {
          const data = JSON.parse((e as MessageEvent).data) as { at?: string };
          if (data.at) setLastSyncedAt(data.at);
        } catch {
          // ignore
        }
      });

      es.addEventListener('sync', (e) => {
        try {
          const payload = JSON.parse((e as MessageEvent).data) as LiveSyncEvent;
          setLastSyncedAt(payload.at || new Date().toISOString());
          onSyncRef.current(payload);
        } catch {
          // ignore malformed payload
        }
      });

      es.onerror = () => {
        if (closed) return;
        es?.close();
        setStatus(navigator.onLine ? 'reconnecting' : 'offline');
        const delay = Math.min(1000 * Math.pow(1.6, attempt), 15000);
        attempt++;
        reconnectTimer = window.setTimeout(connect, delay);
      };
    };

    connect();

    // Reconcile state whenever user returns to tab/app
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        onSyncRef.current({
          version: 0,
          scope: 'all',
          at: new Date().toISOString(),
        });
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      closed = true;
      es?.close();
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [channel, shareToken, enabled, isOnline]);

  return { status, lastSyncedAt, isOnline };
}
