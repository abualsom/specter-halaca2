import { Router } from 'express';
import {
  APP_VERSION,
  db,
  getMonthStartISO,
  getSetting,
  getSyncVersion,
  getWeekStartISO,
  todayISO,
} from '../db.ts';

export const publicRouter = Router();

function getPublicSettings() {
  return {
    site_name: getSetting('site_name', 'حلقات القرآن'),
    mosque_name: getSetting('mosque_name', 'مسجد الرضوان'),
    logo_url: getSetting('logo_url', '/src/assets/images/mosque_emblem_1798016809827.jpg'),
    welcome_title: getSetting('welcome_title', 'منصة حلقات تحفيظ القرآن الكريم'),
    welcome_subtitle: getSetting(
      'welcome_subtitle',
      'متابعة يومية هادئة ومنظمة لمسيرة أبنائنا في الحفظ والتسميع والحضور والأخلاق الكريمة.'
    ),
    theme: getSetting('theme', 'dark'),
    show_attendance_to_parents: getSetting('show_attendance_to_parents', '1') === '1',
    show_recitation_to_parents: getSetting('show_recitation_to_parents', '1') === '1',
    show_evaluations_to_parents: getSetting('show_evaluations_to_parents', '1') === '1',
    show_points_to_parents: getSetting('show_points_to_parents', '1') === '1',
    show_leaderboard_to_parents: getSetting('show_leaderboard_to_parents', '1') === '1',
    show_badges_to_parents: false,
    show_student_join_date: getSetting('show_student_join_date', '1') === '1',
  };
}

function resolveCircleByToken(token: string) {
  const clean = token.trim();
  if (!clean || clean.length < 8 || clean.length > 100) return null;
  return (
    (db
      .prepare(
        `SELECT id, name, description, schedule, created_at
         FROM circles
         WHERE share_token = ? AND share_enabled = 1 AND is_archived = 0`
      )
      .get(clean) as
      | { id: string; name: string; description: string; schedule: string; created_at: string }
      | undefined) || null
  );
}

// GET /api/public/version — App release & sync version check
publicRouter.get('/version', (_req, res) => {
  res.json({
    app_version: APP_VERSION,
    sync_version: getSyncVersion(),
  });
});

// GET /api/public/config — Minimal mosque branding ONLY (zero circle listing, zero student data)
publicRouter.get('/config', (_req, res) => {
  res.json({
    settings: getPublicSettings(),
    today: todayISO(),
    app_version: APP_VERSION,
    sync_version: getSyncVersion(),
  });
});

