import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { extractSessionToken, lookupActiveSession } from './server/auth.ts';
import { db, getStoredImage, getSyncVersion, initDatabase } from './server/db.ts';
import { registerSseClient } from './server/events.ts';
import { adminRouter, authRouter, isValidUploadFilename, resolveUploadPath } from './server/routes/admin.ts';
import { publicRouter } from './server/routes/public.ts';

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

initDatabase();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Security response headers (iframe-friendly, no X-Frame-Options)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// JSON body parsing — safe limits per upload/restore endpoint
app.use('/api/admin/upload/raw', (_req, _res, next) => next());
app.use('/api/admin/upload/init', express.json({ limit: '1mb' }));
app.use('/api/admin/upload/chunk', express.json({ limit: '4mb' }));
app.use('/api/admin/upload/complete', express.json({ limit: '1mb' }));
app.post('/api/admin/upload', express.json({ limit: '70mb' }));
app.use('/api/admin/backups/restore', express.json({ limit: '50mb' }));
app.use(express.json({ limit: '4mb' }));

function normalizeHost(raw: string, proto?: string): string {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return '';
  if (cleaned.endsWith(':443') && (!proto || proto === 'https')) return cleaned.slice(0, -4);
  if (cleaned.endsWith(':80') && (!proto || proto === 'http')) return cleaned.slice(0, -3);
  return cleaned;
}

// Reject cross-origin state-changing requests on API routes (proxy-safe host matching)
app.use('/api', (req, res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const origin = req.headers.origin;
    if (origin) {
      try {
        const parsedOrigin = new URL(origin);
        const originProto = parsedOrigin.protocol.replace(':', '').toLowerCase();
        const originHost = normalizeHost(parsedOrigin.host, originProto);
        const candidateHosts = new Set<string>();
        const fwdProto = (req.headers['x-forwarded-proto'] || '').toString().split(',')[0].trim().toLowerCase() || originProto;
        const fwdHostHeader = (req.headers['x-forwarded-host'] || '').toString();
        for (const h of fwdHostHeader.split(',')) {
          const norm = normalizeHost(h, fwdProto);
          if (norm) candidateHosts.add(norm);
        }
        const rawHost = (req.headers.host || '').toString();
        for (const h of rawHost.split(',')) {
          const norm = normalizeHost(h, fwdProto);
          if (norm) candidateHosts.add(norm);
        }
        if (candidateHosts.size > 0 && !candidateHosts.has(originHost)) {
          res.status(403).json({ error: 'طلب غير مسموح به من هذا المصدر.' });
          return;
        }
      } catch {
        res.status(403).json({ error: 'مصدر الطلب غير صالح.' });
        return;
      }
    }
  }
  next();
});

// Confined safe uploads static handler (disk cache + permanent SQLite BLOB fallback with lazy restore)
app.get('/uploads/:filename', (req, res) => {
  const filename = String(req.params.filename || '');
  if (!isValidUploadFilename(filename)) {
    res.status(404).end();
    return;
  }
  const ext = path.extname(filename).toLowerCase();
  const mimeMap: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.bmp': 'image/bmp',
  };
  const resolved = resolveUploadPath(filename);
  if (resolved) {
    try {
      const stat = fs.statSync(resolved);
      if (stat.size > 0) {
        res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream');
        res.setHeader('Content-Length', String(stat.size));
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.sendFile(resolved);
        return;
      }
    } catch {
      // Fall through to SQLite BLOB fallback
    }
  }
  const stored = getStoredImage(filename);
  if (!stored || !stored.data || stored.data.byteLength === 0) {
    res.status(404).end();
    return;
  }
  const buf = Buffer.from(stored.data);
  // Lazily restore disk cache safely so future requests hit disk fast
  try {
    const uploadsDir = path.resolve(process.cwd(), 'data', 'uploads');
    fs.mkdirSync(uploadsDir, { recursive: true });
    const target = path.resolve(uploadsDir, path.basename(filename));
    if (target.startsWith(uploadsDir + path.sep)) {
      const tmp = path.resolve(uploadsDir, `.restore-${Date.now()}-${Math.random().toString(36).slice(2)}.tmp`);
      if (tmp.startsWith(uploadsDir + path.sep)) {
        fs.writeFileSync(tmp, buf);
        fs.renameSync(tmp, target);
      }
    }
  } catch {
    // Non-fatal: still serving directly from SQLite BLOB
  }
  res.setHeader('Content-Type', stored.mime || mimeMap[ext] || 'application/octet-stream');
  res.setHeader('Content-Length', String(buf.length));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.send(buf);
});

// Real-time Server-Sent Events (SSE) stream for live cross-device synchronization
app.get('/api/events/stream', (req, res) => {
  const channel = String(req.query.channel || '');

  if (channel === 'admin') {
    const rawToken =
      (typeof req.query.token === 'string' && req.query.token.trim()) ||
      extractSessionToken(req) ||
      '';
    if (!rawToken) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const session = lookupActiveSession(rawToken);
    if (!session) {
      res.status(401).json({ error: 'Session expired' });
      return;
    }
    // Circle admins receive strictly their own circle's events ONLY
    if (session.role === 'circle_admin' && session.circle_id) {
      const unregister = registerSseClient(res, 'circle', getSyncVersion(), session.circle_id);
      req.on('close', unregister);
      return;
    }
    const unregister = registerSseClient(res, 'admin', getSyncVersion());
    req.on('close', unregister);
    return;
  }

  if (channel === 'circle') {
    const shareToken = typeof req.query.shareToken === 'string' ? req.query.shareToken.trim() : '';
    if (!shareToken || shareToken.length < 8) {
      res.status(404).json({ error: 'Invalid circle token' });
      return;
    }
    const circle = db
      .prepare('SELECT id FROM circles WHERE share_token = ? AND share_enabled = 1 AND is_archived = 0')
      .get(shareToken) as { id: string } | undefined;
    if (!circle) {
      res.status(404).json({ error: 'Circle not found' });
      return;
    }
    const unregister = registerSseClient(res, 'circle', getSyncVersion(), circle.id);
    req.on('close', unregister);
    return;
  }

  res.status(400).json({ error: 'Invalid channel' });
});

// Serve PWA service worker & manifest with fresh validation headers
app.get(['/sw.js', '/manifest.webmanifest'], (req, res, next) => {
  res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  if (req.path === '/manifest.webmanifest') {
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  }
  const publicFile = path.resolve(process.cwd(), 'public', req.path.slice(1));
  if (fs.existsSync(publicFile)) {
    res.sendFile(publicFile);
    return;
  }
  next();
});

// API routers
app.use('/api/public', publicRouter);
app.use('/api/auth', authRouter);
app.use('/api/admin', adminRouter);

// Fallback 404 for unknown API paths
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'المسار غير موجود.' });
});

async function start(): Promise<void> {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  // Error handler (never leak stack traces)
  app.use((err: Error & { status?: number; type?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[server error]', err.message);
    if (!res.headersSent) {
      if (err.type === 'entity.too.large' || err.status === 413) {
        res.status(413).json({ error: 'حجم الطلب أكبر من الحد المسموح به.' });
        return;
      }
      if (err.type === 'entity.parse.failed' || err.status === 400) {
        res.status(400).json({ error: 'تنسيق البيانات المرسلة غير صالح.' });
        return;
      }
      res.status(500).json({ error: 'حدث خطأ غير متوقع في الخادم.' });
    }
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
