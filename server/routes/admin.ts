import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import {
  checkLoginRateLimit,
  clearLoginAttempts,
  clearSessionCookie,
  createAdminSession,
  extractBearerToken,
  getClientKey,
  getScopedCircleId,
  getSessionTimeoutMs,
  isCircleAdmin,
  recordFailedLogin,
  requireAdmin,
  requireSuperAdmin,
  revokeAllOtherSessions,
  revokeAdminSession,
  revokeCircleSessions,
  setSessionCookie,
} from '../auth.ts';
import {
  ALLOWED_THEMES,
  BACKUPS_DIR,
  RATING_SCORES,
  STAR_DESIGN_TEMPLATES,
  UPLOADS_DIR,
  clearDemoData,
  createBackupSnapshot,
  db,
  exportFullBackupData,
  generateId,
  generateShareToken,
  getAllSettingsMap,
  getDataHealthSummary,
  getDemoCounts,
  getMonthStartISO,
  getSetting,
  getSyncVersion,
  getWeekStartISO,
  hashPassword,
  logAudit,
  normalizeDigits,
  saveStoredImage,
  seedDemoData,
  setSetting,
  todayISO,
  verifyPassword,
} from '../db.ts';
import { broadcastSyncEvent, type SyncScope } from '../events.ts';

export const authRouter = Router();
export const adminRouter = Router();

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_FILE_RE = /^[a-f0-9-]+\.(png|jpg|jpeg|webp|gif|bmp)$/i;
const VALID_STAR_TEMPLATES = new Set<string>(STAR_DESIGN_TEMPLATES);

function pickRandomServerStarTemplate(exclude?: string | null): string {
  const pool = STAR_DESIGN_TEMPLATES.filter((t) => t !== exclude);
  const source = pool.length > 0 ? pool : STAR_DESIGN_TEMPLATES;
  return source[Math.floor(Math.random() * source.length)];
}

function safeStarTemplate(val: unknown, exclude?: string | null): string {
  if (typeof val === 'string' && VALID_STAR_TEMPLATES.has(val.trim())) {
    return val.trim();
  }
  return pickRandomServerStarTemplate(exclude);
}

function isValidDate(val: unknown): val is string {
  return typeof val === 'string' && DATE_RE.test(val) && !Number.isNaN(Date.parse(`${val}T00:00:00Z`));
}

function safeStr(val: unknown, maxLen = 500): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function safePhotoUrl(val: unknown): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed) return '';
  // Allow only our confined local uploads or bundled src/assets paths
  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/src/assets/images/')) {
    return trimmed.slice(0, 300);
  }
  return '';
}

function detectImageExtension(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  // WEBP: RIFF....WEBP
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  // GIF: GIF87a or GIF89a
  const gifSig = buf.toString('ascii', 0, 6);
  if (gifSig === 'GIF87a' || gifSig === 'GIF89a') {
    return { ext: 'gif', mime: 'image/gif' };
  }
  // BMP: BM
  if (buf[0] === 0x42 && buf[1] === 0x4d) {
    return { ext: 'bmp', mime: 'image/bmp' };
  }
  return null;
}

function maybeAutoBackup(): void {
  if (getSetting('auto_backup_enabled', '1') !== '1') return;
  try {
    const last = db
      .prepare('SELECT created_at FROM backups ORDER BY created_at DESC LIMIT 1')
      .get() as { created_at: string } | undefined;
    const twelveHoursMs = 12 * 60 * 60 * 1000;
    if (!last || Date.now() - Date.parse(last.created_at) > twelveHoursMs) {
      createBackupSnapshot('auto');
    }
  } catch {
    // Non-fatal
  }
}

/* =========================================================================
   AUTH ROUTES (/api/auth/*)
   ========================================================================= */

authRouter.post('/login', (req, res) => {
  const clientKey = getClientKey(req);
  const rate = checkLoginRateLimit(clientKey);
  if (!rate.allowed) {
    res.status(429).json({
      error: `تم تجاوز عدد المحاولات المسموح بها. يرجى الانتظار ${rate.retryAfterSec} ثانية والمحاولة مجدداً.`,
    });
    return;
  }

  const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
  if (!password || password.length > 200) {
    recordFailedLogin(clientKey);
    res.status(400).json({ error: 'أدخل كلمة المرور.' });
    return;
  }

  // 1. Check Super Admin password first (existing password stays 100% unchanged!)
  const superHash = getSetting('admin_password_hash', '');
  if (verifyPassword(password, superHash)) {
    clearLoginAttempts(clientKey);
    const session = createAdminSession('super_admin', null);
    setSessionCookie(req, res, session.token);
    logAudit('login', 'auth', 'super_admin', 'تسجيل دخول إلى لوحة الإدارة العامة');
    maybeAutoBackup();

    res.json({
      token: session.token,
      role: 'super_admin',
      circle_id: null,
      circle_name: null,
      expires_at: session.expiresAt,
      timeout_minutes: session.timeoutMinutes,
      is_default_password: getSetting('is_default_password', '0') === '1',
    });
    return;
  }

  // 2. Check independent Circle Admin passwords (accepts Arabic/Indic, Persian, and English digits)
  const normalizedPassword = normalizeDigits(password);
  const candidates = db
    .prepare(
      `SELECT id, name, admin_password_hash
       FROM circles
       WHERE is_archived = 0 AND admin_password_enabled = 1 AND admin_password_hash IS NOT NULL AND admin_password_hash != ''`
    )
    .all() as Array<{ id: string; name: string; admin_password_hash: string }>;

  let matchedCircle: { id: string; name: string } | null = null;
  for (const c of candidates) {
    if (
      verifyPassword(normalizedPassword, c.admin_password_hash) ||
      (normalizedPassword !== password && verifyPassword(password, c.admin_password_hash))
    ) {
      matchedCircle = { id: c.id, name: c.name };
      break;
    }
  }

  if (matchedCircle) {
    clearLoginAttempts(clientKey);
    const session = createAdminSession('circle_admin', matchedCircle.id);
    setSessionCookie(req, res, session.token);
    logAudit('login', 'circle_auth', matchedCircle.id, `دخول مسؤول الحلقة: ${matchedCircle.name}`);

    res.json({
      token: session.token,
      role: 'circle_admin',
      circle_id: matchedCircle.id,
      circle_name: matchedCircle.name,
      expires_at: session.expiresAt,
      timeout_minutes: session.timeoutMinutes,
      is_default_password: false,
    });
    return;
  }

  recordFailedLogin(clientKey);
  res.status(401).json({ error: 'كلمة المرور غير صحيحة.' });
});

