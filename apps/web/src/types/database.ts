export type UserRole = "admin" | "teacher";
export type TimetableStatus = "draft" | "under_review" | "published" | "archived";
export type LeaveStatus = "pending" | "approved" | "rejected";
export type NotificationStatus = "pending" | "sent" | "failed" | "cancelled";

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  username: string | null;
  phone: string | null;
  role: UserRole;
  is_active: boolean;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface SchoolSettings {
  id: number;
  school_name: string;
  school_logo_url: string | null;
  timezone: string;
  academic_year: string;
  day_start_time: string;
  day_end_time: string;
  default_period_minutes: number;
  prevent_same_subject_twice_daily: boolean;
  balance_core_subjects: boolean;
  minimize_teacher_gaps: boolean;
  ai_assistant_enabled: boolean;
  reminder_10_min_enabled: boolean;
  updated_at: string;
}

export interface EducationalStage {
  id: string;
  name_ar: string;
  code: string;
  sort_order: number;
  is_prep_suffix: boolean;
  is_active: boolean;
}

export interface Grade {
  id: string;
  stage_id: string;
  name_ar: string;
  grade_number: number;
  sort_order: number;
  is_active: boolean;
  stage?: EducationalStage;
}

export interface SchoolClass {
  id: string;
  grade_id: string;
  section_number: number;
  code: string;
  full_name: string;
  capacity: number | null;
  is_active: boolean;
  grade?: Grade & { stage?: EducationalStage };
}

export interface Subject {
  id: string;
  name_ar: string;
  code: string | null;
  color_hex: string;
  is_core: boolean;
  is_active: boolean;
}

export interface GradeSubject {
  id: string;
  grade_id: string;
  subject_id: string;
  weekly_periods: number;
  grade?: Grade;
  subject?: Subject;
}

export interface Teacher {
  id: string;
  profile_id: string | null;
  employee_code: string | null;
  full_name: string;
  email: string;
  phone: string | null;
  weekly_quota: number;
  max_daily_periods: number;
  is_active: boolean;
  notes: string | null;
  created_at: string;
}

export interface SchoolDay {
  id: string;
  day_of_week: number; // 0=Sun..6=Sat
  name_ar: string;
  is_school_day: boolean;
  sort_order: number;
}

export interface Period {
  id: string;
  period_number: number;
  name_ar: string;
  start_time: string; // HH:MM:SS
  end_time: string;   // HH:MM:SS
  is_break: boolean;
  sort_order: number;
  is_active: boolean;
}

export interface TeacherAvailability {
  id: string;
  teacher_id: string;
  school_day_id: string;
  period_id: string;
  is_available: boolean;
}

export interface TeacherClassAssignment {
  id: string;
  teacher_id: string;
  class_id: string;
  subject_id: string;
  weekly_periods: number | null;
}

export interface TimetableVersion {
  id: string;
  version_number: number;
  title: string;
  status: TimetableStatus;
  source_version_id: string | null;
  notes: string | null;
  generation_metrics: Record<string, unknown>;
  created_by: string | null;
  published_by: string | null;
  published_at: string | null;
  created_at: string;
}

export interface TimetableEntry {
  id: string;
  version_id: string;
  class_id: string;
  subject_id: string;
  teacher_id: string;
  school_day_id: string;
  period_id: string;
  is_locked: boolean;
  is_cancelled: boolean;
  cancellation_reason: string | null;
  notes: string | null;
  half: number | null;
}

export interface Holiday {
  id: string;
  title: string;
  event_date: string;
  end_date: string | null;
  event_type:
    | "official_holiday"
    | "school_holiday"
    | "exam_day"
    | "activity_day"
    | "exceptional_study_day";
  blocks_classes: boolean;
  notes: string | null;
}

export interface TeacherAbsence {
  id: string;
  teacher_id: string;
  absence_date: string;
  end_date: string;
  reason: string | null;
  leave_request_id: string | null;
  status: "active" | "cancelled";
  created_at: string;
}

export interface SubstituteAssignment {
  id: string;
  absence_id: string;
  timetable_entry_id: string;
  original_teacher_id: string;
  substitute_teacher_id: string;
  assignment_date: string;
  status: "assigned" | "completed" | "cancelled";
  notes: string | null;
}

export interface LeaveRequest {
  id: string;
  teacher_id: string;
  request_category: "leave" | "schedule_change";
  leave_type: string;
  start_date: string;
  end_date: string;
  notes: string | null;
  status: LeaveStatus;
  rejection_reason: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_profile_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary_ar: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  affected_teacher_id: string | null;
  created_at: string;
}
