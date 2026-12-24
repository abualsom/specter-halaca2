import type { Response } from 'express';
import { bumpSyncVersion } from './db.ts';

export type SyncScope =
  | 'all'
  | 'circles'
  | 'students'
  | 'attendance'
  | 'evaluations'
  | 'points'
  | 'stars'
  | 'badges'
  | 'settings'
  | 'demo';

export interface SyncEventPayload {
  version: number;
  scope: SyncScope;
  circle_id?: string | null;
  action?: string;
  at: string;
}

interface SseClient {
  id: number;
  res: Response;
  channel: 'admin' | 'circle';
  circleId?: string;
}

let nextClientId = 1;
const clients = new Set<SseClient>();

function writeSse(res: Response, eventName: string, data: unknown): void {
  res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
}

export function registerSseClient(
  res: Response,
  channel: 'admin' | 'circle',
  initialVersion: number,
  circleId?: string
): () => void {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const client: SseClient = { id: nextClientId++, res, channel, circleId };
  clients.add(client);

  writeSse(res, 'connected', {
    version: initialVersion,
    channel,
    at: new Date().toISOString(),
  });

  const keepAlive = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      clearInterval(keepAlive);
      clients.delete(client);
    }
  }, 25000);

  return () => {
    clearInterval(keepAlive);
    clients.delete(client);
  };
}

export function broadcastSyncEvent(
  scope: SyncScope,
  circleId?: string | null,
  action?: string
): number {
  const version = bumpSyncVersion();
  const payload: SyncEventPayload = {
    version,
    scope,
    circle_id: circleId || null,
    action,
    at: new Date().toISOString(),
  };

  for (const client of clients) {
    try {
      if (client.channel === 'admin') {
        writeSse(client.res, 'sync', payload);
      } else if (client.channel === 'circle') {
        // Strict isolation: only push global settings/theme or events belonging to THIS circle!
        if (
          scope === 'settings' ||
          scope === 'demo' ||
          scope === 'all' ||
          (circleId && client.circleId === circleId)
        ) {
          const safePayload: SyncEventPayload = {
            version: payload.version,
            scope: payload.scope,
            circle_id: client.circleId,
            at: payload.at,
          };
          writeSse(client.res, 'sync', safePayload);
        }
      }
    } catch {
      clients.delete(client);
    }
  }

  return version;
}

export function getConnectedClientCount(): { admin: number; circle: number } {
  let admin = 0;
  let circle = 0;
  for (const c of clients) {
    if (c.channel === 'admin') admin++;
    else circle++;
  }
  return { admin, circle };
}