// GET /api/public/h/:token — Complete isolated parent showcase for ONE circle only
publicRouter.get('/h/:token', (req, res) => {
  const settings = getPublicSettings();
  const circle = resolveCircleByToken(String(req.params.token || ''));

  if (!circle) {
    res.status(404).json({
      error: 'رابط الحلقة غير صالح أو تم تعطيله أو تجديده من قِبل المشرف.',
      code: 'INVALID_SHARE_LINK',
    });
    return;
  }

  const circleId = circle.id;
  const today = todayISO();
  const weekStart = getWeekStartISO(today);
  const monthStart = getMonthStartISO(today);

  // Strictly omit guardian_name, guardian_phone, supervisor_notes
  const rawStudents = db
    .prepare(
      `
      SELECT
        s.id,
        s.full_name,
        s.photo_url,
        s.join_date,
        s.status,
        COALESCE((SELECT SUM(pt.amount) FROM point_transactions pt WHERE pt.student_id = s.id AND pt.circle_id = ? AND pt.is_voided = 0), 0) AS total_points,
        COALESCE((SELECT SUM(pt.amount) FROM point_transactions pt WHERE pt.student_id = s.id AND pt.circle_id = ? AND pt.is_voided = 0 AND pt.transaction_date >= ?), 0) AS week_points,
        COALESCE((SELECT SUM(pt.amount) FROM point_transactions pt WHERE pt.student_id = s.id AND pt.circle_id = ? AND pt.is_voided = 0 AND pt.transaction_date >= ?), 0) AS month_points,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.student_id = s.id AND ar.circle_id = ? AND ar.attendance_status = 'present') AS present_count,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.student_id = s.id AND ar.circle_id = ? AND ar.attendance_status = 'absent') AS absent_count,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.student_id = s.id AND ar.circle_id = ? AND ar.recitation_status = 'recited') AS recited_count,
        (SELECT ar.attendance_status FROM attendance_records ar WHERE ar.student_id = s.id AND ar.circle_id = ? ORDER BY ar.record_date DESC LIMIT 1) AS latest_attendance,
        (SELECT ar.recitation_status FROM attendance_records ar WHERE ar.student_id = s.id AND ar.circle_id = ? ORDER BY ar.record_date DESC LIMIT 1) AS latest_recitation,
        (SELECT ar.record_date FROM attendance_records ar WHERE ar.student_id = s.id AND ar.circle_id = ? ORDER BY ar.record_date DESC LIMIT 1) AS latest_att_date,
        (SELECT ar.attendance_status FROM attendance_records ar WHERE ar.student_id = s.id AND ar.record_date = ? LIMIT 1) AS today_attendance,
        (SELECT ar.recitation_status FROM attendance_records ar WHERE ar.student_id = s.id AND ar.record_date = ? LIMIT 1) AS today_recitation,
        (SELECT ev.rating FROM evaluations ev WHERE ev.student_id = s.id AND ev.record_date = ? LIMIT 1) AS today_rating,
        (SELECT ev.rating FROM evaluations ev WHERE ev.student_id = s.id AND ev.circle_id = ? ORDER BY ev.record_date DESC LIMIT 1) AS latest_rating,
        (SELECT ROUND(AVG(ev.score), 2) FROM evaluations ev WHERE ev.student_id = s.id AND ev.circle_id = ? AND ev.record_date >= ?) AS month_avg_score,
        (SELECT COUNT(*) FROM student_badges sb WHERE sb.student_id = s.id AND sb.circle_id = ?) AS badges_count,
        (SELECT COUNT(*) FROM star_of_week sw WHERE sw.student_id = s.id AND sw.circle_id = ?) AS star_count
      FROM students s
      WHERE s.circle_id = ? AND s.status != 'archived'
      ORDER BY total_points DESC, s.full_name ASC
    `
    )
    .all(
      circleId,
      circleId,
      weekStart,
      circleId,
      monthStart,
      circleId,
      circleId,
      circleId,
      circleId,
      circleId,
      circleId,
      today,
      today,
      today,
      circleId,
      circleId,
      monthStart,
      circleId,
      circleId,
      circleId
    ) as Array<Record<string, unknown>>;

  const students = rawStudents.map((s) => ({
    id: s.id,
    full_name: s.full_name,
    photo_url: s.photo_url,
    join_date: settings.show_student_join_date ? s.join_date : null,
    status: s.status,
    total_points: settings.show_points_to_parents ? s.total_points : null,
    week_points: settings.show_points_to_parents ? s.week_points : null,
    month_points: settings.show_points_to_parents ? s.month_points : null,
    present_count: settings.show_attendance_to_parents ? s.present_count : null,
    absent_count: settings.show_attendance_to_parents ? s.absent_count : null,
    recited_count: settings.show_recitation_to_parents ? s.recited_count : null,
    today_attendance: settings.show_attendance_to_parents ? (s.today_attendance || s.latest_attendance) : null,
    today_recitation: settings.show_recitation_to_parents ? (s.today_recitation || s.latest_recitation) : null,
    attendance_is_today: Boolean(s.today_attendance),
    latest_att_date: settings.show_attendance_to_parents ? s.latest_att_date : null,
    today_rating: settings.show_evaluations_to_parents ? (s.today_rating || s.latest_rating) : null,
    rating_is_today: Boolean(s.today_rating),
    month_avg_score: settings.show_evaluations_to_parents ? s.month_avg_score : null,
    badges_count: null,
    star_count: s.star_count,
  }));

  const currentStar = db
    .prepare(
      `
      SELECT sw.id, sw.student_id, sw.week_label, sw.week_start_date, sw.week_end_date,
             sw.photo_url, sw.enhanced_photo_url, sw.encouragement, sw.design_template, sw.show_photo, sw.created_at,
             s.full_name AS student_name, s.photo_url AS student_photo_url
      FROM star_of_week sw
      JOIN students s ON s.id = sw.student_id
      WHERE sw.circle_id = ? AND sw.is_current = 1
      ORDER BY sw.created_at DESC
      LIMIT 1
    `
    )
    .get(circleId);

  const pastStars: unknown[] = [];
  const recentAchievements: unknown[] = [];

  const circleStats = db
    .prepare(
      `
      SELECT
        (SELECT COUNT(*) FROM students WHERE circle_id = ? AND status = 'active') AS active_count,
        (SELECT COUNT(*) FROM attendance_records WHERE circle_id = ? AND record_date >= ? AND attendance_status = 'present') AS week_present,
        (SELECT COUNT(*) FROM attendance_records WHERE circle_id = ? AND record_date >= ?) AS week_total_att,
        (SELECT COUNT(*) FROM attendance_records WHERE circle_id = ? AND record_date >= ? AND recitation_status = 'recited') AS week_recited,
        (SELECT ROUND(AVG(score), 2) FROM evaluations WHERE circle_id = ? AND record_date >= ?) AS month_avg_score,
        (SELECT COALESCE(SUM(amount), 0) FROM point_transactions WHERE circle_id = ? AND is_voided = 0) AS total_points,
        (SELECT COUNT(*) FROM student_badges WHERE circle_id = ?) AS total_badges
    `
    )
    .get(
      circleId,
      circleId,
      weekStart,
      circleId,
      weekStart,
      circleId,
      weekStart,
      circleId,
      monthStart,
      circleId,
      circleId
    ) as {
    active_count: number;
    week_present: number;
    week_total_att: number;
    week_recited: number;
    month_avg_score: number | null;
    total_points: number;
    total_badges: number;
  };

  res.json({
    settings,
    today,
    week_start: weekStart,
    circle,
    stats: {
      active_count: circleStats.active_count,
      week_attendance_rate:
        settings.show_attendance_to_parents && circleStats.week_total_att > 0
          ? Math.round((circleStats.week_present / circleStats.week_total_att) * 100)
          : null,
      week_recited: settings.show_recitation_to_parents ? circleStats.week_recited : null,
      month_avg_score: settings.show_evaluations_to_parents ? circleStats.month_avg_score : null,
      total_points: settings.show_points_to_parents ? circleStats.total_points : null,
      total_badges: null,
    },
    current_star: currentStar || null,
    past_stars: pastStars,
    recent_achievements: recentAchievements,
    students,
  });
});