authRouter.post('/logout', (req, res) => {
  const token = extractBearerToken(req);
  if (token) {
    revokeAdminSession(token);
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

authRouter.get('/session', requireAdmin, (_req, res) => {
  const role = res.locals.sessionRole === 'circle_admin' ? 'circle_admin' : 'super_admin';
  const circleId = res.locals.sessionCircleId || null;
  let circleName: string | null = null;
  if (role === 'circle_admin' && circleId) {
    const row = db.prepare('SELECT name FROM circles WHERE id = ?').get(circleId) as
      | { name: string }
      | undefined;
    circleName = row?.name || null;
  }
  res.json({
    authenticated: true,
    role,
    circle_id: circleId,
    circle_name: circleName,
    expires_at: res.locals.sessionExpiresAt,
    timeout_minutes: Math.round(getSessionTimeoutMs() / 60000),
    is_default_password: role === 'super_admin' && getSetting('is_default_password', '0') === '1',
  });
});

/* =========================================================================
   PROTECTED ADMIN ROUTES (/api/admin/*)
   ========================================================================= */

adminRouter.use(requireAdmin);

// Ironclad server-side RBAC enforcement for circle_admin sessions (zero client bypass possible!)
adminRouter.use((req, res, next) => {
  if (!isCircleAdmin(res)) {
    next();
    return;
  }
  const ownCircleId = getScopedCircleId(res);
  if (!ownCircleId) {
    res.status(403).json({ error: 'جلسة الحلقة غير صالحة.' });
    return;
  }

  const p = req.path;
  const m = req.method;

  // 1. Explicitly block all super-admin-only routes
  const superOnly =
    p.startsWith('/demo') ||
    p.startsWith('/backups') ||
    p.startsWith('/audit-logs') ||
    p === '/data-health' ||
    p === '/settings/password' ||
    p === '/settings' ||
    (p === '/circles' && m === 'POST') ||
    (/^\/circles\/[^/]+$/.test(p) && m === 'DELETE') ||
    /^\/circles\/[^/]+\/impact$/.test(p) ||
    /^\/circles\/[^/]+\/password$/.test(p) ||
    /^\/circles\/[^/]+\/share-token/.test(p) ||
    /^\/students\/[^/]+\/transfer$/.test(p);

  if (superOnly) {
    res.status(403).json({
      error: 'هذه الصلاحية مخصصة للمشرف العام فقط.',
      code: 'FORBIDDEN_ROLE',
    });
    return;
  }

  // 2. Enforce BOTH circle_id AND circleId scoping on query params
  for (const key of ['circle_id', 'circleId']) {
    if (req.query[key] && String(req.query[key]) !== ownCircleId) {
      res.status(403).json({
        error: 'لا يمكنك الوصول إلى بيانات حلقات أخرى.',
        code: 'FORBIDDEN_CIRCLE',
      });
      return;
    }
    req.query[key] = ownCircleId;
  }

  // 3. Enforce circle_id/circleId scoping on request body
  if (req.body && typeof req.body === 'object') {
    for (const key of ['circle_id', 'circleId']) {
      if (req.body[key] && String(req.body[key]) !== ownCircleId) {
        res.status(403).json({
          error: 'لا يمكنك تعديل بيانات حلقات أخرى.',
          code: 'FORBIDDEN_CIRCLE',
        });
        return;
      }
    }
    if (
      (p === '/students' || p === '/attendance' || p === '/evaluations' || p === '/points' || p === '/stars') &&
      m === 'POST'
    ) {
      req.body.circle_id = ownCircleId;
    }

    // Verify single student_id belongs to own circle
    const bodySid =
      (typeof req.body.student_id === 'string' && req.body.student_id.trim()) ||
      (typeof req.body.studentId === 'string' && req.body.studentId.trim()) ||
      '';
    if (bodySid) {
      const st = db
        .prepare('SELECT circle_id FROM students WHERE id = ?')
        .get(bodySid) as { circle_id: string } | undefined;
      if (st && st.circle_id !== ownCircleId) {
        res.status(403).json({ error: 'هذا الطالب ينتمي إلى حلقة أخرى.', code: 'FORBIDDEN_CIRCLE' });
        return;
      }
    }

    // Verify bulk records/entries student IDs belong to own circle
    const batch = Array.isArray(req.body.records)
      ? req.body.records
      : Array.isArray(req.body.entries)
        ? req.body.entries
        : null;
    if (batch && batch.length > 0) {
      const checkStmt = db.prepare('SELECT circle_id FROM students WHERE id = ?');
      for (const item of batch) {
        const sid = item && typeof item.student_id === 'string' ? item.student_id.trim() : '';
        if (!sid) continue;
        const row = checkStmt.get(sid) as { circle_id: string } | undefined;
        if (row && row.circle_id !== ownCircleId) {
          res.status(403).json({ error: 'لا يمكنك تعديل بيانات طلاب حلقات أخرى.', code: 'FORBIDDEN_CIRCLE' });
          return;
        }
      }
    }
  }

  // 4. Verify :id resource ownership
  const circleMatch = p.match(/^\/circles\/([^/]+)$/);
  if (circleMatch && circleMatch[1] !== ownCircleId) {
    res.status(403).json({ error: 'غير مصرح لك بالوصول إلى هذه الحلقة.', code: 'FORBIDDEN_CIRCLE' });
    return;
  }
  const studentMatch = p.match(/^\/students\/([^/]+)$/);
  if (studentMatch) {
    const row = db.prepare('SELECT circle_id FROM students WHERE id = ?').get(studentMatch[1]) as
      | { circle_id: string }
      | undefined;
    if (row && row.circle_id !== ownCircleId) {
      res.status(403).json({ error: 'غير مصرح لك بالوصول إلى هذا الطالب.', code: 'FORBIDDEN_CIRCLE' });
      return;
    }
  }
  const voidMatch = p.match(/^\/points\/([^/]+)\/void$/);
  if (voidMatch) {
    const row = db.prepare('SELECT circle_id FROM point_transactions WHERE id = ?').get(voidMatch[1]) as
      | { circle_id: string }
      | undefined;
    if (row && row.circle_id !== ownCircleId) {
      res.status(403).json({ error: 'غير مصرح لك بتعديل نقاط حلقة أخرى.', code: 'FORBIDDEN_CIRCLE' });
      return;
    }
  }
  const starMatch = p.match(/^\/stars\/([^/]+)$/);
  if (starMatch) {
    const row = db.prepare('SELECT circle_id FROM star_of_week WHERE id = ?').get(starMatch[1]) as
      | { circle_id: string }
      | undefined;
    if (row && row.circle_id !== ownCircleId) {
      res.status(403).json({ error: 'غير مصرح لك بحذف نجوم حلقة أخرى.', code: 'FORBIDDEN_CIRCLE' });
      return;
    }
  }

  // Also check query student_id / studentId on GET requests
  for (const key of ['student_id', 'studentId']) {
    if (typeof req.query[key] === 'string' && String(req.query[key]).trim() && String(req.query[key]) !== 'all') {
      const row = db
        .prepare('SELECT circle_id FROM students WHERE id = ?')
        .get(String(req.query[key]).trim()) as { circle_id: string } | undefined;
      if (row && row.circle_id !== ownCircleId) {
        res.status(403).json({ error: 'غير مصرح لك بالوصول إلى سجل هذا الطالب.', code: 'FORBIDDEN_CIRCLE' });
        return;
      }
    }
  }

  next();
});

// Automatically broadcast live real-time SSE sync events to all connected devices after every successful mutation
adminRouter.use((req, res, next) => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    next();
    return;
  }
  const origPath = req.path;
  if (origPath.startsWith('/upload') || origPath === '/backups') {
    next();
    return;
  }
  res.on('finish', () => {
    if (res.statusCode >= 200 && res.statusCode < 300) {
      let scope: SyncScope = 'all';
      if (origPath.startsWith('/circles')) scope = 'circles';
      else if (origPath.startsWith('/students')) scope = 'students';
      else if (origPath.startsWith('/attendance')) scope = 'attendance';
      else if (origPath.startsWith('/evaluations')) scope = 'evaluations';
      else if (origPath.startsWith('/points')) scope = 'points';
      else if (origPath.startsWith('/stars')) scope = 'stars';
      else if (origPath.startsWith('/settings')) scope = 'settings';
      else if (origPath.startsWith('/demo')) scope = 'demo';

      const circleId =
        (typeof res.locals.syncCircleId === 'string' && res.locals.syncCircleId) ||
        (typeof req.body?.circle_id === 'string' && req.body.circle_id) ||
        (typeof req.query?.circle_id === 'string' && req.query.circle_id) ||
        null;

      broadcastSyncEvent(scope, circleId, req.method);
    }
  });
  next();
});

const MAX_IMAGE_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB safety ceiling
const CHUNK_SIZE_BYTES = 384 * 1024; // 384 KB raw (~512 KB base64 JSON)
const MAX_CHUNKS_COUNT = 250;
const CHUNKS_ROOT = path.resolve(UPLOADS_DIR, '.chunks');
const UUID_UPLOAD_ID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function cleanupStaleChunks(): void {
  try {
    if (!fs.existsSync(CHUNKS_ROOT)) return;
    const cutoff = Date.now() - 60 * 60 * 1000;
    for (const entry of fs.readdirSync(CHUNKS_ROOT)) {
      if (!UUID_UPLOAD_ID_RE.test(entry)) continue;
      const dir = path.resolve(CHUNKS_ROOT, entry);
      if (!dir.startsWith(CHUNKS_ROOT + path.sep)) continue;
      try {
        const stat = fs.statSync(dir);
        if (stat.isDirectory() && stat.mtimeMs < cutoff) {
          fs.rmSync(dir, { recursive: true, force: true });
        }
      } catch {
        // ignore individual entry errors
      }
    }
  } catch {
    // non-fatal
  }
}

function saveUploadedImageVerified(params: {
  filename: string;
  mime: string;
  data: Buffer;
  isOriginal: boolean;
  parentFilename?: string | null;
}): void {
  if (!isValidUploadFilename(params.filename)) {
    throw new Error('Invalid upload filename');
  }
  if (!params.data || params.data.length < 12) {
    throw new Error('Empty or invalid image data');
  }

  // 1. Persist permanently into SQLite BLOB storage
  saveStoredImage(params);

  // 2. Read back and verify exact byte persistence in SQLite
  const check = db
    .prepare('SELECT size_bytes, length(data) AS dlen FROM stored_images WHERE filename = ?')
    .get(params.filename) as { size_bytes: number; dlen: number } | undefined;

  if (!check || Number(check.size_bytes) !== params.data.length || Number(check.dlen) !== params.data.length) {
    throw new Error(`Image persistence verification failed for ${params.filename}`);
  }

  // 3. Write atomic disk cache copy (non-fatal if filesystem cache hiccups since DB BLOB is verified)
  try {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    const targetPath = path.resolve(UPLOADS_DIR, path.basename(params.filename));
    const tmpPath = path.resolve(UPLOADS_DIR, `.tmp-write-${crypto.randomUUID()}`);
    if (
      targetPath.startsWith(UPLOADS_DIR + path.sep) &&
      tmpPath.startsWith(UPLOADS_DIR + path.sep)
    ) {
      fs.writeFileSync(tmpPath, params.data);
      fs.renameSync(tmpPath, targetPath);
    }
  } catch (diskErr) {
    console.error('[upload disk cache warning]', (diskErr as Error).message);
  }
}

function resolveChunkDir(uploadId: string): string | null {
  if (!UUID_UPLOAD_ID_RE.test(uploadId)) return null;
  const dir = path.resolve(CHUNKS_ROOT, uploadId);
  if (!dir.startsWith(CHUNKS_ROOT + path.sep)) return null;
  return dir;
}

interface ChunkMeta {
  total_bytes: number;
  total_chunks: number;
  mime: string;
  owner_circle_id: string | null;
  created_at: number;
}

// POST /api/admin/upload/init — Initialize a chunked, resumable/retryable image upload
adminRouter.post('/upload/init', (req, res) => {
  cleanupStaleChunks();
  const totalBytes = Math.floor(Number(req.body?.total_bytes));
  const totalChunks = Math.floor(Number(req.body?.total_chunks));
  const mime = safeStr(req.body?.mime, 80) || 'application/octet-stream';

  if (!Number.isFinite(totalBytes) || totalBytes < 12) {
    res.status(400).json({ error: 'ملف الصورة فارغ أو غير صالح.' });
    return;
  }
  if (totalBytes > MAX_IMAGE_UPLOAD_BYTES) {
    res.status(413).json({ error: 'حجم الصورة يتجاوز الحد الأقصى الآمن للخادم (50 ميجابايت).' });
    return;
  }
  if (!Number.isFinite(totalChunks) || totalChunks < 1 || totalChunks > MAX_CHUNKS_COUNT) {
    res.status(400).json({ error: 'عدد أجزاء الصورة غير صالح.' });
    return;
  }

  const uploadId = crypto.randomUUID();
  const dir = resolveChunkDir(uploadId);
  if (!dir) {
    res.status(400).json({ error: 'معرّف الرفع غير صالح.' });
    return;
  }

  try {
    fs.mkdirSync(dir, { recursive: true });
    const meta: ChunkMeta = {
      total_bytes: totalBytes,
      total_chunks: totalChunks,
      mime,
      owner_circle_id: getScopedCircleId(res),
      created_at: Date.now(),
    };
    fs.writeFileSync(path.resolve(dir, 'meta.json'), JSON.stringify(meta), 'utf8');
  } catch (err) {
    console.error('[upload/init error]', (err as Error).message);
    res.status(500).json({ error: 'تعذر تهيئة رفع الصورة على الخادم.' });
    return;
  }

  res.status(201).json({ upload_id: uploadId, chunk_size: CHUNK_SIZE_BYTES });
});

// POST /api/admin/upload/chunk — Receive a single base64 JSON chunk safely
adminRouter.post('/upload/chunk', (req, res) => {
  const uploadId = typeof req.body?.upload_id === 'string' ? req.body.upload_id.trim() : '';
  const index = Math.floor(Number(req.body?.index));
  const dataBase64 = typeof req.body?.data_base64 === 'string' ? req.body.data_base64 : '';

  const dir = resolveChunkDir(uploadId);
  if (!dir || !fs.existsSync(dir)) {
    res.status(404).json({ error: 'جلسة رفع الصورة غير موجودة أو انتهت صلاحيتها.' });
    return;
  }

  const metaPath = path.resolve(dir, 'meta.json');
  if (!metaPath.startsWith(dir + path.sep) || !fs.existsSync(metaPath)) {
    res.status(404).json({ error: 'بيانات جلسة الرفع غير موجودة.' });
    return;
  }

  let meta: ChunkMeta;
  try {
    meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as ChunkMeta;
  } catch {
    res.status(500).json({ error: 'تعذر قراءة بيانات جلسة الرفع.' });
    return;
  }

  const callerCircleId = getScopedCircleId(res);
  if (callerCircleId && meta.owner_circle_id !== callerCircleId) {
    res.status(403).json({ error: 'غير مصرح لك بتعديل عملية رفع لحلقة أخرى.' });
    return;
  }

  if (!Number.isFinite(index) || index < 0 || index >= meta.total_chunks) {
    res.status(400).json({ error: 'رقم جزء الصورة غير صالح.' });
    return;
  }
  if (!dataBase64) {
    res.status(400).json({ error: 'بيانات الجزء فارغة.' });
    return;
  }

  let chunkBuf: Buffer;
  try {
    chunkBuf = Buffer.from(dataBase64, 'base64');
  } catch {
    res.status(400).json({ error: 'تعذر فك ترميز جزء الصورة.' });
    return;
  }

  if (chunkBuf.length === 0 || chunkBuf.length > CHUNK_SIZE_BYTES * 2) {
    res.status(400).json({ error: 'حجم جزء الصورة غير صالح.' });
    return;
  }

  const partPath = path.resolve(dir, `${index}.part`);
  const tmpPartPath = path.resolve(dir, `${index}.part.tmp`);
  if (!partPath.startsWith(dir + path.sep) || !tmpPartPath.startsWith(dir + path.sep)) {
    res.status(400).json({ error: 'مسار غير صالح.' });
    return;
  }

  try {
    fs.writeFileSync(tmpPartPath, chunkBuf);
    fs.renameSync(tmpPartPath, partPath);
  } catch (err) {
    console.error('[upload/chunk error]', (err as Error).message);
    res.status(500).json({ error: 'تعذر حفظ جزء الصورة على الخادم.' });
    return;
  }

  res.json({ ok: true, index, received_bytes: chunkBuf.length });
});

// POST /api/admin/upload/complete — Reassemble, validate magic bytes, persist & verify in SQLite + disk
adminRouter.post('/upload/complete', (req, res) => {
  const uploadId = typeof req.body?.upload_id === 'string' ? req.body.upload_id.trim() : '';
  const variant = typeof req.body?.variant === 'string' ? req.body.variant : 'original';
  const parentRaw = typeof req.body?.parent === 'string' ? path.basename(req.body.parent.trim()) : '';
  const parentFilename = parentRaw && UUID_FILE_RE.test(parentRaw) ? parentRaw : null;

  const dir = resolveChunkDir(uploadId);
  if (!dir || !fs.existsSync(dir)) {
    res.status(404).json({ error: 'جلسة رفع الصورة غير موجودة أو انتهت صلاحيتها.' });
    return;
  }

  const removeDir = () => {
    try {
      if (dir.startsWith(CHUNKS_ROOT + path.sep) && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    } catch {
      // ignore cleanup error
    }
  };

  let meta: ChunkMeta;
  try {
    const metaPath = path.resolve(dir, 'meta.json');
    if (!metaPath.startsWith(dir + path.sep) || !fs.existsSync(metaPath)) {
      removeDir();
      res.status(404).json({ error: 'بيانات جلسة الرفع غير موجودة.' });
      return;
    }
    meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as ChunkMeta;
  } catch {
    removeDir();
    res.status(500).json({ error: 'تعذر قراءة بيانات جلسة الرفع.' });
    return;
  }

  const callerCircleId = getScopedCircleId(res);
  if (callerCircleId && meta.owner_circle_id !== callerCircleId) {
    res.status(403).json({ error: 'غير مصرح لك بإكمال عملية رفع لحلقة أخرى.' });
    return;
  }

  const parts: Buffer[] = [];
  let totalRead = 0;
  try {
    for (let i = 0; i < meta.total_chunks; i++) {
      const partPath = path.resolve(dir, `${i}.part`);
      if (!partPath.startsWith(dir + path.sep) || !fs.existsSync(partPath)) {
        res.status(400).json({ error: `الجزء رقم ${i + 1} من الصورة مفقود. يرجى إعادة المحاولة.` });
        return;
      }
      const part = fs.readFileSync(partPath);
      totalRead += part.length;
      if (totalRead > MAX_IMAGE_UPLOAD_BYTES) {
        removeDir();
        res.status(413).json({ error: 'حجم الصورة يتجاوز الحد الأقصى الآمن للخادم (50 ميجابايت).' });
        return;
      }
      parts.push(part);
    }
  } catch (err) {
    console.error('[upload/complete read error]', (err as Error).message);
    removeDir();
    res.status(500).json({ error: 'تعذر تجميع أجزاء الصورة على الخادم.' });
    return;
  }

  if (totalRead !== meta.total_bytes) {
    removeDir();
    res.status(400).json({ error: 'حجم الصورة المستلمة لا يطابق الحجم الأصلي. يرجى إعادة الرفع.' });
    return;
  }

  const buffer = Buffer.concat(parts, totalRead);
  const detected = detectImageExtension(buffer);
  if (!detected) {
    removeDir();
    res.status(400).json({ error: 'صيغة الصورة غير مدعومة. يرجى اختيار صورة JPG أو PNG أو WEBP أو GIF أو BMP.' });
    return;
  }

  const filename = `${crypto.randomUUID()}.${detected.ext}`;
  try {
    saveUploadedImageVerified({
      filename,
      mime: detected.mime,
      data: buffer,
      isOriginal: variant === 'original',
      parentFilename,
    });
  } catch (err) {
    console.error('[upload/complete persist error]', (err as Error).message);
    removeDir();
    res.status(500).json({ error: 'تعذر حفظ الصورة والتحقق منها على الخادم.' });
    return;
  }

  removeDir();
  res.status(201).json({
    url: `/uploads/${filename}`,
    filename,
    size_bytes: buffer.length,
    mime: detected.mime,
    is_original: variant === 'original',
    verified: true,
  });
});

// POST /api/admin/upload/raw — Streaming binary upload (hardened with timeout, backpressure, error logging & verification)
adminRouter.post('/upload/raw', (req, res) => {
  req.setTimeout(120_000, () => {
    if (!aborted) {
      aborted = true;
      writeStream.destroy();
      cleanup();
      if (!res.headersSent) {
        res.status(408).json({ error: 'انتهت مهلة رفع الصورة. يرجى المحاولة مرة أخرى.' });
      }
      req.destroy();
    }
  });

  try {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  } catch (err) {
    console.error('[upload/raw mkdir error]', (err as Error).message);
    res.status(500).json({ error: 'تعذر تجهيز مجلد حفظ الصور.' });
    return;
  }

  const tempName = `.tmp-${crypto.randomUUID()}`;
  const tempPath = path.resolve(UPLOADS_DIR, tempName);
  if (!tempPath.startsWith(UPLOADS_DIR + path.sep)) {
    res.status(400).json({ error: 'مسار غير صالح.' });
    return;
  }

  const writeStream = fs.createWriteStream(tempPath);
  let totalBytes = 0;
  let aborted = false;
  let headerBytes = Buffer.alloc(0);

  const cleanup = () => {
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch {
      // ignore cleanup error
    }
  };

  writeStream.on('error', (err) => {
    console.error('[upload/raw writeStream error]', err.message);
    if (aborted) return;
    aborted = true;
    cleanup();
    if (!res.headersSent) {
      res.status(500).json({ error: 'تعذر كتابة ملف الصورة على الخادم.' });
    }
    req.destroy();
  });

  req.on('data', (chunk: Buffer) => {
    if (aborted) return;
    totalBytes += chunk.length;
    if (totalBytes > MAX_IMAGE_UPLOAD_BYTES) {
      aborted = true;
      writeStream.destroy();
      cleanup();
      if (!res.headersSent) {
        res.status(413).json({ error: 'حجم الملف يتجاوز الحد الأقصى الآمن للخادم (50 ميجابايت).' });
      }
      req.destroy();
      return;
    }
    if (headerBytes.length < 16) {
      headerBytes = Buffer.concat([headerBytes, chunk.subarray(0, 16 - headerBytes.length)]);
    }
    if (!writeStream.write(chunk)) {
      req.pause();
      writeStream.once('drain', () => {
        if (!aborted) req.resume();
      });
    }
  });

  req.on('error', (err) => {
    console.error('[upload/raw req error]', err.message);
    if (aborted) return;
    aborted = true;
    writeStream.destroy();
    cleanup();
    if (!res.headersSent) res.status(400).json({ error: 'تعذر استقبال ملف الصورة.' });
  });

  req.on('end', () => {
    if (aborted) return;
    writeStream.end(() => {
      if (aborted) {
        cleanup();
        return;
      }
      if (totalBytes < 12) {
        cleanup();
        res.status(400).json({ error: 'ملف الصورة فارغ أو تالف.' });
        return;
      }
      const detected = detectImageExtension(headerBytes);
      if (!detected) {
        cleanup();
        res.status(400).json({ error: 'صيغة الصورة غير مدعومة. يرجى اختيار صورة بصيغة JPG أو PNG أو WEBP أو GIF أو BMP.' });
        return;
      }
      const filename = `${crypto.randomUUID()}.${detected.ext}`;
      const variant = typeof req.query.variant === 'string' ? req.query.variant : 'original';
      const parentRaw = typeof req.query.parent === 'string' ? path.basename(req.query.parent.trim()) : '';
      const parentFilename = parentRaw && UUID_FILE_RE.test(parentRaw) ? parentRaw : null;

      try {
        const bytes = fs.readFileSync(tempPath);
        saveUploadedImageVerified({
          filename,
          mime: detected.mime,
          data: bytes,
          isOriginal: variant === 'original',
          parentFilename,
        });
        cleanup();
      } catch (err) {
        console.error('[upload/raw persist error]', (err as Error).message);
        cleanup();
        if (!res.headersSent) {
          res.status(500).json({ error: 'تعذر حفظ الصورة بشكل دائم على الخادم.' });
        }
        return;
      }
      res.status(201).json({
        url: `/uploads/${filename}`,
        filename,
        size_bytes: totalBytes,
        mime: detected.mime,
        is_original: variant === 'original',
        verified: true,
      });
    });
  });
});

// POST /api/admin/upload — Base64 data URL upload (hardened with verification)
adminRouter.post('/upload', (req, res) => {
  const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
  if (!dataUrl || !dataUrl.startsWith('data:image/')) {
    res.status(400).json({ error: 'يرجى اختيار ملف صورة صالح (PNG أو JPG أو WEBP).' });
    return;
  }

  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    res.status(400).json({ error: 'صيغة الصورة غير صالحة.' });
    return;
  }

  const header = dataUrl.slice(0, commaIdx).toLowerCase();
  if (!header.includes('base64') || header.includes('svg')) {
    res.status(400).json({ error: 'يُسمح فقط بصور PNG وJPG وWEBP.' });
    return;
  }

  const base64Part = dataUrl.slice(commaIdx + 1);
  let buffer: Buffer;
  try {
    buffer = Buffer.from(base64Part, 'base64');
  } catch {
    res.status(400).json({ error: 'تعذر قراءة بيانات الصورة.' });
    return;
  }

  if (buffer.length > MAX_IMAGE_UPLOAD_BYTES) {
    res.status(413).json({ error: 'حجم الصورة يتجاوز الحد الأقصى الآمن للخادم (50 ميجابايت).' });
    return;
  }

  const detected = detectImageExtension(buffer);
  if (!detected) {
    res.status(400).json({ error: 'صيغة الصورة غير مدعومة. يرجى اختيار صورة بصيغة JPG أو PNG أو WEBP أو GIF أو BMP.' });
    return;
  }

  const filename = `${crypto.randomUUID()}.${detected.ext}`;
  try {
    saveUploadedImageVerified({
      filename,
      mime: detected.mime,
      data: buffer,
      isOriginal: true,
      parentFilename: null,
    });
  } catch (err) {
    console.error('[upload persist error]', (err as Error).message);
    res.status(500).json({ error: 'تعذر حفظ الصورة بشكل دائم على الخادم.' });
    return;
  }

  res.status(201).json({
    url: `/uploads/${filename}`,
    filename,
    size_bytes: buffer.length,
    mime: detected.mime,
    verified: true,
  });
});

// GET /api/admin/overview — scoped strictly to circle_id for circle_admin
adminRouter.get('/overview', (_req, res) => {
  const today = todayISO();
  const weekStart = getWeekStartISO(today);
  const monthStart = getMonthStartISO(today);
  const scopedCircleId = getScopedCircleId(res);

  if (scopedCircleId) {
    const summary = db
      .prepare(
        `
        SELECT
          1 AS active_circles,
          0 AS archived_circles,
          (SELECT COUNT(*) FROM students WHERE circle_id = ? AND status = 'active') AS active_students,
          (SELECT COUNT(*) FROM students WHERE circle_id = ? AND status = 'paused') AS paused_students,
          (SELECT COUNT(*) FROM students WHERE circle_id = ? AND status = 'archived') AS archived_students,
          (SELECT COUNT(*) FROM attendance_records WHERE circle_id = ? AND record_date = ? AND attendance_status = 'present') AS today_present,
          (SELECT COUNT(*) FROM attendance_records WHERE circle_id = ? AND record_date = ? AND attendance_status = 'absent') AS today_absent,
          (SELECT COUNT(*) FROM attendance_records WHERE circle_id = ? AND record_date = ? AND recitation_status = 'recited') AS today_recited,
          (SELECT COALESCE(SUM(amount), 0) FROM point_transactions WHERE circle_id = ? AND is_voided = 0 AND transaction_date >= ?) AS week_points,
          (SELECT COALESCE(SUM(amount), 0) FROM point_transactions WHERE circle_id = ? AND is_voided = 0 AND transaction_date >= ?) AS month_points,
          (SELECT COALESCE(SUM(amount), 0) FROM point_transactions WHERE circle_id = ? AND is_voided = 0) AS total_points,
          (SELECT ROUND(AVG(score), 2) FROM evaluations WHERE circle_id = ? AND record_date >= ?) AS month_avg_eval
      `
      )
      .get(
        scopedCircleId,
        scopedCircleId,
        scopedCircleId,
        scopedCircleId, today,
        scopedCircleId, today,
        scopedCircleId, today,
        scopedCircleId, weekStart,
        scopedCircleId, monthStart,
        scopedCircleId,
        scopedCircleId, monthStart
      );

    const circlesStatus = db
      .prepare(
        `
        SELECT
          c.id, c.name, c.schedule, c.share_token, c.share_enabled, c.is_demo,
          (SELECT COUNT(*) FROM students s WHERE s.circle_id = c.id AND s.status = 'active') AS student_count,
          (SELECT COUNT(*) FROM attendance_records ar WHERE ar.circle_id = c.id AND ar.record_date = ?) AS today_att_logged,
          (SELECT COUNT(*) FROM evaluations ev WHERE ev.circle_id = c.id AND ev.record_date = ?) AS today_eval_logged,
          (SELECT s.full_name FROM star_of_week sw JOIN students s ON s.id = sw.student_id WHERE sw.circle_id = c.id AND sw.is_current = 1 ORDER BY sw.created_at DESC LIMIT 1) AS current_star_name
        FROM circles c
        WHERE c.id = ?
      `
      )
      .all(today, today, scopedCircleId);

    res.json({
      today,
      week_start: weekStart,
      month_start: monthStart,
      role: 'circle_admin',
      is_default_password: false,
      demo_counts: { circles: 0, students: 0 },
      summary,
      circles_status: circlesStatus,
      recent_logs: [],
    });
    return;
  }

  const summary = db
    .prepare(
      `
      SELECT
        (SELECT COUNT(*) FROM circles WHERE is_archived = 0) AS active_circles,
        (SELECT COUNT(*) FROM circles WHERE is_archived = 1) AS archived_circles,
        (SELECT COUNT(*) FROM students WHERE status = 'active') AS active_students,
        (SELECT COUNT(*) FROM students WHERE status = 'paused') AS paused_students,
        (SELECT COUNT(*) FROM students WHERE status = 'archived') AS archived_students,
        (SELECT COUNT(*) FROM attendance_records WHERE record_date = ? AND attendance_status = 'present') AS today_present,
        (SELECT COUNT(*) FROM attendance_records WHERE record_date = ? AND attendance_status = 'absent') AS today_absent,
        (SELECT COUNT(*) FROM attendance_records WHERE record_date = ? AND recitation_status = 'recited') AS today_recited,
        (SELECT COALESCE(SUM(amount), 0) FROM point_transactions WHERE is_voided = 0 AND transaction_date >= ?) AS week_points,
        (SELECT COALESCE(SUM(amount), 0) FROM point_transactions WHERE is_voided = 0 AND transaction_date >= ?) AS month_points,
        (SELECT COALESCE(SUM(amount), 0) FROM point_transactions WHERE is_voided = 0) AS total_points,
        (SELECT ROUND(AVG(score), 2) FROM evaluations WHERE record_date >= ?) AS month_avg_eval
    `
    )
    .get(today, today, today, weekStart, monthStart, monthStart);

  const circlesStatus = db
    .prepare(
      `
      SELECT
        c.id, c.name, c.schedule, c.share_token, c.share_enabled, c.is_demo,
        (SELECT COUNT(*) FROM students s WHERE s.circle_id = c.id AND s.status = 'active') AS student_count,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.circle_id = c.id AND ar.record_date = ?) AS today_att_logged,
        (SELECT COUNT(*) FROM evaluations ev WHERE ev.circle_id = c.id AND ev.record_date = ?) AS today_eval_logged,
        (SELECT s.full_name FROM star_of_week sw JOIN students s ON s.id = sw.student_id WHERE sw.circle_id = c.id AND sw.is_current = 1 ORDER BY sw.created_at DESC LIMIT 1) AS current_star_name
      FROM circles c
      WHERE c.is_archived = 0
      ORDER BY c.sort_order ASC, c.created_at ASC
    `
    )
    .all(today, today);

  const recentLogs = db
    .prepare('SELECT id, action, entity_type, details, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 10')
    .all();

  res.json({
    today,
    week_start: weekStart,
    month_start: monthStart,
    role: 'super_admin',
    is_default_password: getSetting('is_default_password', '0') === '1',
    demo_counts: getDemoCounts(),
    summary,
    circles_status: circlesStatus,
    recent_logs: recentLogs,
  });
});

/* ---------------- DATA HEALTH & SAFETY ---------------- */

adminRouter.get('/data-health', requireSuperAdmin, (_req, res) => {
  res.json(getDataHealthSummary());
});

/* ---------------- DEMO DATA CONTROLS (DISABLED IN PRODUCTION) ---------------- */

adminRouter.post('/demo/seed', requireSuperAdmin, (_req, res) => {
  if (process.env.ALLOW_DEMO_SEED !== 'true') {
    res.status(403).json({
      error: 'تم تعطيل إنشاء البيانات التجريبية نهائياً لحماية قاعدة البيانات الحقيقية.',
      code: 'DEMO_SEED_DISABLED',
    });
    return;
  }
  const result = seedDemoData();
  res.json({ ok: true, ...result, demo_counts: getDemoCounts() });
});

adminRouter.delete('/demo', requireSuperAdmin, (req, res) => {
  const counts = getDemoCounts();
  if (req.body?.confirm_delete !== true) {
    res.status(400).json({
      error: 'مطلوب تأكيد صريح قبل حذف البيانات التجريبية.',
      code: 'CONFIRM_REQUIRED',
      affected: counts,
    });
    return;
  }
  const result = clearDemoData();
  res.json({ ok: true, ...result, demo_counts: getDemoCounts() });
});

/* ---------------- CIRCLES ---------------- */

function sanitizeCircleRow(row: Record<string, unknown> | undefined) {
  if (!row) return null;
  const { admin_password_hash, ...rest } = row;
  return {
    ...rest,
    has_admin_password: Boolean(
      typeof admin_password_hash === 'string' && admin_password_hash.length > 0
    ),
    admin_password_enabled: Number(rest.admin_password_enabled || 0),
  };
}

adminRouter.get('/circles', (_req, res) => {
  const scopedCircleId = getScopedCircleId(res);
  const whereSql = scopedCircleId ? 'WHERE c.id = ?' : '';
  const params = scopedCircleId ? [scopedCircleId] : [];
  const rows = db
    .prepare(
      `
      SELECT
        c.id, c.name, c.description, c.schedule, c.is_archived, c.sort_order,
        c.share_token, c.share_enabled, c.is_demo, c.version,
        c.admin_password_enabled, c.admin_password_updated_at,
        (CASE WHEN c.admin_password_hash IS NOT NULL AND c.admin_password_hash != '' THEN 1 ELSE 0 END) AS has_admin_password,
        c.created_at, c.updated_at,
        (SELECT COUNT(*) FROM students s WHERE s.circle_id = c.id AND s.status = 'active') AS active_students,
        (SELECT COUNT(*) FROM students s WHERE s.circle_id = c.id AND s.status != 'archived') AS total_students,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.circle_id = c.id) AS attendance_count,
        (SELECT COUNT(*) FROM evaluations ev WHERE ev.circle_id = c.id) AS evaluations_count,
        (SELECT COALESCE(SUM(pt.amount), 0) FROM point_transactions pt WHERE pt.circle_id = c.id AND pt.is_voided = 0) AS total_points,
        (SELECT s.full_name FROM star_of_week sw JOIN students s ON s.id = sw.student_id WHERE sw.circle_id = c.id AND sw.is_current = 1 ORDER BY sw.created_at DESC LIMIT 1) AS current_star_name
      FROM circles c
      ${whereSql}
      ORDER BY c.is_archived ASC, c.sort_order ASC, c.created_at ASC
    `
    )
    .all(...params);
  res.json({ circles: rows });
});

// Super admin: Set / change / reset / enable / disable independent per-circle password
adminRouter.put('/circles/:id/password', requireSuperAdmin, (req, res) => {
  const id = String(req.params.id);
  const existing = db
    .prepare('SELECT id, name FROM circles WHERE id = ?')
    .get(id) as { id: string; name: string } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'الحلقة غير موجودة.' });
    return;
  }

  const enabled = req.body?.enabled !== undefined ? Boolean(req.body.enabled) : true;
  const newPassword = typeof req.body?.password === 'string' ? req.body.password.trim() : '';

  if (!enabled && !newPassword) {
    db.prepare(
      'UPDATE circles SET admin_password_enabled = 0, updated_at = ? WHERE id = ?'
    ).run(new Date().toISOString(), id);
    const revoked = revokeCircleSessions(id);
    logAudit('circle_password_disable', 'circle', id, `إيقاف كلمة مرور الحلقة: ${existing.name} (أُلغيت ${revoked} جلسة)`);
    const updated = db.prepare('SELECT * FROM circles WHERE id = ?').get(id) as Record<string, unknown>;
    res.json({ circle: sanitizeCircleRow(updated), revoked_sessions: revoked });
    return;
  }

  if (newPassword.length < 1 || newPassword.length > 100) {
    res.status(400).json({ error: 'أدخل كلمة مرور للحلقة.' });
    return;
  }

  // Normalize Arabic/Indic/Persian digits so e.g. '7' and '٧' are always treated identically
  const normalizedPassword = normalizeDigits(newPassword);

  // Prevent colliding with Super Admin password
  if (
    verifyPassword(newPassword, getSetting('admin_password_hash', '')) ||
    verifyPassword(normalizedPassword, getSetting('admin_password_hash', ''))
  ) {
    res.status(400).json({ error: 'تتطابق مع كلمة مرور الإدارة العامة.' });
    return;
  }

  // Prevent colliding with another active circle's password (across both Arabic/English digits)
  const others = db
    .prepare(
      "SELECT id, name, admin_password_hash FROM circles WHERE id != ? AND admin_password_enabled = 1 AND admin_password_hash IS NOT NULL AND admin_password_hash != ''"
    )
    .all(id) as Array<{ id: string; name: string; admin_password_hash: string }>;
  for (const other of others) {
    if (
      verifyPassword(normalizedPassword, other.admin_password_hash) ||
      (normalizedPassword !== newPassword && verifyPassword(newPassword, other.admin_password_hash))
    ) {
      res.status(400).json({
        error: `مستخدمة في «${other.name}».`,
      });
      return;
    }
  }

  const now = new Date().toISOString();
  const hash = hashPassword(normalizedPassword);
  db.prepare(
    'UPDATE circles SET admin_password_hash = ?, admin_password_enabled = ?, admin_password_updated_at = ?, updated_at = ? WHERE id = ?'
  ).run(hash, enabled ? 1 : 0, now, now, id);
  const revoked = revokeCircleSessions(id);

  logAudit(
    'circle_password_set',
    'circle',
    id,
    `تعيين/تغيير كلمة مرور مستقلة للحلقة: ${existing.name} (أُلغيت ${revoked} جلسة سابقة)`
  );
  const updated = db.prepare('SELECT * FROM circles WHERE id = ?').get(id) as Record<string, unknown>;
  res.json({ circle: sanitizeCircleRow(updated), revoked_sessions: revoked });
});

