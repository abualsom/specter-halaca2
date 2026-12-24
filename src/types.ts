export type ThemeId = 'dark' | 'light' | 'emerald' | 'elegant' | 'midnight';

export type StarDesignTemplate =
  | 'royal_emerald'
  | 'sunny_sky'
  | 'warm_gold'
  | 'botanical_garden'
  | 'starry_night'
  | 'classic_ivory'
  | 'confetti_gold'
  | 'lantern_fest'
  | 'aqua_crown'
  | 'meadow_bloom';

export type SessionRole = 'super_admin' | 'circle_admin';

export interface SessionInfo {
  authenticated: boolean;
  role: SessionRole;
  circle_id: string | null;
  circle_name: string | null;
  expires_at?: string;
}

export type StudentStatus = 'active' | 'paused' | 'archived';

export type AttendanceStatus = 'present' | 'absent';
export type RecitationStatus = 'recited' | 'not_recited';

export type EvaluationRating =
  | 'excellent'
  | 'very_good'
  | 'good'
  | 'acceptable'
  | 'unacceptable';

export interface PublicSettings {
  site_name: string;
  mosque_name: string;
  logo_url: string;
  welcome_title: string;
  welcome_subtitle: string;
  theme: ThemeId;
  show_attendance_to_parents: boolean;
  show_recitation_to_parents: boolean;
  show_evaluations_to_parents: boolean;
  show_points_to_parents: boolean;
  show_leaderboard_to_parents: boolean;
  show_badges_to_parents: boolean;
  show_student_join_date: boolean;
}

export interface StarRecord {
  id: string;
  circle_id?: string;
  student_id: string;
  student_name: string;
  student_photo_url?: string;
  circle_name?: string;
  week_label: string;
  week_start_date: string;
  week_end_date: string;
  photo_url: string;
  enhanced_photo_url: string;
  encouragement: string;
  design_template?: StarDesignTemplate;
  show_photo?: number | boolean;
  is_current?: number;
  created_at?: string;
}

export interface AchievementItem {
  id: string;
  student_id: string;
  circle_id: string;
  student_name: string;
  student_photo_url?: string;
  circle_name?: string;
  badge_title: string;
  badge_icon: string;
  badge_color: string;
  reason: string;
  awarded_date: string;
}

export interface LeaderboardEntry {
  id: string;
  full_name: string;
  photo_url: string;
  circle_id?: string;
  circle_name?: string;
  points: number;
  total_points?: number;
  star_count?: number;
  badges_count?: number;
}

export interface PublicCircleStudent {
  id: string;
  full_name: string;
  photo_url: string;
  join_date: string | null;
  status: StudentStatus;
  total_points: number | null;
  week_points: number | null;
  month_points: number | null;
  present_count: number | null;
  absent_count: number | null;
  recited_count?: number | null;
  today_attendance: AttendanceStatus | null;
  today_recitation: RecitationStatus | null;
  attendance_is_today?: boolean;
  latest_att_date?: string | null;
  today_rating: EvaluationRating | null;
  rating_is_today?: boolean;
  month_avg_score: number | null;
  badges_count: number | null;
  star_count: number;
}

export interface PublicCirclePortalResponse {
  settings: PublicSettings;
  today: string;
  week_start: string;
  circle: {
    id: string;
    name: string;
    description: string;
    schedule: string;
    created_at: string;
  };
  stats: {
    active_count: number;
    week_attendance_rate: number | null;
    week_recited: number | null;
    month_avg_score: number | null;
    total_points: number | null;
    total_badges: number | null;
  };
  current_star: StarRecord | null;
  past_stars: StarRecord[];
  recent_achievements: AchievementItem[];
  students: PublicCircleStudent[];
}

export interface PublicStudentDetailResponse {
  settings: PublicSettings;
  student: {
    id: string;
    circle_id: string;
    circle_name: string;
    circle_schedule: string;
    full_name: string;
    photo_url: string;
    join_date: string | null;
    status: StudentStatus;
  };
  points: { total_points: number; week_points: number; month_points: number } | null;
  attendance_summary: {
    present_count: number;
    absent_count: number;
    recited_count: number | null;
    not_recited_count: number | null;
  } | null;
  evaluation_summary: {
    today_rating: EvaluationRating | null;
    week_avg_score: number | null;
    month_avg_score: number | null;
    overall_avg_score: number | null;
  } | null;
  star_count: number;
  stars: StarRecord[];
  badges: Array<{
    id: string;
    title: string;
    description: string;
    icon: string;
    color: string;
    reason: string;
    awarded_date: string;
  }>;
  evaluations: Array<{
    id: string;
    record_date: string;
    rating: EvaluationRating;
    score: number;
  }>;
  attendance: Array<{
    id: string;
    record_date: string;
    attendance_status: AttendanceStatus;
    recitation_status?: RecitationStatus;
  }>;
  points_history: Array<{
    id: string;
    amount: number;
    reason: string;
    transaction_date: string;
    created_at: string;
  }>;
}

export interface AdminCircle {
  id: string;
  name: string;
  description: string;
  schedule: string;
  is_archived: number;
  sort_order: number;
  share_token: string;
  share_enabled: number;
  is_demo: number;
  version?: number;
  has_admin_password?: number | boolean;
  admin_password_enabled?: number;
  admin_password_updated_at?: string | null;
  created_at: string;
  updated_at: string;
  active_students?: number;
  total_students?: number;
  attendance_count?: number;
  evaluations_count?: number;
  total_points?: number;
  current_star_name?: string | null;
}

export interface AdminStudent {
  id: string;
  circle_id: string;
  circle_name?: string;
  full_name: string;
  photo_url: string;
  photo_original_url?: string;
  photo_thumb_url?: string;
  guardian_name: string;
  guardian_phone: string;
  join_date: string;
  supervisor_notes: string;
  status: StudentStatus;
  is_demo?: number;
  version?: number;
  created_at: string;
  updated_at: string;
  total_points?: number;
  week_points?: number;
  month_points?: number;
  present_count?: number;
  absent_count?: number;
  avg_score?: number | null;
  badges_count?: number;
  star_count?: number;
}

export interface PointTransaction {
  id: string;
  circle_id: string;
  circle_name?: string;
  student_id: string;
  student_name?: string;
  amount: number;
  reason: string;
  transaction_date: string;
  is_voided: number;
  void_reason: string;
  corrected_from_id: string | null;
  created_at: string;
}

export interface BadgeDef {
  id: string;
  title: string;
  description: string;
  icon: string;
  color: string;
  is_default: number;
  awarded_count?: number;
}

export interface AwardedBadgeRow {
  id: string;
  circle_id: string;
  circle_name: string;
  student_id: string;
  student_name: string;
  badge_id: string;
  badge_title: string;
  badge_icon: string;
  badge_color: string;
  reason: string;
  awarded_date: string;
}

export interface AuditLogRow {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details: string;
  created_at: string;
}

export interface BackupRow {
  id: string;
  filename: string;
  size_bytes: number;
  trigger_type: 'manual' | 'auto';
  created_at: string;
}