// GET /api/public/h/:token/leaderboard?period=weekly|monthly|total
publicRouter.get('/h/:token/leaderboard', (req, res) => {
  const settings = getPublicSettings();
  const circle = resolveCircleByToken(String(req.params.token || ''));
  if (!circle) {
    res.status(404).json({ error: 'رابط الحلقة غير صالح.' });
    return;
  }

  if (!settings.show_leaderboard_to_parents || !settings.show_points_to_parents) {
    res.json({ settings, hidden: true, entries: [] });
    return;
  }

  const period = typeof req.query.period === 'string' ? req.query.period : 'total';
  const today = todayISO();
  const weekStart = getWeekStartISO(today);
  const monthStart = getMonthStartISO(today);

  let dateClause = '';
  const pointParams: string[] = [circle.id];
  if (period === 'weekly') {
    dateClause = 'AND pt.transaction_date >= ?';
    pointParams.push(weekStart);
  } else if (period === 'monthly') {
    dateClause = 'AND pt.transaction_date >= ?';
    pointParams.push(monthStart);
  }

  const entries = db
    .prepare(
      `
      SELECT
        s.id,
        s.full_name,
        s.photo_url,
        COALESCE((
          SELECT SUM(pt.amount)
          FROM point_transactions pt
          WHERE pt.student_id = s.id AND pt.circle_id = ? AND pt.is_voided = 0 ${dateClause}
        ), 0) AS points,
        COALESCE((
          SELECT SUM(pt.amount)
          FROM point_transactions pt
          WHERE pt.student_id = s.id AND pt.circle_id = ? AND pt.is_voided = 0
        ), 0) AS total_points,
        (SELECT COUNT(*) FROM star_of_week sw WHERE sw.student_id = s.id AND sw.circle_id = ?) AS star_count,
        (SELECT COUNT(*) FROM student_badges sb WHERE sb.student_id = s.id AND sb.circle_id = ?) AS badges_count
      FROM students s
      WHERE s.circle_id = ? AND s.status = 'active'
      ORDER BY points DESC, total_points DESC, s.full_name ASC
    `
    )
    .all(...pointParams, circle.id, circle.id, circle.id, circle.id);

  res.json({
    settings,
    hidden: false,
    period,
    circle_name: circle.name,
    entries,
  });
});