adminRouter.delete('/circles/:id/password', requireSuperAdmin, (req, res) => {
  const id = String(req.params.id);
  const existing = db
    .prepare('SELECT id, name FROM circles WHERE id = ?')
    .get(id) as { id: string; name: string } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'الحلقة غير موجودة.' });
    return;
  }
  db.prepare(
    'UPDATE circles SET admin_password_hash = NULL, admin_password_enabled = 0, admin_password_updated_at = NULL, updated_at = ? WHERE id = ?'
  ).run(new Date().toISOString(), id);
  const revoked = revokeCircleSessions(id);
  logAudit('circle_password_delete', 'circle', id, `حذف كلمة مرور الحلقة: ${existing.name} (أُلغيت ${revoked} جلسة)`);
  const updated = db.prepare('SELECT * FROM circles WHERE id = ?').get(id) as Record<string, unknown>;
  res.json({ circle: sanitizeCircleRow(updated), revoked_sessions: revoked });
});

adminRouter.post('/circles', (req, res) => {
  const name = safeStr(req.body?.name, 120);
  const description = safeStr(req.body?.description, 400);
  const schedule = safeStr(req.body?.schedule, 150);

  if (!name) {
    res.status(400).json({ error: 'يرجى إدخال اسم الحلقة.' });
    return;
  }

  const id = generateId();
  const shareToken = generateShareToken();
  const now = new Date().toISOString();
  const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM circles').get() as { m: number };

  db.prepare(
    'INSERT INTO circles (id, name, description, schedule, is_archived, sort_order, share_token, share_enabled, is_demo, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?, 1, 0, ?, ?)'
  ).run(id, name, description, schedule, maxOrder.m + 1, shareToken, now, now);

  logAudit('create', 'circle', id, `إنشاء حلقة جديدة: ${name}`);
  const circle = db.prepare('SELECT * FROM circles WHERE id = ?').get(id) as Record<string, unknown>;
  res.status(201).json({ circle: sanitizeCircleRow(circle) });
});

