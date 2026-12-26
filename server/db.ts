import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
export const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');
export const DB_PATH = path.resolve(DATA_DIR, 'quran_circles.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(BACKUPS_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA busy_timeout = 5000;');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateId(): string {
  return crypto.randomUUID();
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getWeekStartISO(dateStr?: string): string {
  const d = dateStr ? new Date(`${dateStr}T12:00:00`) : new Date();
  // Week starts Saturday (6) in most Arab/Islamic mosque schedules
  const day = d.getDay(); // 0=Sun..6=Sat
  const diff = (day + 1) % 7; // Sat->0, Sun->1, ..., Fri->6
  d.setDate(d.getDate() - diff);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

export function getMonthStartISO(dateStr?: string): string {
  const d = dateStr ? new Date(`${dateStr}T12:00:00`) : new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

export const RATING_SCORES: Record<string, number> = {
  excellent: 5,
  very_good: 4,
  good: 3,
  acceptable: 2,
  unacceptable: 1,
};

export const APP_VERSION = '3.0.0';
export const ALLOWED_THEMES = ['dark', 'light', 'emerald', 'elegant', 'midnight'] as const;
export const STAR_DESIGN_TEMPLATES = [
  'royal_emerald',
  'sunny_sky',
  'warm_gold',
  'botanical_garden',
  'starry_night',
  'classic_ivory',
  'confetti_gold',
  'lantern_fest',
  'aqua_crown',
  'meadow_bloom',
] as const;

export type StarDesignTemplate = (typeof STAR_DESIGN_TEMPLATES)[number];

/**
 * Normalizes Eastern Arabic-Indic (٠-٩) and Persian (۰-۹) digits to ASCII (0-9)
 * while leaving all other characters untouched.
 */
export function normalizeDigits(input: string): string {
  return input
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0));
}

export const DEFAULT_SETTINGS: Record<string, string> = {
  site_name: 'حلقات القرآن',
  mosque_name: 'مسجد الرضوان',
  logo_url: '/src/assets/images/mosque_emblem_1798016809827.jpg',
  welcome_title: 'منصة حلقات تحفيظ القرآن الكريم',
  welcome_subtitle:
    'متابعة يومية هادئة ومنظمة لمسيرة أبنائنا في الحفظ والتسميع والحضور والأخلاق الكريمة.',
  theme: 'dark',
  sync_version: '1',
  session_timeout_minutes: '30',
  show_attendance_to_parents: '1',
  show_recitation_to_parents: '1',
  show_evaluations_to_parents: '1',
  show_points_to_parents: '1',
  show_leaderboard_to_parents: '1',
  show_badges_to_parents: '1',
  show_student_join_date: '1',
  allow_negative_points: '1',
  default_point_presets: JSON.stringify([5, 10, 15, 20, 50]),
  auto_backup_enabled: '1',
  is_default_password: '1',
};

const DEFAULT_BADGES = [
  {
    id: 'badge-distinguished',
    title: 'شارة الطالب المتميز',
    description: 'تُمنح للطالب المتفوق في الأداء العام والسلوك داخل الحلقة.',
    icon: 'award',
    color: 'gold',
  },
  {
    id: 'badge-diligent-hafiz',
    title: 'شارة الحافظ المجتهد',
    description: 'تُمنح لمن أظهر همة عالية في الحفظ الجديد والمراجعة المستمرة.',
    icon: 'book-open',
    color: 'emerald',
  },
  {
    id: 'badge-discipline',
    title: 'شارة الانضباط',
    description: 'تُمنح للطالب الملتزم بآداب الحلقة ومواعيدها والهدوء.',
    icon: 'shield-check',
    color: 'teal',
  },
  {
    id: 'badge-attendance',
    title: 'شارة الحضور المثالي',
    description: 'تُمنح لمن التزم بالحضور دون غياب طوال الفترة المحددة.',
    icon: 'calendar-check',
    color: 'emerald',
  },
  {
    id: 'badge-star-week',
    title: 'شارة نجم الأسبوع',
    description: 'تُمنح عند اختيار الطالب نجماً للأسبوع في حلقته.',
    icon: 'star',
    color: 'gold',
  },
  {
    id: 'badge-recitation',
    title: 'شارة التسميع المتقن',
    description: 'تُمنح لمن أتقن تسميعه وتلاوته بدرجة عالية من الضبط.',
    icon: 'check-circle',
    color: 'teal',
  },
];

export function generateShareToken(): string {
  return crypto.randomBytes(16).toString('base64url');
}

function ensureColumn(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      token_hash TEXT PRIMARY KEY,
      created_at INTEGER NOT NULL,
      last_active_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS circles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      schedule TEXT NOT NULL DEFAULT '',
      is_archived INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      share_token TEXT,
      share_enabled INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS students (
      id TEXT PRIMARY KEY,
      circle_id TEXT NOT NULL,
      full_name TEXT NOT NULL,
      photo_url TEXT NOT NULL DEFAULT '',
      guardian_name TEXT NOT NULL DEFAULT '',
      guardian_phone TEXT NOT NULL DEFAULT '',
      join_date TEXT NOT NULL,
      supervisor_notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'archived')),
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (circle_id) REFERENCES circles(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_students_circle ON students(circle_id);
    CREATE INDEX IF NOT EXISTS idx_students_status ON students(status);

    CREATE TABLE IF NOT EXISTS attendance_records (
      id TEXT PRIMARY KEY,
      circle_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      record_date TEXT NOT NULL,
      attendance_status TEXT NOT NULL CHECK (attendance_status IN ('present', 'absent')),
      recitation_status TEXT NOT NULL CHECK (recitation_status IN ('recited', 'not_recited')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(student_id, record_date),
      FOREIGN KEY (circle_id) REFERENCES circles(id) ON DELETE CASCADE,
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_attendance_circle_date ON attendance_records(circle_id, record_date);
    CREATE INDEX IF NOT EXISTS idx_attendance_student ON attendance_records(student_id);

    CREATE TABLE IF NOT EXISTS evaluations (
      id TEXT PRIMARY KEY,
      circle_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      record_date TEXT NOT NULL,
      rating TEXT NOT NULL CHECK (rating IN ('excellent', 'very_good', 'good', 'acceptable', 'unacceptable')),
      score INTEGER NOT NULL CHECK (score BETWEEN 1 AND 5),
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(student_id, record_date),
      FOREIGN KEY (circle_id) REFERENCES circles(id) ON DELETE CASCADE,
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_evaluations_circle_date ON evaluations(circle_id, record_date);
    CREATE INDEX IF NOT EXISTS idx_evaluations_student ON evaluations(student_id);

    CREATE TABLE IF NOT EXISTS point_transactions (
      id TEXT PRIMARY KEY,
      circle_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      amount INTEGER NOT NULL CHECK (amount != 0),
      reason TEXT NOT NULL DEFAULT '',
      transaction_date TEXT NOT NULL,
      idempotency_key TEXT UNIQUE,
      is_voided INTEGER NOT NULL DEFAULT 0,
      void_reason TEXT NOT NULL DEFAULT '',
      corrected_from_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (circle_id) REFERENCES circles(id) ON DELETE CASCADE,
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_points_circle_date ON point_transactions(circle_id, transaction_date);
    CREATE INDEX IF NOT EXISTS idx_points_student ON point_transactions(student_id);

    CREATE TABLE IF NOT EXISTS badges (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      icon TEXT NOT NULL DEFAULT 'award',
      color TEXT NOT NULL DEFAULT 'gold',
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS student_badges (
      id TEXT PRIMARY KEY,
      circle_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      badge_id TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      awarded_date TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (circle_id) REFERENCES circles(id) ON DELETE CASCADE,
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
      FOREIGN KEY (badge_id) REFERENCES badges(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_student_badges_student ON student_badges(student_id);
    CREATE INDEX IF NOT EXISTS idx_student_badges_circle ON student_badges(circle_id);

    CREATE TABLE IF NOT EXISTS star_of_week (
      id TEXT PRIMARY KEY,
      circle_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      week_label TEXT NOT NULL,
      week_start_date TEXT NOT NULL,
      week_end_date TEXT NOT NULL,
      photo_url TEXT NOT NULL DEFAULT '',
      enhanced_photo_url TEXT NOT NULL DEFAULT '',
      encouragement TEXT NOT NULL DEFAULT '',
      is_current INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (circle_id) REFERENCES circles(id) ON DELETE CASCADE,
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_star_circle_current ON star_of_week(circle_id, is_current);

    CREATE TABLE IF NOT EXISTS backups (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      trigger_type TEXT NOT NULL CHECK (trigger_type IN ('manual', 'auto')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT '',
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stored_images (
      id TEXT PRIMARY KEY,
      filename TEXT UNIQUE NOT NULL,
      mime TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      data BLOB NOT NULL,
      is_original INTEGER NOT NULL DEFAULT 1,
      parent_filename TEXT,
      created_at TEXT NOT NULL
    );
  `);

  // Safe additive migrations for existing databases
  ensureColumn('circles', 'share_token', 'TEXT');
  ensureColumn('circles', 'share_enabled', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('circles', 'is_demo', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('circles', 'version', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('circles', 'admin_password_hash', 'TEXT');
  ensureColumn('circles', 'admin_password_enabled', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('circles', 'admin_password_updated_at', 'TEXT');
  ensureColumn('students', 'is_demo', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('students', 'version', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('students', 'photo_original_url', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('students', 'photo_thumb_url', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('attendance_records', 'version', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('evaluations', 'version', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('star_of_week', 'design_template', "TEXT NOT NULL DEFAULT 'royal_emerald'");
  ensureColumn('star_of_week', 'show_photo', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('admin_sessions', 'role', "TEXT NOT NULL DEFAULT 'super_admin'");
  ensureColumn('admin_sessions', 'circle_id', 'TEXT');

  // Performance composite indexes for rapid dashboards & reports at scale
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_points_circle_student_void_date ON point_transactions(circle_id, student_id, is_voided, transaction_date);
    CREATE INDEX IF NOT EXISTS idx_att_student_circle_date ON attendance_records(student_id, circle_id, record_date DESC);
    CREATE INDEX IF NOT EXISTS idx_eval_student_circle_date ON evaluations(student_id, circle_id, record_date DESC);
    CREATE INDEX IF NOT EXISTS idx_sb_student_circle ON student_badges(student_id, circle_id);
    CREATE INDEX IF NOT EXISTS idx_star_student_circle ON star_of_week(student_id, circle_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_circle ON admin_sessions(circle_id);
  `);

  db.exec(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_circles_share_token ON circles(share_token) WHERE share_token IS NOT NULL;'
  );

  // Backfill share_token for any existing circle missing one
  const missingTokens = db
    .prepare('SELECT id FROM circles WHERE share_token IS NULL OR share_token = ?')
    .all('') as Array<{ id: string }>;
  const updateTokenStmt = db.prepare('UPDATE circles SET share_token = ? WHERE id = ?');
  for (const row of missingTokens) {
    updateTokenStmt.run(generateShareToken(), row.id);
  }

  const now = new Date().toISOString();

  // Seed default settings if missing
  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)'
  );
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    insertSetting.run(key, value, now);
  }

  // Ensure admin password hash is initialized securely on the server
  const envPass = process.env.ADMIN_PASSWORD?.trim();
  const existingHash = db
    .prepare('SELECT value FROM settings WHERE key = ?')
    .get('admin_password_hash') as { value: string } | undefined;

  if (envPass) {
    // Env password explicitly configured: keep hash synced when env overrides
    const upsert = db.prepare(
      'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
    );
    upsert.run('admin_password_hash', hashPassword(envPass), now);
    upsert.run('is_default_password', '0', now);
  } else if (!existingHash || !existingHash.value) {
    // Initialize default password requested by the platform owner ('121') stored only as scrypt hash
    const upsert = db.prepare(
      'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
    );
    upsert.run('admin_password_hash', hashPassword('121'), now);
    upsert.run('is_default_password', '1', now);
  }

  // Seed default honor badges catalog (metadata catalog, not fake student data)
  const insertBadge = db.prepare(
    'INSERT OR IGNORE INTO badges (id, title, description, icon, color, is_default, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)'
  );
  for (const badge of DEFAULT_BADGES) {
    insertBadge.run(badge.id, badge.title, badge.description, badge.icon, badge.color, now);
  }

  // Clean up expired sessions
  db.prepare('DELETE FROM admin_sessions WHERE expires_at < ?').run(Date.now());

  // One-time non-destructive v2 default theme switch to Dark Mode for existing installs
  if (getSetting('theme_v2_default_applied', '0') !== '1') {
    const curTheme = getSetting('theme', 'dark');
    if (curTheme === 'emerald' || !ALLOWED_THEMES.includes(curTheme as (typeof ALLOWED_THEMES)[number])) {
      setSetting('theme', 'dark');
    }
    setSetting('theme_v2_default_applied', '1');
  }

  // One-time non-destructive branding update to required names («حلقات القرآن» / «مسجد الرضوان»)
  if (getSetting('branding_v4_applied', '0') !== '1') {
    const curSite = getSetting('site_name', '');
    const curMosque = getSetting('mosque_name', '');
    if (!curSite || curSite === 'حلقات النور') setSetting('site_name', 'حلقات القرآن');
    if (!curMosque || curMosque === 'جامع النور' || curMosque === 'جامع الرضوان') {
      setSetting('mosque_name', 'مسجد الرضوان');
    }
    setSetting('branding_v3_applied', '1');
    setSetting('branding_v4_applied', '1');
  }

  // Automatic demo seeding disabled to prevent unexpected sample circles from ever appearing.
  // Existing circles and records in the database are always preserved untouched.
}

export function getSyncVersion(): number {
  const raw = getSetting('sync_version', '1');
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export function bumpSyncVersion(): number {
  const next = getSyncVersion() + 1;
  setSetting('sync_version', String(next));
  return next;
}

export function getSetting(key: string, fallback = ''): string {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : fallback;
}

export function setSetting(key: string, value: string): void {
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
  ).run(key, value, now);
}

export function getAllSettingsMap(): Record<string, string> {
  const rows = db.prepare('SELECT key, value FROM settings').all() as Array<{
    key: string;
    value: string;
  }>;
  const map: Record<string, string> = {};
  for (const row of rows) {
    if (row.key === 'admin_password_hash') continue;
    map[row.key] = row.value;
  }
  return map;
}

export function logAudit(
  action: string,
  entityType: string,
  entityId: string,
  details: string
): void {
  db.prepare(
    'INSERT INTO audit_logs (id, action, entity_type, entity_id, details, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(generateId(), action, entityType, entityId, details, new Date().toISOString());
}

export function getDemoCounts(): { circles: number; students: number } {
  const c = db.prepare('SELECT COUNT(*) as cnt FROM circles WHERE is_demo = 1').get() as {
    cnt: number;
  };
  const s = db.prepare('SELECT COUNT(*) as cnt FROM students WHERE is_demo = 1').get() as {
    cnt: number;
  };
  return { circles: c.cnt, students: s.cnt };
}

function shiftDateISO(baseISO: string, deltaDays: number): string {
  const d = new Date(`${baseISO}T12:00:00`);
  d.setDate(d.getDate() + deltaDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

export function seedDemoData(): {
  circles_created: number;
  students_created: number;
  message?: string;
} {
  if (process.env.ALLOW_DEMO_SEED !== 'true') {
    throw new Error('تم تعطيل إنشاء البيانات التجريبية لحماية قاعدة البيانات الحقيقية.');
  }
  const existingDemo = getDemoCounts();
  if (existingDemo.circles > 0 || existingDemo.students > 0) {
    return {
      circles_created: 0,
      students_created: 0,
      message: 'البيانات التجريبية مهيّأة مسبقاً',
    };
  }

  const now = new Date().toISOString();
  const today = todayISO();
  const weekStart = getWeekStartISO(today);
  const weekEnd = shiftDateISO(weekStart, 6);
  const prevWeekStart = shiftDateISO(weekStart, -7);
  const prevWeekEnd = shiftDateISO(weekStart, -1);

  const demoCircles = [
    {
      id: generateId(),
      name: 'حلقة الفجر المباركة',
      description: 'حلقة صباحية مركّزة على الحفظ المتقن وتثبيت الأجزاء والمراجعة اليومية بعد صلاة الفجر.',
      schedule: 'السبت إلى الخميس · بعد صلاة الفجر',
      sort_order: 1,
      students: [
        { name: 'عبدالرحمن خالد المنصور', guardian: 'خالد المنصور', joinOffset: -180, rating: 'excellent' as const, pts: 145, badgeId: 'badge-diligent-hafiz', note: 'مواظب على الورد اليومي ومتقن لأحكام التجويد' },
        { name: 'يوسف أحمد السليمان', guardian: 'أحمد السليمان', joinOffset: -150, rating: 'excellent' as const, pts: 120, badgeId: 'badge-recitation', note: 'تسميع متقن وهدوء مميز أثناء الحلقة' },
        { name: 'عمر فهد العتيبي', guardian: 'فهد العتيبي', joinOffset: -120, rating: 'very_good' as const, pts: 98, badgeId: 'badge-attendance', note: 'انضباط مستمر وحضور مبكر' },
        { name: 'بلال سعيد الغامدي', guardian: 'سعيد الغامدي', joinOffset: -90, rating: 'very_good' as const, pts: 82, badgeId: 'badge-discipline', note: 'تحسن واضح في مراجعة سورة البقرة' },
        { name: 'زيد محمد القحطاني', guardian: 'محمد القحطاني', joinOffset: -60, rating: 'good' as const, pts: 64, badgeId: null, note: 'همة طيبة ويبادر بالمراجعة' },
      ],
      starIndex: 0,
      prevStarIndex: 1,
      encouragement: 'ما شاء الله تبارك الله! تميّز عبدالرحمن هذا الأسبوع بحضور مبكر وتسميع متقن وأخلاق كريمة داخل الحلقة.',
      prevEncouragement: 'أبدع يوسف في إتقان المراجعة الأسبوعية ومساعدة زملائه بأدب وهدوء.',
    },
    {
      id: generateId(),
      name: 'حلقة العصر للناشئة',
      description: 'حلقة تربوية هادئة لتأسيس الناشئة على حب القرآن الكريم، وتصحيح التلاوة، وبناء عادة الحفظ اليومي.',
      schedule: 'الأحد إلى الخميس · بعد صلاة العصر',
      sort_order: 2,
      students: [
        { name: 'سالم ناصر الدوسري', guardian: 'ناصر الدوسري', joinOffset: -140, rating: 'excellent' as const, pts: 132, badgeId: 'badge-distinguished', note: 'نموذج مشرف في الأدب والإتقان' },
        { name: 'أنس إبراهيم الحربي', guardian: 'إبراهيم الحربي', joinOffset: -115, rating: 'very_good' as const, pts: 105, badgeId: 'badge-attendance', note: 'حضور منتظم وتفاعل إيجابي' },
        { name: 'معاذ طارق الزهراني', guardian: 'طارق الزهراني', joinOffset: -95, rating: 'very_good' as const, pts: 88, badgeId: 'badge-discipline', note: 'مبادرة طيبة في تصحيح التلاوة' },
        { name: 'حمزة عبدالله الشهري', guardian: 'عبدالله الشهري', joinOffset: -70, rating: 'good' as const, pts: 71, badgeId: null, note: 'تقدم مستمر في جزء عمّ' },
        { name: 'تميم ماجد الشمري', guardian: 'ماجد الشمري', joinOffset: -45, rating: 'acceptable' as const, pts: 45, badgeId: null, note: 'يحتاج إلى تثبيت المراجعة اليومية في المنزل' },
      ],
      starIndex: 0,
      prevStarIndex: 2,
      encouragement: 'بارك الله في سالم؛ أتمّ حفظه الأسبوعي بإتقان تام وكان قدوة طيبة لإخوانه في الحلقة.',
      prevEncouragement: 'تميّز معاذ بانضباطه وحرصه الدائم على تحسين مخارج الحروف.',
    },
  ];

  const insertCircle = db.prepare(
    `INSERT INTO circles (id, name, description, schedule, is_archived, sort_order, share_token, share_enabled, is_demo, created_at, updated_at)
     VALUES (?, ?, ?, ?, 0, ?, ?, 1, 1, ?, ?)`
  );
  const insertStudent = db.prepare(
    `INSERT INTO students (id, circle_id, full_name, photo_url, guardian_name, guardian_phone, join_date, supervisor_notes, status, is_demo, created_at, updated_at)
     VALUES (?, ?, ?, '', ?, '', ?, ?, 'active', 1, ?, ?)`
  );
  const insertAttendance = db.prepare(
    `INSERT OR IGNORE INTO attendance_records (id, circle_id, student_id, record_date, attendance_status, recitation_status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertEval = db.prepare(
    `INSERT OR IGNORE INTO evaluations (id, circle_id, student_id, record_date, rating, score, note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertPoint = db.prepare(
    `INSERT INTO point_transactions (id, circle_id, student_id, amount, reason, transaction_date, idempotency_key, is_voided, void_reason, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, '', ?, ?)`
  );
  const insertBadgeAward = db.prepare(
    `INSERT INTO student_badges (id, circle_id, student_id, badge_id, reason, awarded_date, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  const insertStar = db.prepare(
    `INSERT INTO star_of_week (id, circle_id, student_id, week_label, week_start_date, week_end_date, photo_url, enhanced_photo_url, encouragement, is_current, created_at)
     VALUES (?, ?, ?, ?, ?, ?, '', '', ?, ?, ?)`
  );

  let studentsCreated = 0;

  db.exec('BEGIN IMMEDIATE;');
  try {
    for (const c of demoCircles) {
      insertCircle.run(
        c.id,
        c.name,
        c.description,
        c.schedule,
        c.sort_order,
        generateShareToken(),
        now,
        now
      );

      const createdStudentIds: string[] = [];

      c.students.forEach((st, idx) => {
        const sid = generateId();
        createdStudentIds.push(sid);
        studentsCreated++;
        insertStudent.run(
          sid,
          c.id,
          st.name,
          st.guardian,
          shiftDateISO(today, st.joinOffset),
          `ملاحظة إشرافية تجريبية: ${st.note}`,
          now,
          now
        );

        // Last 6 days attendance & recitation
        for (let d = 5; d >= 0; d--) {
          const recDate = shiftDateISO(today, -d);
          const isAbsent = idx === 4 && d === 2;
          const recited = !isAbsent && !(idx === 3 && d === 1);
          insertAttendance.run(
            generateId(),
            c.id,
            sid,
            recDate,
            isAbsent ? 'absent' : 'present',
            recited ? 'recited' : 'not_recited',
            now,
            now
          );
        }

        // Evaluations across recent days
        const score = RATING_SCORES[st.rating] || 3;
        insertEval.run(generateId(), c.id, sid, today, st.rating, score, st.note, now, now);
        insertEval.run(
          generateId(),
          c.id,
          sid,
          shiftDateISO(today, -3),
          st.rating,
          score,
          'أداء مستقر في التسميع والمراجعة',
          now,
          now
        );

        // Split points across historical + this week + today so weekly/monthly/total leaderboards differ realistically
        const weeklyPart = Math.round(st.pts * 0.4);
        const monthlyPart = Math.round(st.pts * 0.35);
        const olderPart = st.pts - weeklyPart - monthlyPart;

        if (olderPart > 0) {
          insertPoint.run(
            generateId(),
            c.id,
            sid,
            olderPart,
            'نقاط تراكمية للالتزام والحفظ السابق',
            shiftDateISO(today, -35),
            `demo-${sid}-old`,
            now,
            now
          );
        }
        if (monthlyPart > 0) {
          insertPoint.run(
            generateId(),
            c.id,
            sid,
            monthlyPart,
            'إتمام المراجعة الشهرية بإتقان',
            shiftDateISO(today, -12),
            `demo-${sid}-month`,
            now,
            now
          );
        }
        if (weeklyPart > 0) {
          insertPoint.run(
            generateId(),
            c.id,
            sid,
            weeklyPart,
            'تسميع متقن وحضور مبكر هذا الأسبوع',
            today,
            `demo-${sid}-week`,
            now,
            now
          );
        }

        if (st.badgeId) {
          insertBadgeAward.run(
            generateId(),
            c.id,
            sid,
            st.badgeId,
            'تقديراً للتميز والالتزام في الحلقة',
            shiftDateISO(today, -2),
            now
          );
        }
      });

      // Previous week star
      insertStar.run(
        generateId(),
        c.id,
        createdStudentIds[c.prevStarIndex],
        `الأسبوع الماضي (${prevWeekStart})`,
        prevWeekStart,
        prevWeekEnd,
        c.prevEncouragement,
        0,
        now
      );

      // Current week star
      insertStar.run(
        generateId(),
        c.id,
        createdStudentIds[c.starIndex],
        `هذا الأسبوع (${weekStart})`,
        weekStart,
        weekEnd,
        c.encouragement,
        1,
        now
      );

      // Also award Star of Week badge to current star
      insertBadgeAward.run(
        generateId(),
        c.id,
        createdStudentIds[c.starIndex],
        'badge-star-week',
        'اختير نجماً للأسبوع في حلقته',
        today,
        now
      );
    }

    setSetting('demo_seeded_once', '1');
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  logAudit('DEMO_SEED', 'system', 'demo', `تمت تهيئة ${demoCircles.length} حلقات تجريبية و${studentsCreated} طلاب`);
  return { circles_created: demoCircles.length, students_created: studentsCreated };
}

export function clearDemoData(): {
  circles_deleted: number;
  students_deleted: number;
} {
  const before = getDemoCounts();
  db.exec('BEGIN IMMEDIATE;');
  try {
    // ON DELETE CASCADE clears attendance, evaluations, points, badges, and stars for demo circles/students
    db.prepare('DELETE FROM students WHERE is_demo = 1').run();
    db.prepare('DELETE FROM circles WHERE is_demo = 1').run();
    setSetting('demo_seeded_once', '1');
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
  logAudit(
    'DEMO_CLEAR',
    'system',
    'demo',
    `تم حذف البيانات التجريبية (${before.circles} حلقات، ${before.students} طلاب)`
  );
  return { circles_deleted: before.circles, students_deleted: before.students };
}

export function getDataHealthSummary(): {
  storage_engine: 'local_sqlite';
  is_shared_cloud_db: false;
  db_size_bytes: number;
  counts: Record<string, number>;
  demo_counts: { circles: number; students: number };
  latest_backup_at: string | null;
} {
  const countTable = (table: string): number => {
    const row = db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number } | undefined;
    return Number(row?.c || 0);
  };
  let dbSizeBytes = 0;
  try {
    dbSizeBytes = fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH).size : 0;
  } catch {
    dbSizeBytes = 0;
  }
  const latestBackup = db
    .prepare('SELECT created_at FROM backups ORDER BY created_at DESC LIMIT 1')
    .get() as { created_at: string } | undefined;

  return {
    storage_engine: 'local_sqlite',
    is_shared_cloud_db: false,
    db_size_bytes: dbSizeBytes,
    counts: {
      circles: countTable('circles'),
      students: countTable('students'),
      attendance_records: countTable('attendance_records'),
      evaluations: countTable('evaluations'),
      point_transactions: countTable('point_transactions'),
      star_of_week: countTable('star_of_week'),
      stored_images: countTable('stored_images'),
      backups: countTable('backups'),
      audit_logs: countTable('audit_logs'),
    },
    demo_counts: getDemoCounts(),
    latest_backup_at: latestBackup?.created_at || null,
  };
}

export function exportFullBackupData(): Record<string, unknown> {
  const settingsRows = db
    .prepare('SELECT key, value, updated_at FROM settings WHERE key != ?')
    .all('admin_password_hash');

  const storedImagesRows = db
    .prepare(
      'SELECT id, filename, mime, size_bytes, is_original, parent_filename, created_at, data FROM stored_images'
    )
    .all() as Array<{
    id: string;
    filename: string;
    mime: string;
    size_bytes: number;
    is_original: number;
    parent_filename: string | null;
    created_at: string;
    data: Uint8Array;
  }>;

  const storedImages = storedImagesRows.map((row) => ({
    id: row.id,
    filename: row.filename,
    mime: row.mime,
    size_bytes: row.size_bytes,
    is_original: row.is_original,
    parent_filename: row.parent_filename,
    created_at: row.created_at,
    data_base64: Buffer.from(row.data).toString('base64'),
  }));

  return {
    version: 2,
    exported_at: new Date().toISOString(),
    settings: settingsRows,
    circles: db.prepare('SELECT * FROM circles').all(),
    students: db.prepare('SELECT * FROM students').all(),
    attendance_records: db.prepare('SELECT * FROM attendance_records').all(),
    evaluations: db.prepare('SELECT * FROM evaluations').all(),
    point_transactions: db.prepare('SELECT * FROM point_transactions').all(),
    badges: db.prepare('SELECT * FROM badges').all(),
    student_badges: db.prepare('SELECT * FROM student_badges').all(),
    star_of_week: db.prepare('SELECT * FROM star_of_week').all(),
    stored_images: storedImages,
  };
}

export function createBackupSnapshot(triggerType: 'manual' | 'auto'): {
  id: string;
  filename: string;
  size_bytes: number;
  trigger_type: string;
  created_at: string;
} {
  const id = generateId();
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `backup-${triggerType}-${timestamp}.json`;
  const targetPath = path.resolve(BACKUPS_DIR, filename);
  if (!targetPath.startsWith(BACKUPS_DIR + path.sep)) {
    throw new Error('Invalid backup path');
  }
  const payload = JSON.stringify(exportFullBackupData(), null, 2);
  fs.writeFileSync(targetPath, payload, 'utf8');
  const sizeBytes = Buffer.byteLength(payload, 'utf8');
  const createdAt = new Date().toISOString();

  db.prepare(
    'INSERT INTO backups (id, filename, size_bytes, trigger_type, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(id, filename, sizeBytes, triggerType, createdAt);

  // Keep most recent 30 backup snapshots
  const old = db
    .prepare('SELECT id, filename FROM backups ORDER BY created_at DESC LIMIT -1 OFFSET 30')
    .all() as Array<{ id: string; filename: string }>;
  for (const row of old) {
    const oldPath = path.resolve(BACKUPS_DIR, path.basename(row.filename));
    if (oldPath.startsWith(BACKUPS_DIR + path.sep) && fs.existsSync(oldPath)) {
      fs.unlinkSync(oldPath);
    }
    db.prepare('DELETE FROM backups WHERE id = ?').run(row.id);
  }

  return { id, filename, size_bytes: sizeBytes, trigger_type: triggerType, created_at: createdAt };
}

export function saveStoredImage(params: {
  filename: string;
  mime: string;
  data: Buffer;
  isOriginal: boolean;
  parentFilename?: string | null;
}): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR REPLACE INTO stored_images
      (id, filename, mime, size_bytes, data, is_original, parent_filename, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    generateId(),
    params.filename,
    params.mime,
    params.data.length,
    params.data,
    params.isOriginal ? 1 : 0,
    params.parentFilename || null,
    now
  );
}

export function getStoredImage(
  filename: string
): { filename: string; mime: string; size_bytes: number; data: Uint8Array } | null {
  const row = db
    .prepare('SELECT filename, mime, size_bytes, data FROM stored_images WHERE filename = ?')
    .get(filename) as
    | { filename: string; mime: string; size_bytes: number; data: Uint8Array }
    | undefined;
  return row || null;
}