// GET /api/public/h/:token/students/:studentId — Strictly scoped to this circle's token ONLY
publicRouter.get('/h/:token/students/:studentId', (req, res) => {
  const settings = getPublicSettings();
  const circle = resolveCircleByToken(String(req.params.token || ''));
  if (!circle) {
    res.status(404).json({ error: 'رابط الحلقة غير صالح.' });
    return;
  }

  const studentId = String(req.params.studentId);
  const today = todayISO();
  const weekStart = getWeekStartISO(today);
  const monthStart = getMonthStartISO(today);

  // Strictly scoped to this circleId AND omitting guardian_name, guardian_phone, supervisor_notes
  const student = db
    .prepare(
      `
      SELECT s.id, s.circle_id, s.full_name, s.photo_url, s.join_date, s.status
      FROM students s
      WHERE s.id = ? AND s.circle_id = ? AND s.status != 'archived'
    `
    )
    .get(studentId, circle.id) as Record<string, unknown> | undefined;

  if (!student) {
    res.status(404).json({ error: 'الطالب غير موجود في هذه الحلقة.' });
    return;
  }

  const pointTotals = db
    .prepare(
      `
      SELECT
        COALESCE(SUM(CASE WHEN is_voided = 0 THEN amount ELSE 0 END), 0) AS total_points,
        COALESCE(SUM(CASE WHEN is_voided = 0 AND transaction_date >= ? THEN amount ELSE 0 END), 0) AS week_points,
        COALESCE(SUM(CASE WHEN is_voided = 0 AND transaction_date >= ? THEN amount ELSE 0 END), 0) AS month_points
      FROM point_transactions
      WHERE student_id = ? AND circle_id = ?
    `
    )
    .get(weekStart, monthStart, studentId, circle.id) as {
    total_points: number;
    week_points: number;
    month_points: number;
  };

  const attTotals = db
    .prepare(
      `
      SELECT
        SUM(CASE WHEN attendance_status = 'present' THEN 1 ELSE 0 END) AS present_count,
        SUM(CASE WHEN attendance_status = 'absent' THEN 1 ELSE 0 END) AS absent_count,
        SUM(CASE WHEN recitation_status = 'recited' THEN 1 ELSE 0 END) AS recited_count,
        SUM(CASE WHEN recitation_status = 'not_recited' THEN 1 ELSE 0 END) AS not_recited_count
      FROM attendance_records
      WHERE student_id = ? AND circle_id = ?
    `
    )
    .get(studentId, circle.id) as {
    present_count: number | null;
    absent_count: number | null;
    recited_count: number | null;
    not_recited_count: number | null;
  };

  const evalSummary = db
    .prepare(
      `
      SELECT
        (SELECT rating FROM evaluations WHERE student_id = ? AND circle_id = ? ORDER BY record_date DESC LIMIT 1) AS today_rating,
        (SELECT ROUND(AVG(score), 2) FROM evaluations WHERE student_id = ? AND circle_id = ? AND record_date >= ?) AS week_avg_score,
        (SELECT ROUND(AVG(score), 2) FROM evaluations WHERE student_id = ? AND circle_id = ? AND record_date >= ?) AS month_avg_score,
        (SELECT ROUND(AVG(score), 2) FROM evaluations WHERE student_id = ? AND circle_id = ?) AS overall_avg_score
    `
    )
    .get(
      studentId,
      circle.id,
      studentId,
      circle.id,
      weekStart,
      studentId,
      circle.id,
      monthStart,
      studentId,
      circle.id
    ) as Record<string, unknown>;

  const stars: unknown[] = [];
  const badges: unknown[] = [];

  const evaluations = settings.show_evaluations_to_parents
    ? db
        .prepare(
          `SELECT id, record_date, rating, score
           FROM evaluations
           WHERE student_id = ? AND circle_id = ?
           ORDER BY record_date DESC
           LIMIT 60`
        )
        .all(studentId, circle.id)
    : [];

  const attendance = settings.show_attendance_to_parents
    ? db
        .prepare(
          settings.show_recitation_to_parents
            ? `SELECT id, record_date, attendance_status, recitation_status FROM attendance_records WHERE student_id = ? AND circle_id = ? ORDER BY record_date DESC LIMIT 60`
            : `SELECT id, record_date, attendance_status FROM attendance_records WHERE student_id = ? AND circle_id = ? ORDER BY record_date DESC LIMIT 60`
        )
        .all(studentId, circle.id)
    : [];

  const pointsHistory = settings.show_points_to_parents
    ? db
        .prepare(
          `SELECT id, amount, reason, transaction_date, created_at
           FROM point_transactions
           WHERE student_id = ? AND circle_id = ? AND is_voided = 0
           ORDER BY transaction_date DESC, created_at DESC
           LIMIT 60`
        )
        .all(studentId, circle.id)
    : [];

  res.json({
    settings,
    student: {
      id: student.id,
      circle_id: circle.id,
      circle_name: circle.name,
      circle_schedule: circle.schedule,
      full_name: student.full_name,
      photo_url: student.photo_url,
      join_date: settings.show_student_join_date ? student.join_date : null,
      status: student.status,
    },
    points: settings.show_points_to_parents ? pointTotals : null,
    attendance_summary: settings.show_attendance_to_parents
      ? {
          present_count: attTotals.present_count || 0,
          absent_count: attTotals.absent_count || 0,
          recited_count: settings.show_recitation_to_parents ? attTotals.recited_count || 0 : null,
          not_recited_count: settings.show_recitation_to_parents
            ? attTotals.not_recited_count || 0
            : null,
        }
      : null,
    evaluation_summary: settings.show_evaluations_to_parents ? evalSummary : null,
    star_count: stars.length,
    stars,
    badges,
    evaluations,
    attendance,
    points_history: pointsHistory,
  });
});