adminRouter.post('/circles/:id/share-token/rotate', (req, res) => {
  const id = String(req.params.id);
  const existing = db.prepare('SELECT id, name FROM circles WHERE id = ?').get(id) as
    | { id: string; name: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'الحلقة غير موجودة.' });
    return;
  }
  const newToken = generateShareToken();
  db.prepare('UPDATE circles SET share_token = ?, share_enabled = 1, updated_at = ? WHERE id = ?').run(
    newToken,
    new Date().toISOString(),
    id
  );
  logAudit('rotate_link', 'circle', id, `تجديد رابط الوصول الخاص بالحلقة: ${existing.name}`);
  const circle = db.prepare('SELECT * FROM circles WHERE id = ?').get(id) as Record<string, unknown>;
  res.json({ circle: sanitizeCircleRow(circle) });
});

adminRouter.put('/circles/:id/share-token/toggle', (req, res) => {
  const id = String(req.params.id);
  const existing = db.prepare('SELECT id, name, share_enabled FROM circles WHERE id = ?').get(id) as
    | { id: string; name: string; share_enabled: number }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'الحلقة غير موجودة.' });
    return;
  }
  const enabled = req.body?.enabled !== undefined ? (req.body.enabled ? 1 : 0) : existing.share_enabled ? 0 : 1;
  db.prepare('UPDATE circles SET share_enabled = ?, updated_at = ? WHERE id = ?').run(
    enabled,
    new Date().toISOString(),
    id
  );
  logAudit(
    'toggle_link',
    'circle',
    id,
    `${enabled ? 'تفعيل' : 'تعطيل'} رابط الوصول الخاص بالحلقة: ${existing.name}`
  );
  const circle = db.prepare('SELECT * FROM circles WHERE id = ?').get(id) as Record<string, unknown>;
  res.json({ circle: sanitizeCircleRow(circle) });
});

adminRouter.put('/circles/:id', (req, res) => {
  const id = String(req.params.id);
  const existing = db.prepare('SELECT * FROM circles WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'الحلقة غير موجودة.' });
    return;
  }

  // Optimistic concurrency guard: reject conflicting stale edits across devices
  const expectedVersion = req.body?.expected_version;
  const currentVersion = Number(existing.version || 1);
  if (expectedVersion !== undefined && Number(expectedVersion) !== currentVersion) {
    res.status(409).json({
      error: 'تم تعديل هذه الحلقة من جهاز آخر قبل لحظات. تم جلب أحدث نسخة لمنع فقدان البيانات.',
      code: 'VERSION_CONFLICT',
      latest: sanitizeCircleRow(existing),
    });
    return;
  }

  const name = req.body?.name !== undefined ? safeStr(req.body.name, 120) : String(existing.name);
  const description =
    req.body?.description !== undefined
      ? safeStr(req.body.description, 400)
      : String(existing.description);
  const schedule =
    req.body?.schedule !== undefined ? safeStr(req.body.schedule, 150) : String(existing.schedule);
  // Only Super Admin may archive or unarchive circles
  if (isCircleAdmin(res) && req.body?.is_archived !== undefined) {
    res.status(403).json({ error: 'أرشفة الحلقات متاحة للمشرف العام فقط.' });
    return;
  }
  const isArchived =
    !isCircleAdmin(res) && req.body?.is_archived !== undefined
      ? req.body.is_archived
        ? 1
        : 0
      : Number(existing.is_archived);

  if (!name) {
    res.status(400).json({ error: 'اسم الحلقة لا يمكن أن يكون فارغاً.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare(
    'UPDATE circles SET name = ?, description = ?, schedule = ?, is_archived = ?, version = version + 1, updated_at = ? WHERE id = ?'
  ).run(name, description, schedule, isArchived, now, id);

  res.locals.syncCircleId = id;
  logAudit('update', 'circle', id, `تحديث الحلقة: ${name}${isArchived ? ' (مؤرشفة)' : ''}`);
  const circle = db.prepare('SELECT * FROM circles WHERE id = ?').get(id) as Record<string, unknown>;
  res.json({ circle: sanitizeCircleRow(circle), sync_version: getSyncVersion() + 1 });
});

adminRouter.get('/circles/:id/impact', requireSuperAdmin, (req, res) => {
  const id = String(req.params.id);
  const existing = db.prepare('SELECT id, name, is_demo FROM circles WHERE id = ?').get(id) as
    | { id: string; name: string; is_demo: number }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'الحلقة غير موجودة.' });
    return;
  }
  const count = (sql: string) => Number((db.prepare(sql).get(id) as { c: number } | undefined)?.c || 0);
  res.json({
    circle: existing,
    affected: {
      students: count('SELECT COUNT(*) AS c FROM students WHERE circle_id = ?'),
      attendance_records: count('SELECT COUNT(*) AS c FROM attendance_records WHERE circle_id = ?'),
      evaluations: count('SELECT COUNT(*) AS c FROM evaluations WHERE circle_id = ?'),
      point_transactions: count('SELECT COUNT(*) AS c FROM point_transactions WHERE circle_id = ?'),
      star_of_week: count('SELECT COUNT(*) AS c FROM star_of_week WHERE circle_id = ?'),
    },
  });
});

adminRouter.delete('/circles/:id', (req, res) => {
  const id = String(req.params.id);
  const existing = db.prepare('SELECT id, name FROM circles WHERE id = ?').get(id) as
    | { id: string; name: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'الحلقة غير موجودة.' });
    return;
  }

  const count = (sql: string) => Number((db.prepare(sql).get(id) as { c: number } | undefined)?.c || 0);
  const affected = {
    students: count('SELECT COUNT(*) AS c FROM students WHERE circle_id = ?'),
    attendance_records: count('SELECT COUNT(*) AS c FROM attendance_records WHERE circle_id = ?'),
    evaluations: count('SELECT COUNT(*) AS c FROM evaluations WHERE circle_id = ?'),
    point_transactions: count('SELECT COUNT(*) AS c FROM point_transactions WHERE circle_id = ?'),
    star_of_week: count('SELECT COUNT(*) AS c FROM star_of_week WHERE circle_id = ?'),
  };

  if (req.body?.confirm_delete !== true) {
    res.status(400).json({
      error: 'مطلوب تأكيد صريح قبل حذف الحلقة وجميع سجلاتها.',
      code: 'CONFIRM_REQUIRED',
      affected,
    });
    return;
  }

  // Snapshot before permanent circle deletion
  try {
    createBackupSnapshot('auto');
  } catch (err) {
    console.error('[pre-delete backup warning]', (err as Error).message);
  }

  db.exec('BEGIN TRANSACTION');
  try {
    db.prepare('DELETE FROM circles WHERE id = ?').run(id);
    logAudit(
      'delete',
      'circle',
      id,
      `حذف الحلقة نهائياً: ${existing.name} (طلاب: ${affected.students}، حضور: ${affected.attendance_records}، تقييمات: ${affected.evaluations}، نقاط: ${affected.point_transactions})`
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  res.json({ ok: true, affected });
});

/* ---------------- STUDENTS ---------------- */

adminRouter.get('/students', (req, res) => {
  const circleId = typeof req.query.circleId === 'string' ? req.query.circleId : 'all';
  const status = typeof req.query.status === 'string' ? req.query.status : 'all';
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

  const where: string[] = [];
  const params: string[] = [];

  if (circleId && circleId !== 'all') {
    where.push('s.circle_id = ?');
    params.push(circleId);
  }
  if (status && status !== 'all' && ['active', 'paused', 'archived'].includes(status)) {
    where.push('s.status = ?');
    params.push(status);
  }
  if (search) {
    where.push('(s.full_name LIKE ? OR s.guardian_name LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const weekStart = getWeekStartISO();
  const monthStart = getMonthStartISO();

  const students = db
    .prepare(
      `
      SELECT
        s.*,
        c.name AS circle_name,
        COALESCE((SELECT SUM(pt.amount) FROM point_transactions pt WHERE pt.student_id = s.id AND pt.is_voided = 0), 0) AS total_points,
        COALESCE((SELECT SUM(pt.amount) FROM point_transactions pt WHERE pt.student_id = s.id AND pt.is_voided = 0 AND pt.transaction_date >= ?), 0) AS week_points,
        COALESCE((SELECT SUM(pt.amount) FROM point_transactions pt WHERE pt.student_id = s.id AND pt.is_voided = 0 AND pt.transaction_date >= ?), 0) AS month_points,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.student_id = s.id AND ar.attendance_status = 'present') AS present_count,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.student_id = s.id AND ar.attendance_status = 'absent') AS absent_count,
        (SELECT ROUND(AVG(ev.score), 2) FROM evaluations ev WHERE ev.student_id = s.id) AS avg_score,
        (SELECT COUNT(*) FROM student_badges sb WHERE sb.student_id = s.id) AS badges_count,
        (SELECT COUNT(*) FROM star_of_week sw WHERE sw.student_id = s.id) AS star_count
      FROM students s
      JOIN circles c ON c.id = s.circle_id
      ${whereClause}
      ORDER BY c.sort_order ASC, s.status ASC, s.full_name ASC
    `
    )
    .all(weekStart, monthStart, ...params);

  res.json({ students });
});

adminRouter.post('/students', (req, res) => {
  const circleId = safeStr(req.body?.circle_id, 100);
  const fullName = safeStr(req.body?.full_name, 140);
  const photoUrl = safePhotoUrl(req.body?.photo_url);
  const photoOriginalUrl = safePhotoUrl(req.body?.photo_original_url) || photoUrl;
  const photoThumbUrl = safePhotoUrl(req.body?.photo_thumb_url) || photoUrl;
  const guardianName = safeStr(req.body?.guardian_name, 140);
  const guardianPhone = safeStr(req.body?.guardian_phone, 40);
  const joinDate = isValidDate(req.body?.join_date) ? req.body.join_date : todayISO();
  const supervisorNotes = safeStr(req.body?.supervisor_notes, 1000);

  if (!circleId || !fullName) {
    res.status(400).json({ error: 'يرجى تحديد الحلقة وإدخال اسم الطالب.' });
    return;
  }

  const circle = db.prepare('SELECT id, name FROM circles WHERE id = ?').get(circleId) as
    | { id: string; name: string }
    | undefined;
  if (!circle) {
    res.status(404).json({ error: 'الحلقة المحددة غير موجودة.' });
    return;
  }

  const id = generateId();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO students
      (id, circle_id, full_name, photo_url, photo_original_url, photo_thumb_url, guardian_name, guardian_phone, join_date, supervisor_notes, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
  ).run(id, circleId, fullName, photoUrl, photoOriginalUrl, photoThumbUrl, guardianName, guardianPhone, joinDate, supervisorNotes, now, now);

  res.locals.syncCircleId = circleId;
  logAudit('create', 'student', id, `إضافة طالب: ${fullName} إلى حلقة ${circle.name}`);
  const student = db
    .prepare('SELECT s.*, c.name AS circle_name FROM students s JOIN circles c ON c.id = s.circle_id WHERE s.id = ?')
    .get(id);
  res.status(201).json({ student });
});

adminRouter.put('/students/:id', (req, res) => {
  const id = String(req.params.id);
  const existing = db.prepare('SELECT * FROM students WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'الطالب غير موجود.' });
    return;
  }

  // Optimistic concurrency guard: reject conflicting stale edits across devices
  const expectedVersion = req.body?.expected_version;
  const currentVersion = Number(existing.version || 1);
  if (expectedVersion !== undefined && Number(expectedVersion) !== currentVersion) {
    res.status(409).json({
      error: 'تم تعديل بيانات هذا الطالب من جهاز آخر قبل لحظات. تم جلب أحدث نسخة لمنع فقدان البيانات.',
      code: 'VERSION_CONFLICT',
      latest: existing,
    });
    return;
  }

  const fullName =
    req.body?.full_name !== undefined ? safeStr(req.body.full_name, 140) : String(existing.full_name);

  // Protect student photos permanently: NEVER wipe an existing photo unless remove_photo === true
  const removePhoto = req.body?.remove_photo === true;
  const incomingPhoto = safePhotoUrl(req.body?.photo_url);
  const incomingOriginal = safePhotoUrl(req.body?.photo_original_url);
  const incomingThumb = safePhotoUrl(req.body?.photo_thumb_url);

  const photoUrl = removePhoto ? '' : (incomingPhoto || String(existing.photo_url || ''));
  const photoOriginalUrl = removePhoto
    ? ''
    : (incomingOriginal || incomingPhoto || String(existing.photo_original_url || existing.photo_url || ''));
  const photoThumbUrl = removePhoto
    ? ''
    : (incomingThumb || incomingPhoto || String(existing.photo_thumb_url || existing.photo_url || ''));

  const guardianName =
    req.body?.guardian_name !== undefined
      ? safeStr(req.body.guardian_name, 140)
      : String(existing.guardian_name);
  const guardianPhone =
    req.body?.guardian_phone !== undefined
      ? safeStr(req.body.guardian_phone, 40)
      : String(existing.guardian_phone);
  const joinDate =
    req.body?.join_date !== undefined && isValidDate(req.body.join_date)
      ? req.body.join_date
      : String(existing.join_date);
  const supervisorNotes =
    req.body?.supervisor_notes !== undefined
      ? safeStr(req.body.supervisor_notes, 1000)
      : String(existing.supervisor_notes);
  const status =
    req.body?.status && ['active', 'paused', 'archived'].includes(String(req.body.status))
      ? String(req.body.status)
      : String(existing.status);

  if (!fullName) {
    res.status(400).json({ error: 'اسم الطالب لا يمكن أن يكون فارغاً.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE students
     SET full_name = ?, photo_url = ?, photo_original_url = ?, photo_thumb_url = ?,
         guardian_name = ?, guardian_phone = ?,
         join_date = ?, supervisor_notes = ?, status = ?, version = version + 1, updated_at = ?
     WHERE id = ?`
  ).run(
    fullName,
    photoUrl,
    photoOriginalUrl,
    photoThumbUrl,
    guardianName,
    guardianPhone,
    joinDate,
    supervisorNotes,
    status,
    now,
    id
  );

  res.locals.syncCircleId = String(existing.circle_id);
  logAudit('update', 'student', id, `تحديث بيانات الطالب: ${fullName} (الحالة: ${status})`);
  const student = db
    .prepare('SELECT s.*, c.name AS circle_name FROM students s JOIN circles c ON c.id = s.circle_id WHERE s.id = ?')
    .get(id);
  res.json({ student, sync_version: getSyncVersion() + 1 });
});

adminRouter.post('/students/:id/transfer', (req, res) => {
  const id = String(req.params.id);
  const targetCircleId = safeStr(req.body?.target_circle_id, 100);
  const moveHistory = Boolean(req.body?.move_history);

  const student = db.prepare('SELECT id, full_name, circle_id FROM students WHERE id = ?').get(id) as
    | { id: string; full_name: string; circle_id: string }
    | undefined;
  if (!student) {
    res.status(404).json({ error: 'الطالب غير موجود.' });
    return;
  }
  const target = db.prepare('SELECT id, name FROM circles WHERE id = ?').get(targetCircleId) as
    | { id: string; name: string }
    | undefined;
  if (!target) {
    res.status(404).json({ error: 'الحلقة الهدف غير موجودة.' });
    return;
  }
  if (student.circle_id === targetCircleId) {
    res.status(400).json({ error: 'الطالب موجود بالفعل في هذه الحلقة.' });
    return;
  }

  const now = new Date().toISOString();
  db.exec('BEGIN TRANSACTION');
  try {
    db.prepare('UPDATE students SET circle_id = ?, updated_at = ? WHERE id = ?').run(
      targetCircleId,
      now,
      id
    );
    if (moveHistory) {
      db.prepare('UPDATE attendance_records SET circle_id = ? WHERE student_id = ?').run(targetCircleId, id);
      db.prepare('UPDATE evaluations SET circle_id = ? WHERE student_id = ?').run(targetCircleId, id);
      db.prepare('UPDATE point_transactions SET circle_id = ? WHERE student_id = ?').run(targetCircleId, id);
      db.prepare('UPDATE student_badges SET circle_id = ? WHERE student_id = ?').run(targetCircleId, id);
      db.prepare('UPDATE star_of_week SET circle_id = ? WHERE student_id = ?').run(targetCircleId, id);
    }
    logAudit(
      'transfer',
      'student',
      id,
      `نقل الطالب ${student.full_name} إلى حلقة ${target.name}${moveHistory ? ' مع نقل السجلات' : ' مع حفظ السجل السابق للحلقة القديمة'}`
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.json({ ok: true });
});

adminRouter.get('/students/:id/impact', (req, res) => {
  const id = String(req.params.id);
  const student = db.prepare('SELECT id, full_name, circle_id FROM students WHERE id = ?').get(id) as
    | { id: string; full_name: string; circle_id: string }
    | undefined;
  if (!student) {
    res.status(404).json({ error: 'الطالب غير موجود.' });
    return;
  }
  const count = (sql: string) => Number((db.prepare(sql).get(id) as { c: number } | undefined)?.c || 0);
  res.json({
    student,
    affected: {
      attendance_records: count('SELECT COUNT(*) AS c FROM attendance_records WHERE student_id = ?'),
      evaluations: count('SELECT COUNT(*) AS c FROM evaluations WHERE student_id = ?'),
      point_transactions: count('SELECT COUNT(*) AS c FROM point_transactions WHERE student_id = ?'),
      star_of_week: count('SELECT COUNT(*) AS c FROM star_of_week WHERE student_id = ?'),
    },
  });
});

adminRouter.delete('/students/:id', (req, res) => {
  const id = String(req.params.id);
  const student = db.prepare('SELECT id, full_name, circle_id FROM students WHERE id = ?').get(id) as
    | { id: string; full_name: string; circle_id: string }
    | undefined;
  if (!student) {
    res.status(404).json({ error: 'الطالب غير موجود.' });
    return;
  }
  const count = (sql: string) => Number((db.prepare(sql).get(id) as { c: number } | undefined)?.c || 0);
  const affected = {
    attendance_records: count('SELECT COUNT(*) AS c FROM attendance_records WHERE student_id = ?'),
    evaluations: count('SELECT COUNT(*) AS c FROM evaluations WHERE student_id = ?'),
    point_transactions: count('SELECT COUNT(*) AS c FROM point_transactions WHERE student_id = ?'),
    star_of_week: count('SELECT COUNT(*) AS c FROM star_of_week WHERE student_id = ?'),
  };

  if (req.body?.confirm_delete !== true) {
    res.status(400).json({
      error: 'مطلوب تأكيد صريح قبل حذف الطالب وسجلاته.',
      code: 'CONFIRM_REQUIRED',
      affected,
    });
    return;
  }

  db.exec('BEGIN TRANSACTION');
  try {
    db.prepare('DELETE FROM students WHERE id = ?').run(id);
    logAudit(
      'delete',
      'student',
      id,
      `حذف الطالب نهائياً: ${student.full_name} (حضور: ${affected.attendance_records}، تقييمات: ${affected.evaluations}، نقاط: ${affected.point_transactions})`
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  res.locals.syncCircleId = student.circle_id;
  res.json({ ok: true, affected });
});

/* ---------------- ATTENDANCE & RECITATION ---------------- */

adminRouter.get('/attendance', (req, res) => {
  const circleId = typeof req.query.circleId === 'string' ? req.query.circleId : '';
  const date = isValidDate(req.query.date) ? req.query.date : todayISO();

  if (!circleId) {
    res.status(400).json({ error: 'يرجى اختيار الحلقة.' });
    return;
  }

  const rows = db
    .prepare(
      `
      SELECT
        s.id AS student_id,
        s.full_name,
        s.photo_url,
        s.status,
        ar.id AS record_id,
        ar.attendance_status,
        ar.recitation_status,
        ar.updated_at AS recorded_at,
        (SELECT COUNT(*) FROM attendance_records a2 WHERE a2.student_id = s.id AND a2.attendance_status = 'present') AS total_present,
        (SELECT COUNT(*) FROM attendance_records a2 WHERE a2.student_id = s.id AND a2.attendance_status = 'absent') AS total_absent
      FROM students s
      LEFT JOIN attendance_records ar ON ar.student_id = s.id AND ar.record_date = ?
      WHERE s.circle_id = ? AND s.status = 'active'
      ORDER BY s.full_name ASC
    `
    )
    .all(date, circleId);

  const alreadyRecordedCount = (rows as Array<{ record_id: string | null }>).filter(
    (r) => r.record_id !== null
  ).length;

  res.json({
    circle_id: circleId,
    date,
    already_recorded: alreadyRecordedCount > 0,
    already_recorded_count: alreadyRecordedCount,
    rows,
  });
});

adminRouter.post('/attendance', (req, res) => {
  const circleId = safeStr(req.body?.circle_id, 100);
  const date = isValidDate(req.body?.record_date) ? req.body.record_date : '';
  const overwrite = Boolean(req.body?.overwrite);
  const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];

  if (!circleId || !date || entries.length === 0) {
    res.status(400).json({ error: 'يرجى تحديد الحلقة والتاريخ وقائمة الطلاب.' });
    return;
  }

  const existingCountRow = db
    .prepare(
      'SELECT COUNT(*) AS cnt FROM attendance_records WHERE circle_id = ? AND record_date = ?'
    )
    .get(circleId, date) as { cnt: number };

  if (existingCountRow.cnt > 0 && !overwrite) {
    res.status(409).json({
      error: 'يوجد تسجيل حضور محفوظ لهذا اليوم بالفعل. هل ترغب في تحديثه؟',
      code: 'DUPLICATE_ATTENDANCE_DATE',
      existing_count: existingCountRow.cnt,
    });
    return;
  }

  const now = new Date().toISOString();
  const upsert = db.prepare(
    `INSERT INTO attendance_records
      (id, circle_id, student_id, record_date, attendance_status, recitation_status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(student_id, record_date) DO UPDATE SET
       circle_id = excluded.circle_id,
       attendance_status = excluded.attendance_status,
       recitation_status = excluded.recitation_status,
       updated_at = excluded.updated_at`
  );

  let saved = 0;
  db.exec('BEGIN TRANSACTION');
  try {
    for (const item of entries) {
      const studentId = safeStr(item?.student_id, 100);
      const att = item?.attendance_status === 'absent' ? 'absent' : 'present';
      const rec = item?.recitation_status === 'recited' ? 'recited' : 'not_recited';
      if (!studentId) continue;
      // Ensure student belongs to the specified circle
      const stu = db
        .prepare('SELECT id FROM students WHERE id = ? AND circle_id = ?')
        .get(studentId, circleId);
      if (!stu) continue;
      upsert.run(generateId(), circleId, studentId, date, att, rec, now, now);
      saved += 1;
    }
    logAudit(
      overwrite ? 'update' : 'create',
      'attendance',
      circleId,
      `حفظ سجل الحضور والتسميع ليوم ${date} (${saved} طالب)`
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.locals.syncCircleId = circleId;
  res.json({ ok: true, saved_count: saved, date });
});

adminRouter.get('/attendance/monthly', (req, res) => {
  const circleId = typeof req.query.circleId === 'string' ? req.query.circleId : '';
  const month =
    typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
      ? req.query.month
      : todayISO().slice(0, 7);

  if (!circleId) {
    res.status(400).json({ error: 'يرجى اختيار الحلقة.' });
    return;
  }

  const startDate = `${month}-01`;
  const endDate = `${month}-31`;

  const students = db
    .prepare(
      `
      SELECT
        s.id,
        s.full_name,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.student_id = s.id AND ar.circle_id = ? AND ar.record_date BETWEEN ? AND ? AND ar.attendance_status = 'present') AS present_count,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.student_id = s.id AND ar.circle_id = ? AND ar.record_date BETWEEN ? AND ? AND ar.attendance_status = 'absent') AS absent_count,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.student_id = s.id AND ar.circle_id = ? AND ar.record_date BETWEEN ? AND ? AND ar.recitation_status = 'recited') AS recited_count,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.student_id = s.id AND ar.circle_id = ? AND ar.record_date BETWEEN ? AND ? AND ar.recitation_status = 'not_recited') AS not_recited_count
      FROM students s
      WHERE s.circle_id = ? AND s.status != 'archived'
      ORDER BY s.full_name ASC
    `
    )
    .all(
      circleId,
      startDate,
      endDate,
      circleId,
      startDate,
      endDate,
      circleId,
      startDate,
      endDate,
      circleId,
      startDate,
      endDate,
      circleId
    );

  const records = db
    .prepare(
      `SELECT student_id, record_date, attendance_status, recitation_status
       FROM attendance_records
       WHERE circle_id = ? AND record_date BETWEEN ? AND ?
       ORDER BY record_date ASC`
    )
    .all(circleId, startDate, endDate);

  const dates = Array.from(
    new Set((records as Array<{ record_date: string }>).map((r) => r.record_date))
  ).sort();

  res.json({ circle_id: circleId, month, dates, students, records });
});

/* ---------------- EVALUATIONS ---------------- */

adminRouter.get('/evaluations', (req, res) => {
  const circleId = typeof req.query.circleId === 'string' ? req.query.circleId : '';
  const date = isValidDate(req.query.date) ? req.query.date : todayISO();

  if (!circleId) {
    res.status(400).json({ error: 'يرجى اختيار الحلقة.' });
    return;
  }

  const weekStart = getWeekStartISO(date);
  const monthStart = getMonthStartISO(date);

  const rows = db
    .prepare(
      `
      SELECT
        s.id AS student_id,
        s.full_name,
        s.photo_url,
        ev.id AS eval_id,
        ev.rating,
        ev.score,
        ev.note,
        ev.updated_at AS recorded_at,
        (SELECT ROUND(AVG(e2.score), 2) FROM evaluations e2 WHERE e2.student_id = s.id AND e2.record_date >= ?) AS week_avg,
        (SELECT ROUND(AVG(e2.score), 2) FROM evaluations e2 WHERE e2.student_id = s.id AND e2.record_date >= ?) AS month_avg
      FROM students s
      LEFT JOIN evaluations ev ON ev.student_id = s.id AND ev.record_date = ?
      WHERE s.circle_id = ? AND s.status = 'active'
      ORDER BY s.full_name ASC
    `
    )
    .all(weekStart, monthStart, date, circleId);

  res.json({ circle_id: circleId, date, rows });
});

adminRouter.post('/evaluations', (req, res) => {
  const circleId = safeStr(req.body?.circle_id, 100);
  const date = isValidDate(req.body?.record_date) ? req.body.record_date : '';
  const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];

  if (!circleId || !date || entries.length === 0) {
    res.status(400).json({ error: 'يرجى تحديد الحلقة والتاريخ والتقييمات.' });
    return;
  }

  const now = new Date().toISOString();
  const upsertWithNote = db.prepare(
    `INSERT INTO evaluations (id, circle_id, student_id, record_date, rating, score, note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(student_id, record_date) DO UPDATE SET
       circle_id = excluded.circle_id,
       rating = excluded.rating,
       score = excluded.score,
       note = excluded.note,
       updated_at = excluded.updated_at`
  );
  const upsertKeepNote = db.prepare(
    `INSERT INTO evaluations (id, circle_id, student_id, record_date, rating, score, note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, '', ?, ?)
     ON CONFLICT(student_id, record_date) DO UPDATE SET
       circle_id = excluded.circle_id,
       rating = excluded.rating,
       score = excluded.score,
       updated_at = excluded.updated_at`
  );

  let saved = 0;
  db.exec('BEGIN TRANSACTION');
  try {
    for (const item of entries) {
      const studentId = safeStr(item?.student_id, 100);
      const rating = typeof item?.rating === 'string' ? item.rating : '';
      const score = RATING_SCORES[rating];
      const hasNote = item && Object.prototype.hasOwnProperty.call(item, 'note');
      if (!studentId || !score) continue;
      const stu = db
        .prepare('SELECT id FROM students WHERE id = ? AND circle_id = ?')
        .get(studentId, circleId);
      if (!stu) continue;
      if (hasNote) {
        upsertWithNote.run(generateId(), circleId, studentId, date, rating, score, safeStr(item.note, 300), now, now);
      } else {
        upsertKeepNote.run(generateId(), circleId, studentId, date, rating, score, now, now);
      }
      saved += 1;
    }
    logAudit('upsert', 'evaluation', circleId, `حفظ التقييم اليومي ليوم ${date} (${saved} طالب)`);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.locals.syncCircleId = circleId;
  res.json({ ok: true, saved_count: saved, date });
});

/* ---------------- POINTS LEDGER ---------------- */

adminRouter.get('/points', (req, res) => {
  const circleId = typeof req.query.circleId === 'string' ? req.query.circleId : 'all';
  const studentId = typeof req.query.studentId === 'string' ? req.query.studentId : 'all';
  const includeVoided = req.query.includeVoided === '1';

  const where: string[] = [];
  const params: string[] = [];

  if (circleId && circleId !== 'all') {
    where.push('pt.circle_id = ?');
    params.push(circleId);
  }
  if (studentId && studentId !== 'all') {
    where.push('pt.student_id = ?');
    params.push(studentId);
  }
  if (!includeVoided) {
    where.push('pt.is_voided = 0');
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const transactions = db
    .prepare(
      `
      SELECT pt.*, s.full_name AS student_name, c.name AS circle_name
      FROM point_transactions pt
      JOIN students s ON s.id = pt.student_id
      JOIN circles c ON c.id = pt.circle_id
      ${whereClause}
      ORDER BY pt.transaction_date DESC, pt.created_at DESC
      LIMIT 200
    `
    )
    .all(...params);

  res.json({ transactions });
});

adminRouter.post('/points', (req, res) => {
  const studentId = safeStr(req.body?.student_id, 100);
  const rawAmount = Number(req.body?.amount);
  const reason = safeStr(req.body?.reason, 300);
  const txDate = isValidDate(req.body?.transaction_date) ? req.body.transaction_date : todayISO();
  const idempotencyKey = safeStr(req.body?.idempotency_key, 120) || null;

  if (!studentId || !Number.isInteger(rawAmount) || rawAmount === 0) {
    res.status(400).json({ error: 'يرجى اختيار الطالب وإدخال عدد نقاط صحيح غير صفري.' });
    return;
  }

  if (Math.abs(rawAmount) > 100000) {
    res.status(400).json({ error: 'عدد النقاط في العملية الواحدة مرتفع جداً.' });
    return;
  }

  if (rawAmount < 0 && getSetting('allow_negative_points', '1') !== '1') {
    res.status(403).json({ error: 'خصم النقاط معطل حالياً من إعدادات النظام.' });
    return;
  }

  if (idempotencyKey) {
    const existing = db
      .prepare('SELECT id FROM point_transactions WHERE idempotency_key = ?')
      .get(idempotencyKey);
    if (existing) {
      res.status(200).json({ duplicate_ignored: true, transaction_id: (existing as { id: string }).id });
      return;
    }
  }

  const student = db
    .prepare('SELECT id, full_name, circle_id FROM students WHERE id = ?')
    .get(studentId) as { id: string; full_name: string; circle_id: string } | undefined;
  if (!student) {
    res.status(404).json({ error: 'الطالب غير موجود.' });
    return;
  }

  const id = generateId();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO point_transactions
      (id, circle_id, student_id, amount, reason, transaction_date, idempotency_key, is_voided, void_reason, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, '', ?, ?)`
  ).run(id, student.circle_id, student.id, rawAmount, reason, txDate, idempotencyKey, now, now);

  logAudit(
    rawAmount > 0 ? 'points_add' : 'points_deduct',
    'points',
    id,
    `${rawAmount > 0 ? 'إضافة' : 'خصم'} ${Math.abs(rawAmount)} نقطة للطالب ${student.full_name}${reason ? ` — ${reason}` : ''}`
  );

  const balanceRow = db
    .prepare(
      'SELECT COALESCE(SUM(amount), 0) AS total FROM point_transactions WHERE student_id = ? AND is_voided = 0'
    )
    .get(studentId) as { total: number };

  const transaction = db
    .prepare(
      'SELECT pt.*, s.full_name AS student_name, c.name AS circle_name FROM point_transactions pt JOIN students s ON s.id = pt.student_id JOIN circles c ON c.id = pt.circle_id WHERE pt.id = ?'
    )
    .get(id);

  res.locals.syncCircleId = student.circle_id;
  res.status(201).json({ transaction, new_balance: balanceRow.total });
});

adminRouter.post('/points/:id/void', (req, res) => {
  const id = String(req.params.id);
  const voidReason = safeStr(req.body?.void_reason, 300) || 'تصحيح إداري';
  const replacementAmountRaw = req.body?.replacement_amount;

  const existing = db
    .prepare('SELECT * FROM point_transactions WHERE id = ?')
    .get(id) as
    | {
        id: string;
        circle_id: string;
        student_id: string;
        amount: number;
        reason: string;
        transaction_date: string;
        is_voided: number;
      }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'العملية غير موجودة.' });
    return;
  }
  if (existing.is_voided === 1) {
    res.status(400).json({ error: 'هذه العملية ملغاة بالفعل.' });
    return;
  }

  const now = new Date().toISOString();
  db.exec('BEGIN TRANSACTION');
  try {
    db.prepare(
      'UPDATE point_transactions SET is_voided = 1, void_reason = ?, updated_at = ? WHERE id = ?'
    ).run(voidReason, now, id);

    let replacementId: string | null = null;
    if (
      replacementAmountRaw !== undefined &&
      replacementAmountRaw !== null &&
      replacementAmountRaw !== ''
    ) {
      const repAmt = Number(replacementAmountRaw);
      if (Number.isInteger(repAmt) && repAmt !== 0 && Math.abs(repAmt) <= 100000) {
        replacementId = generateId();
        const repReason = safeStr(req.body?.replacement_reason, 300) || existing.reason;
        db.prepare(
          `INSERT INTO point_transactions
            (id, circle_id, student_id, amount, reason, transaction_date, is_voided, void_reason, corrected_from_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, '', ?, ?, ?)`
        ).run(
          replacementId,
          existing.circle_id,
          existing.student_id,
          repAmt,
          repReason,
          existing.transaction_date,
          id,
          now,
          now
        );
      }
    }

    logAudit(
      'points_void',
      'points',
      id,
      `إلغاء عملية نقاط بقيمة ${existing.amount} — السبب: ${voidReason}${replacementId ? ' مع إنشاء عملية مصححة' : ''}`
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.locals.syncCircleId = existing.circle_id;
  res.json({ ok: true });
});

/* ---------------- STAR OF THE WEEK ---------------- */

adminRouter.get('/stars', (req, res) => {
  const circleId = typeof req.query.circleId === 'string' ? req.query.circleId : 'all';
  const where = circleId && circleId !== 'all' ? 'WHERE sw.circle_id = ?' : '';
  const params = circleId && circleId !== 'all' ? [circleId] : [];

  const stars = db
    .prepare(
      `
      SELECT sw.*, s.full_name AS student_name, s.photo_url AS student_photo_url, c.name AS circle_name
      FROM star_of_week sw
      JOIN students s ON s.id = sw.student_id
      JOIN circles c ON c.id = sw.circle_id
      ${where}
      ORDER BY sw.is_current DESC, sw.week_start_date DESC, sw.created_at DESC
    `
    )
    .all(...params);

  res.json({ stars });
});

adminRouter.post('/stars', (req, res) => {
  const circleId = safeStr(req.body?.circle_id, 100);
  const studentId = safeStr(req.body?.student_id, 100);
  const weekLabel = safeStr(req.body?.week_label, 120);
  const weekStart = isValidDate(req.body?.week_start_date)
    ? req.body.week_start_date
    : getWeekStartISO();
  const weekEnd = isValidDate(req.body?.week_end_date) ? req.body.week_end_date : todayISO();
  const photoUrl = safePhotoUrl(req.body?.photo_url);
  const enhancedPhotoUrl = safePhotoUrl(req.body?.enhanced_photo_url);
  const encouragement = safeStr(req.body?.encouragement, 350);
  const prevStar = db
    .prepare(
      'SELECT design_template FROM star_of_week WHERE circle_id = ? ORDER BY created_at DESC LIMIT 1'
    )
    .get(circleId) as { design_template?: string } | undefined;
  const designTemplate = safeStarTemplate(req.body?.design_template, prevStar?.design_template);
  const showPhoto = req.body?.show_photo === false || req.body?.show_photo === 0 ? 0 : 1;

  if (!circleId || !studentId || !weekLabel) {
    res.status(400).json({ error: 'يرجى تحديد الحلقة والطالب وتسمية الأسبوع.' });
    return;
  }

  const student = db
    .prepare('SELECT id, full_name, circle_id, photo_url FROM students WHERE id = ? AND circle_id = ?')
    .get(studentId, circleId) as
    | { id: string; full_name: string; circle_id: string; photo_url: string }
    | undefined;
  if (!student) {
    res.status(400).json({ error: 'الطالب غير موجود داخل هذه الحلقة.' });
    return;
  }

  const id = generateId();
  const now = new Date().toISOString();
  const finalPhoto = photoUrl || student.photo_url;

  db.exec('BEGIN TRANSACTION');
  try {
    // Demote previous current star in this circle WITHOUT deleting history or student photos
    db.prepare('UPDATE star_of_week SET is_current = 0 WHERE circle_id = ? AND is_current = 1').run(
      circleId
    );

    db.prepare(
      `INSERT INTO star_of_week
        (id, circle_id, student_id, week_label, week_start_date, week_end_date, photo_url, enhanced_photo_url, encouragement, design_template, show_photo, is_current, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(
      id,
      circleId,
      studentId,
      weekLabel,
      weekStart,
      weekEnd,
      finalPhoto,
      enhancedPhotoUrl,
      encouragement,
      designTemplate,
      showPhoto,
      now
    );

    logAudit('create', 'star_of_week', id, `اعتماد ${student.full_name} نجماً للأسبوع (${weekLabel})`);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.locals.syncCircleId = circleId;
  const star = db
    .prepare(
      'SELECT sw.*, s.full_name AS student_name, s.photo_url AS student_photo_url, c.name AS circle_name FROM star_of_week sw JOIN students s ON s.id = sw.student_id JOIN circles c ON c.id = sw.circle_id WHERE sw.id = ?'
    )
    .get(id);
  res.status(201).json({ star });
});

adminRouter.put('/stars/:id', (req, res) => {
  const id = String(req.params.id);
  const existing = db.prepare('SELECT * FROM star_of_week WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'السجل غير موجود.' });
    return;
  }

  const designTemplate =
    req.body?.design_template !== undefined
      ? safeStarTemplate(req.body.design_template)
      : String(existing.design_template || 'royal_emerald');
  const showPhoto =
    req.body?.show_photo !== undefined
      ? (req.body.show_photo === false || req.body.show_photo === 0 ? 0 : 1)
      : Number(existing.show_photo ?? 1);
  const encouragement =
    req.body?.encouragement !== undefined
      ? safeStr(req.body.encouragement, 350)
      : String(existing.encouragement || '');
  const weekLabel =
    req.body?.week_label !== undefined
      ? safeStr(req.body.week_label, 120) || String(existing.week_label)
      : String(existing.week_label);
  const incomingPhoto = safePhotoUrl(req.body?.photo_url);
  const finalPhoto = incomingPhoto || String(existing.photo_url || '');

  db.prepare(
    `UPDATE star_of_week
     SET week_label = ?, photo_url = ?, encouragement = ?, design_template = ?, show_photo = ?
     WHERE id = ?`
  ).run(weekLabel, finalPhoto, encouragement, designTemplate, showPhoto, id);

  res.locals.syncCircleId = String(existing.circle_id);
  logAudit('update', 'star_of_week', id, `تحديث بطاقة نجم الأسبوع (${weekLabel})`);
  const star = db
    .prepare(
      'SELECT sw.*, s.full_name AS student_name, s.photo_url AS student_photo_url, c.name AS circle_name FROM star_of_week sw JOIN students s ON s.id = sw.student_id JOIN circles c ON c.id = sw.circle_id WHERE sw.id = ?'
    )
    .get(id);
  res.json({ star });
});

adminRouter.delete('/stars/:id', (req, res) => {
  const id = String(req.params.id);
  const existing = db.prepare('SELECT id, circle_id, is_current FROM star_of_week WHERE id = ?').get(id) as
    | { id: string; circle_id: string; is_current: number }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'السجل غير موجود.' });
    return;
  }
  db.prepare('DELETE FROM star_of_week WHERE id = ?').run(id);
  if (existing.is_current === 1) {
    const latest = db
      .prepare('SELECT id FROM star_of_week WHERE circle_id = ? ORDER BY week_start_date DESC, created_at DESC LIMIT 1')
      .get(existing.circle_id) as { id: string } | undefined;
    if (latest) {
      db.prepare('UPDATE star_of_week SET is_current = 1 WHERE id = ?').run(latest.id);
    }
  }
  res.locals.syncCircleId = existing.circle_id;
  logAudit('delete', 'star_of_week', id, 'حذف سجل نجم أسبوع');
  res.json({ ok: true });
});

/* ---------------- REPORTS ---------------- */

adminRouter.get('/reports', (req, res) => {
  const circleId = typeof req.query.circleId === 'string' ? req.query.circleId : 'all';
  const period = typeof req.query.period === 'string' ? req.query.period : 'monthly';
  const today = todayISO();

  let from = typeof req.query.from === 'string' && isValidDate(req.query.from) ? req.query.from : '';
  let to = typeof req.query.to === 'string' && isValidDate(req.query.to) ? req.query.to : today;

  if (period === 'daily') {
    from = today;
    to = today;
  } else if (period === 'weekly') {
    from = getWeekStartISO(today);
    to = today;
  } else if (period === 'monthly') {
    from = getMonthStartISO(today);
    to = today;
  } else if (!from) {
    from = getMonthStartISO(today);
  }

  const circleFilter = circleId && circleId !== 'all' ? 'AND s.circle_id = ?' : '';
  const circleParams = circleId && circleId !== 'all' ? [circleId] : [];

  const studentReports = db
    .prepare(
      `
      SELECT
        s.id,
        s.full_name,
        s.circle_id,
        c.name AS circle_name,
        s.status,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.student_id = s.id AND ar.record_date BETWEEN ? AND ? AND ar.attendance_status = 'present') AS present_days,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.student_id = s.id AND ar.record_date BETWEEN ? AND ? AND ar.attendance_status = 'absent') AS absent_days,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.student_id = s.id AND ar.record_date BETWEEN ? AND ? AND ar.recitation_status = 'recited') AS recited_days,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.student_id = s.id AND ar.record_date BETWEEN ? AND ? AND ar.recitation_status = 'not_recited') AS not_recited_days,
        (SELECT ROUND(AVG(ev.score), 2) FROM evaluations ev WHERE ev.student_id = s.id AND ev.record_date BETWEEN ? AND ?) AS avg_eval_score,
        (SELECT COUNT(*) FROM evaluations ev WHERE ev.student_id = s.id AND ev.record_date BETWEEN ? AND ?) AS eval_count,
        COALESCE((SELECT SUM(pt.amount) FROM point_transactions pt WHERE pt.student_id = s.id AND pt.is_voided = 0 AND pt.transaction_date BETWEEN ? AND ?), 0) AS period_points,
        COALESCE((SELECT SUM(pt.amount) FROM point_transactions pt WHERE pt.student_id = s.id AND pt.is_voided = 0), 0) AS total_points,
        (SELECT COUNT(*) FROM star_of_week sw WHERE sw.student_id = s.id) AS star_count,
        (SELECT COUNT(*) FROM student_badges sb WHERE sb.student_id = s.id) AS badges_count
      FROM students s
      JOIN circles c ON c.id = s.circle_id
      WHERE s.status != 'archived' AND c.is_archived = 0 ${circleFilter}
      ORDER BY period_points DESC, total_points DESC, s.full_name ASC
    `
    )
    .all(from, to, from, to, from, to, from, to, from, to, from, to, from, to, ...circleParams);

  const circlesWhere = circleId && circleId !== 'all' ? 'AND c.id = ?' : '';
  const circleReports = db
    .prepare(
      `
      SELECT
        c.id,
        c.name,
        c.schedule,
        (SELECT COUNT(*) FROM students s WHERE s.circle_id = c.id AND s.status = 'active') AS student_count,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.circle_id = c.id AND ar.record_date BETWEEN ? AND ? AND ar.attendance_status = 'present') AS present_total,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.circle_id = c.id AND ar.record_date BETWEEN ? AND ? AND ar.attendance_status = 'absent') AS absent_total,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.circle_id = c.id AND ar.record_date BETWEEN ? AND ? AND ar.recitation_status = 'recited') AS recited_total,
        (SELECT ROUND(AVG(ev.score), 2) FROM evaluations ev WHERE ev.circle_id = c.id AND ev.record_date BETWEEN ? AND ?) AS avg_eval_score,
        COALESCE((SELECT SUM(pt.amount) FROM point_transactions pt WHERE pt.circle_id = c.id AND pt.is_voided = 0 AND pt.transaction_date BETWEEN ? AND ?), 0) AS period_points,
        COALESCE((SELECT SUM(pt.amount) FROM point_transactions pt WHERE pt.circle_id = c.id AND pt.is_voided = 0), 0) AS total_points
      FROM circles c
      WHERE c.is_archived = 0 ${circlesWhere}
      ORDER BY c.sort_order ASC, c.created_at ASC
    `
    )
    .all(from, to, from, to, from, to, from, to, from, to, ...circleParams) as Array<Record<string, unknown>>;

  const enrichedCircleReports = circleReports.map((cr) => {
    const p = Number(cr.present_total) || 0;
    const a = Number(cr.absent_total) || 0;
    const total = p + a;
    const topPointsStudent = db
      .prepare(
        `
        SELECT s.full_name, COALESCE(SUM(pt.amount), 0) AS pts
        FROM students s
        LEFT JOIN point_transactions pt ON pt.student_id = s.id AND pt.is_voided = 0 AND pt.transaction_date BETWEEN ? AND ?
        WHERE s.circle_id = ? AND s.status = 'active'
        GROUP BY s.id
        ORDER BY pts DESC, s.full_name ASC
        LIMIT 1
      `
      )
      .get(from, to, String(cr.id));

    return {
      ...cr,
      attendance_rate: total > 0 ? Math.round((p / total) * 100) : null,
      absence_rate: total > 0 ? Math.round((a / total) * 100) : null,
      top_student: topPointsStudent || null,
    };
  });

  res.json({
    period,
    from,
    to,
    circle_id: circleId,
    student_reports: studentReports,
    circle_reports: enrichedCircleReports,
  });
});

/* ---------------- SETTINGS & SECURITY ---------------- */

adminRouter.get('/settings', (_req, res) => {
  res.json({ settings: getAllSettingsMap() });
});

const ALLOWED_SETTING_KEYS = new Set([
  'site_name',
  'mosque_name',
  'logo_url',
  'welcome_title',
  'welcome_subtitle',
  'theme',
  'session_timeout_minutes',
  'show_attendance_to_parents',
  'show_recitation_to_parents',
  'show_evaluations_to_parents',
  'show_points_to_parents',
  'show_leaderboard_to_parents',
  'show_badges_to_parents',
  'show_student_join_date',
  'allow_negative_points',
  'default_point_presets',
  'max_photo_size_mb',
  'auto_backup_enabled',
]);

adminRouter.put('/settings', (req, res) => {
  const updates = req.body?.settings;
  if (!updates || typeof updates !== 'object') {
    res.status(400).json({ error: 'بيانات الإعدادات غير صالحة.' });
    return;
  }

  for (const [key, rawVal] of Object.entries(updates)) {
    if (!ALLOWED_SETTING_KEYS.has(key)) continue;
    let val = typeof rawVal === 'string' ? rawVal.trim().slice(0, 500) : String(rawVal);

    if (key === 'theme' && !ALLOWED_THEMES.includes(val as (typeof ALLOWED_THEMES)[number])) {
      val = 'dark';
    }
    if (key === 'logo_url') {
      val = safePhotoUrl(val) || '/src/assets/images/mosque_emblem_1798016809827.jpg';
    }
    if (key === 'session_timeout_minutes') {
      const n = Number(val);
      val = String(Number.isFinite(n) ? Math.min(Math.max(Math.round(n), 5), 240) : 30);
    }
    if (key === 'max_photo_size_mb') {
      // Legacy key ignored — artificial 5MB photo cap removed
      continue;
    }
    setSetting(key, val);
  }

  logAudit('update', 'settings', 'site', 'تحديث إعدادات المنصة');
  res.json({ settings: getAllSettingsMap() });
});

adminRouter.post('/settings/password', (req, res) => {
  const currentPassword =
    typeof req.body?.current_password === 'string' ? req.body.current_password : '';
  const newPassword = typeof req.body?.new_password === 'string' ? req.body.new_password : '';

  if (!currentPassword || !newPassword) {
    res.status(400).json({ error: 'يرجى إدخال كلمة المرور الحالية والجديدة.' });
    return;
  }
  if (newPassword.length < 4 || newPassword.length > 128) {
    res.status(400).json({ error: 'يجب أن تكون كلمة المرور الجديدة بين 4 و128 حرفاً.' });
    return;
  }

  const storedHash = getSetting('admin_password_hash', '');
  if (!verifyPassword(currentPassword, storedHash)) {
    res.status(401).json({ error: 'كلمة المرور الحالية غير صحيحة.' });
    return;
  }

  setSetting('admin_password_hash', hashPassword(newPassword));
  setSetting('is_default_password', '0');

  if (res.locals.sessionTokenHash) {
    revokeAllOtherSessions(String(res.locals.sessionTokenHash));
  }

  logAudit('update', 'security', 'password', 'تغيير كلمة مرور الإدارة');
  res.json({ ok: true, is_default_password: false });
});

/* ---------------- BACKUPS & AUDIT ---------------- */

adminRouter.get('/backups', (_req, res) => {
  const backups = db
    .prepare('SELECT id, filename, size_bytes, trigger_type, created_at FROM backups ORDER BY created_at DESC')
    .all();
  res.json({ backups });
});

adminRouter.post('/backups', (_req, res) => {
  const snap = createBackupSnapshot('manual');
  logAudit('backup', 'system', snap.id, 'إنشاء نسخة احتياطية يدوية');
  res.status(201).json({ backup: snap });
});

adminRouter.get('/backups/export', (_req, res) => {
  const data = exportFullBackupData();
  const filename = `quran-circles-backup-${todayISO()}.json`;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(JSON.stringify(data, null, 2));
});

adminRouter.get('/backups/:id/download', (req, res) => {
  const id = String(req.params.id);
  const row = db.prepare('SELECT filename FROM backups WHERE id = ?').get(id) as
    | { filename: string }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'النسخة الاحتياطية غير موجودة.' });
    return;
  }
  const safeName = path.basename(row.filename);
  const filePath = path.resolve(BACKUPS_DIR, safeName);
  if (!filePath.startsWith(BACKUPS_DIR + path.sep) || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'ملف النسخة الاحتياطية غير موجود.' });
    return;
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  res.sendFile(filePath);
});

adminRouter.post('/backups/restore', (req, res) => {
  const data = req.body?.data;
  if (!data || typeof data !== 'object' || !Array.isArray(data.circles) || !Array.isArray(data.students)) {
    res.status(400).json({ error: 'ملف النسخة الاحتياطية غير صالح.' });
    return;
  }

  const currentSummary = getDataHealthSummary();
  const incomingCounts = {
    circles: data.circles.length,
    students: data.students.length,
    attendance_records: Array.isArray(data.attendance_records) ? data.attendance_records.length : 0,
    evaluations: Array.isArray(data.evaluations) ? data.evaluations.length : 0,
    point_transactions: Array.isArray(data.point_transactions) ? data.point_transactions.length : 0,
    star_of_week: Array.isArray(data.star_of_week) ? data.star_of_week.length : 0,
    stored_images: Array.isArray(data.stored_images) ? data.stored_images.length : null,
  };

  if (req.body?.confirm_replace !== true) {
    res.status(400).json({
      error: 'مطلوب تأكيد صريح قبل استعادة النسخة الاحتياطية واستبدال البيانات الحالية.',
      code: 'CONFIRM_REQUIRED',
      current_counts: currentSummary.counts,
      incoming_counts: incomingCounts,
    });
    return;
  }

  if (
    currentSummary.counts.circles > 0 &&
    incomingCounts.circles === 0 &&
    req.body?.allow_empty_replace !== true
  ) {
    res.status(400).json({
      error: 'تم منع استعادة ملف فارغ لحماية البيانات الحالية.',
      code: 'EMPTY_BACKUP_BLOCKED',
    });
    return;
  }

  // Always snapshot before restoring
  const preRestoreBackup = createBackupSnapshot('auto');

  db.exec('BEGIN TRANSACTION');
  try {
    db.exec('DELETE FROM star_of_week;');
    db.exec('DELETE FROM student_badges;');
    db.exec('DELETE FROM point_transactions;');
    db.exec('DELETE FROM evaluations;');
    db.exec('DELETE FROM attendance_records;');
    db.exec('DELETE FROM students;');
    db.exec('DELETE FROM circles;');
    db.exec('DELETE FROM badges;');

    const insCircle = db.prepare(
      `INSERT OR REPLACE INTO circles
        (id, name, description, schedule, is_archived, sort_order, share_token, share_enabled, is_demo, version, admin_password_hash, admin_password_enabled, admin_password_updated_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const c of data.circles) {
      insCircle.run(
        c.id,
        c.name,
        c.description || '',
        c.schedule || '',
        c.is_archived ? 1 : 0,
        Number(c.sort_order) || 0,
        c.share_token || generateShareToken(),
        c.share_enabled === 0 ? 0 : 1,
        c.is_demo ? 1 : 0,
        Number(c.version) || 1,
        c.admin_password_hash || null,
        c.admin_password_enabled ? 1 : 0,
        c.admin_password_updated_at || null,
        c.created_at || new Date().toISOString(),
        c.updated_at || new Date().toISOString()
      );
    }

    const insStudent = db.prepare(
      `INSERT OR REPLACE INTO students
        (id, circle_id, full_name, photo_url, photo_original_url, photo_thumb_url, guardian_name, guardian_phone, join_date, supervisor_notes, status, is_demo, version, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const s of data.students) {
      insStudent.run(
        s.id,
        s.circle_id,
        s.full_name,
        s.photo_url || '',
        s.photo_original_url || s.photo_url || '',
        s.photo_thumb_url || s.photo_url || '',
        s.guardian_name || '',
        s.guardian_phone || '',
        s.join_date || todayISO(),
        s.supervisor_notes || '',
        ['active', 'paused', 'archived'].includes(s.status) ? s.status : 'active',
        s.is_demo ? 1 : 0,
        Number(s.version) || 1,
        s.created_at || new Date().toISOString(),
        s.updated_at || new Date().toISOString()
      );
    }

    if (Array.isArray(data.badges)) {
      const insBadge = db.prepare(
        'INSERT OR REPLACE INTO badges (id, title, description, icon, color, is_default, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      );
      for (const b of data.badges) {
        insBadge.run(
          b.id,
          b.title,
          b.description || '',
          b.icon || 'award',
          b.color || 'gold',
          b.is_default ? 1 : 0,
          b.created_at || new Date().toISOString()
        );
      }
    }

    if (Array.isArray(data.attendance_records)) {
      const insAtt = db.prepare(
        'INSERT OR REPLACE INTO attendance_records (id, circle_id, student_id, record_date, attendance_status, recitation_status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      );
      for (const a of data.attendance_records) {
        insAtt.run(
          a.id,
          a.circle_id,
          a.student_id,
          a.record_date,
          a.attendance_status,
          a.recitation_status,
          a.created_at || new Date().toISOString(),
          a.updated_at || new Date().toISOString()
        );
      }
    }

    if (Array.isArray(data.evaluations)) {
      const insEv = db.prepare(
        'INSERT OR REPLACE INTO evaluations (id, circle_id, student_id, record_date, rating, score, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      );
      for (const e of data.evaluations) {
        insEv.run(
          e.id,
          e.circle_id,
          e.student_id,
          e.record_date,
          e.rating,
          Number(e.score) || 3,
          e.note || '',
          e.created_at || new Date().toISOString(),
          e.updated_at || new Date().toISOString()
        );
      }
    }

    if (Array.isArray(data.point_transactions)) {
      const insPt = db.prepare(
        'INSERT OR REPLACE INTO point_transactions (id, circle_id, student_id, amount, reason, transaction_date, idempotency_key, is_voided, void_reason, corrected_from_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      );
      for (const p of data.point_transactions) {
        insPt.run(
          p.id,
          p.circle_id,
          p.student_id,
          Number(p.amount),
          p.reason || '',
          p.transaction_date || todayISO(),
          p.idempotency_key || null,
          p.is_voided ? 1 : 0,
          p.void_reason || '',
          p.corrected_from_id || null,
          p.created_at || new Date().toISOString(),
          p.updated_at || new Date().toISOString()
        );
      }
    }

    if (Array.isArray(data.student_badges)) {
      const insSb = db.prepare(
        'INSERT OR REPLACE INTO student_badges (id, circle_id, student_id, badge_id, reason, awarded_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      );
      for (const sb of data.student_badges) {
        insSb.run(
          sb.id,
          sb.circle_id,
          sb.student_id,
          sb.badge_id,
          sb.reason || '',
          sb.awarded_date || todayISO(),
          sb.created_at || new Date().toISOString()
        );
      }
    }

    if (Array.isArray(data.star_of_week)) {
      const insSw = db.prepare(
        `INSERT OR REPLACE INTO star_of_week
          (id, circle_id, student_id, week_label, week_start_date, week_end_date, photo_url, enhanced_photo_url, encouragement, design_template, show_photo, is_current, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const sw of data.star_of_week) {
        insSw.run(
          sw.id,
          sw.circle_id,
          sw.student_id,
          sw.week_label,
          sw.week_start_date,
          sw.week_end_date,
          sw.photo_url || '',
          sw.enhanced_photo_url || '',
          sw.encouragement || '',
          safeStarTemplate(sw.design_template),
          sw.show_photo === 0 || sw.show_photo === false ? 0 : 1,
          sw.is_current ? 1 : 0,
          sw.created_at || new Date().toISOString()
        );
      }
    }

    if (Array.isArray(data.settings)) {
      for (const item of data.settings) {
        if (item?.key && ALLOWED_SETTING_KEYS.has(String(item.key))) {
          setSetting(String(item.key), String(item.value ?? ''));
        }
      }
    }

    if (Array.isArray(data.stored_images)) {
      for (const img of data.stored_images) {
        if (!img?.filename || !isValidUploadFilename(String(img.filename)) || typeof img.data_base64 !== 'string') {
          continue;
        }
        try {
          const buf = Buffer.from(img.data_base64, 'base64');
          if (buf.length < 12 || buf.length > MAX_IMAGE_UPLOAD_BYTES) continue;
          const detected = detectImageExtension(buf);
          if (!detected) continue;
          saveUploadedImageVerified({
            filename: String(img.filename),
            mime: detected.mime,
            data: buf,
            isOriginal: img.is_original !== 0 && img.is_original !== false,
            parentFilename: img.parent_filename ? String(img.parent_filename) : null,
          });
        } catch (imgErr) {
          console.error('[restore image warning]', (imgErr as Error).message);
        }
      }
    }

    logAudit(
      'restore',
      'system',
      preRestoreBackup.id,
      `استعادة البيانات من نسخة احتياطية (حلقات: ${incomingCounts.circles}، طلاب: ${incomingCounts.students}، صور: ${incomingCounts.stored_images ?? 'محفوظة كما هي'})`
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'تعذر استعادة النسخة الاحتياطية: ' + (err as Error).message });
    return;
  }

  res.json({ ok: true, restored_counts: incomingCounts, pre_restore_backup: preRestoreBackup.filename });
});

adminRouter.get('/audit-logs', (_req, res) => {
  const logs = db
    .prepare('SELECT id, action, entity_type, entity_id, details, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 100')
    .all();
  res.json({ logs });
});

// Helper checks for serving uploaded image files cleanly
export function isValidUploadFilename(filename: string): boolean {
  return UUID_FILE_RE.test(filename);
}

export function resolveUploadPath(filename: string): string | null {
  if (!UUID_FILE_RE.test(filename)) return null;
  const target = path.resolve(UPLOADS_DIR, path.basename(filename));
  if (!target.startsWith(UPLOADS_DIR + path.sep)) return null;
  if (!fs.existsSync(target)) return null;
  try {
    if (fs.statSync(target).size <= 0) return null;
  } catch {
    return null;
  }
  return target;
}
