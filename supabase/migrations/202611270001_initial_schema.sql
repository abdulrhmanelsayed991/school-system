-- ============================================================================
-- 202611270001_initial_schema.sql
-- School Management & Smart Timetable System — Core PostgreSQL Schema
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. PROFILES & SCHOOL SETTINGS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
    id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name text NOT NULL CHECK (char_length(trim(full_name)) >= 2),
    email text NOT NULL UNIQUE,
    username text UNIQUE,
    phone text,
    role text NOT NULL CHECK (role IN ('admin', 'teacher')),
    is_active boolean NOT NULL DEFAULT true,
    avatar_url text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.school_settings (
    id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    school_name text NOT NULL DEFAULT 'المدرسة الذكية النموذجية',
    school_logo_url text,
    timezone text NOT NULL DEFAULT 'Africa/Cairo',
    academic_year text NOT NULL DEFAULT '2026-2027',
    day_start_time time NOT NULL DEFAULT '08:00',
    day_end_time time NOT NULL DEFAULT '13:00',
    default_period_minutes int NOT NULL DEFAULT 45 CHECK (default_period_minutes BETWEEN 20 AND 120),
    prevent_same_subject_twice_daily boolean NOT NULL DEFAULT true,
    balance_core_subjects boolean NOT NULL DEFAULT true,
    minimize_teacher_gaps boolean NOT NULL DEFAULT true,
    ai_assistant_enabled boolean NOT NULL DEFAULT true,
    reminder_10_min_enabled boolean NOT NULL DEFAULT true,
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 2. EDUCATIONAL STRUCTURE (Stages -> Grades -> Classes)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.educational_stages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name_ar text NOT NULL UNIQUE,
    code text NOT NULL UNIQUE,
    sort_order int NOT NULL DEFAULT 0,
    is_prep_suffix boolean NOT NULL DEFAULT false, -- true ONLY for الإعدادية ('ع')
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.grades (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    stage_id uuid NOT NULL REFERENCES public.educational_stages(id) ON DELETE RESTRICT,
    name_ar text NOT NULL,
    grade_number int NOT NULL CHECK (grade_number BETWEEN 1 AND 12),
    sort_order int NOT NULL DEFAULT 0,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (stage_id, grade_number),
    UNIQUE (stage_id, name_ar)
);

CREATE TABLE IF NOT EXISTS public.classes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    grade_id uuid NOT NULL REFERENCES public.grades(id) ON DELETE RESTRICT,
    section_number int NOT NULL CHECK (section_number >= 1),
    code text NOT NULL,        -- Auto-generated: e.g., '1/1' or '1/1 ع'
    full_name text NOT NULL,   -- Auto-generated: e.g., 'الصف الأول الإعدادي – فصل 1/1 ع'
    capacity int CHECK (capacity IS NULL OR capacity > 0),
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (grade_id, section_number)
);

-- ----------------------------------------------------------------------------
-- 3. SUBJECTS & CURRICULUM REQUIREMENTS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.subjects (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name_ar text NOT NULL UNIQUE,
    code text UNIQUE,
    color_hex text NOT NULL DEFAULT '#2563EB',
    is_core boolean NOT NULL DEFAULT true,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.grade_subjects (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    grade_id uuid NOT NULL REFERENCES public.grades(id) ON DELETE CASCADE,
    subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    weekly_periods int NOT NULL CHECK (weekly_periods BETWEEN 1 AND 25),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (grade_id, subject_id)
);

CREATE TABLE IF NOT EXISTS public.class_subject_requirements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
    subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    weekly_periods int NOT NULL CHECK (weekly_periods BETWEEN 1 AND 25),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (class_id, subject_id)
);

-- ----------------------------------------------------------------------------
-- 4. TEACHERS & ASSIGNMENTS & AVAILABILITY
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.teachers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id uuid UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
    employee_code text UNIQUE,
    full_name text NOT NULL CHECK (char_length(trim(full_name)) >= 2),
    email text NOT NULL UNIQUE,
    phone text,
    weekly_quota int NOT NULL DEFAULT 18 CHECK (weekly_quota BETWEEN 0 AND 48),
    max_daily_periods int NOT NULL DEFAULT 6 CHECK (max_daily_periods BETWEEN 1 AND 12),
    is_active boolean NOT NULL DEFAULT true,
    notes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.teacher_subjects (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
    subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (teacher_id, subject_id)
);

CREATE TABLE IF NOT EXISTS public.teacher_class_assignments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
    class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
    subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    weekly_periods int CHECK (weekly_periods IS NULL OR weekly_periods BETWEEN 1 AND 25),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (class_id, subject_id)
);

CREATE TABLE IF NOT EXISTS public.school_days (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    day_of_week int NOT NULL UNIQUE CHECK (day_of_week BETWEEN 0 AND 6), -- 0=Sunday .. 6=Saturday
    name_ar text NOT NULL,
    is_school_day boolean NOT NULL DEFAULT true,
    sort_order int NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.periods (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    period_number int NOT NULL,
    name_ar text NOT NULL,
    start_time time NOT NULL,
    end_time time NOT NULL,
    is_break boolean NOT NULL DEFAULT false,
    sort_order int NOT NULL DEFAULT 0,
    is_active boolean NOT NULL DEFAULT true,
    CHECK (end_time > start_time),
    UNIQUE (sort_order)
);

CREATE TABLE IF NOT EXISTS public.teacher_availability (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
    school_day_id uuid NOT NULL REFERENCES public.school_days(id) ON DELETE CASCADE,
    period_id uuid NOT NULL REFERENCES public.periods(id) ON DELETE CASCADE,
    is_available boolean NOT NULL DEFAULT true,
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (teacher_id, school_day_id, period_id)
);

-- ----------------------------------------------------------------------------
-- 5. TIMETABLE VERSIONS, ENTRIES & PUBLICATIONS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.timetable_versions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    version_number serial NOT NULL,
    title text NOT NULL,
    status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'under_review', 'published', 'archived')),
    source_version_id uuid REFERENCES public.timetable_versions(id) ON DELETE SET NULL,
    notes text,
    generation_metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    published_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    published_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Ensure at most one published timetable version exists at any time
CREATE UNIQUE INDEX IF NOT EXISTS idx_single_published_timetable_version
    ON public.timetable_versions (status)
    WHERE status = 'published';

CREATE TABLE IF NOT EXISTS public.timetable_entries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    version_id uuid NOT NULL REFERENCES public.timetable_versions(id) ON DELETE CASCADE,
    class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
    subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
    teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE RESTRICT,
    school_day_id uuid NOT NULL REFERENCES public.school_days(id) ON DELETE RESTRICT,
    period_id uuid NOT NULL REFERENCES public.periods(id) ON DELETE RESTRICT,
    is_locked boolean NOT NULL DEFAULT false,
    is_cancelled boolean NOT NULL DEFAULT false,
    cancellation_reason text,
    notes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    -- Hard DB integrity: no class or teacher double-booked in the same version/day/period
    CONSTRAINT uq_timetable_class_slot UNIQUE (version_id, class_id, school_day_id, period_id),
    CONSTRAINT uq_timetable_teacher_slot UNIQUE (version_id, teacher_id, school_day_id, period_id)
);

CREATE TABLE IF NOT EXISTS public.timetable_publications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    version_id uuid NOT NULL REFERENCES public.timetable_versions(id) ON DELETE CASCADE,
    published_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    published_at timestamptz NOT NULL DEFAULT now(),
    notes text,
    affected_teachers_count int NOT NULL DEFAULT 0
);

-- ----------------------------------------------------------------------------
-- 6. CALENDAR, ABSENCES, SUBSTITUTES & LEAVE REQUESTS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.holidays (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    title text NOT NULL,
    event_date date NOT NULL,
    end_date date,
    event_type text NOT NULL CHECK (event_type IN ('official_holiday', 'school_holiday', 'exam_day', 'activity_day', 'exceptional_study_day')),
    blocks_classes boolean NOT NULL DEFAULT true,
    notes text,
    created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (end_date IS NULL OR end_date >= event_date)
);

CREATE TABLE IF NOT EXISTS public.leave_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
    request_category text NOT NULL DEFAULT 'leave' CHECK (request_category IN ('leave', 'schedule_change')),
    leave_type text NOT NULL DEFAULT 'عارضة',
    start_date date NOT NULL,
    end_date date NOT NULL,
    notes text,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    rejection_reason text,
    reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    reviewed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (end_date >= start_date)
);

CREATE TABLE IF NOT EXISTS public.teacher_absences (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
    absence_date date NOT NULL,
    end_date date NOT NULL,
    reason text,
    leave_request_id uuid REFERENCES public.leave_requests(id) ON DELETE SET NULL,
    recorded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (end_date >= absence_date)
);

CREATE TABLE IF NOT EXISTS public.substitute_assignments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    absence_id uuid NOT NULL REFERENCES public.teacher_absences(id) ON DELETE CASCADE,
    timetable_entry_id uuid NOT NULL REFERENCES public.timetable_entries(id) ON DELETE CASCADE,
    original_teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE RESTRICT,
    substitute_teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE RESTRICT,
    assignment_date date NOT NULL,
    status text NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned', 'completed', 'cancelled')),
    notes text,
    assigned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (original_teacher_id <> substitute_teacher_id),
    UNIQUE (timetable_entry_id, assignment_date)
);

-- ----------------------------------------------------------------------------
-- 7. NOTIFICATIONS, PREFERENCES, DEVICES & AUDIT LOGS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient_profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    type text NOT NULL CHECK (type IN (
        'reminder_10m',
        'reminder_5m',
        'schedule_updated',
        'schedule_published',
        'class_cancelled',
        'substitute_assigned',
        'leave_status',
        'admin_broadcast',
        'system'
    )),
    title text NOT NULL,
    body text NOT NULL,
    data jsonb NOT NULL DEFAULT '{}'::jsonb,
    idempotency_key text UNIQUE,
    scheduled_for timestamptz NOT NULL DEFAULT now(),
    sent_at timestamptz,
    read_at timestamptz,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'cancelled')),
    retry_count int NOT NULL DEFAULT 0,
    error_message text,
    related_entry_id uuid REFERENCES public.timetable_entries(id) ON DELETE SET NULL,
    related_date date,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.notification_preferences (
    profile_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    remind_10_min boolean NOT NULL DEFAULT true,
    remind_5_min boolean NOT NULL DEFAULT false,
    schedule_changes boolean NOT NULL DEFAULT true,
    substitute_alerts boolean NOT NULL DEFAULT true,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.notification_devices (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    fcm_token text NOT NULL UNIQUE,
    platform text NOT NULL CHECK (platform IN ('android', 'ios', 'web')),
    device_name text,
    is_active boolean NOT NULL DEFAULT true,
    last_seen_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    action text NOT NULL,
    entity_type text NOT NULL,
    entity_id uuid,
    summary_ar text NOT NULL,
    old_data jsonb,
    new_data jsonb,
    affected_teacher_id uuid REFERENCES public.teachers(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 8. PERFORMANCE INDEXES
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_grades_stage_id ON public.grades(stage_id);
CREATE INDEX IF NOT EXISTS idx_classes_grade_id ON public.classes(grade_id);
CREATE INDEX IF NOT EXISTS idx_teachers_profile_id ON public.teachers(profile_id);
CREATE INDEX IF NOT EXISTS idx_teacher_assignments_teacher ON public.teacher_class_assignments(teacher_id);
CREATE INDEX IF NOT EXISTS idx_teacher_assignments_class ON public.teacher_class_assignments(class_id);
CREATE INDEX IF NOT EXISTS idx_timetable_entries_version ON public.timetable_entries(version_id);
CREATE INDEX IF NOT EXISTS idx_timetable_entries_teacher ON public.timetable_entries(version_id, teacher_id);
CREATE INDEX IF NOT EXISTS idx_timetable_entries_class ON public.timetable_entries(version_id, class_id);
CREATE INDEX IF NOT EXISTS idx_timetable_entries_slot ON public.timetable_entries(version_id, school_day_id, period_id);
CREATE INDEX IF NOT EXISTS idx_holidays_dates ON public.holidays(event_date, end_date);
CREATE INDEX IF NOT EXISTS idx_absences_teacher_date ON public.teacher_absences(teacher_id, absence_date, end_date);
CREATE INDEX IF NOT EXISTS idx_substitutes_date ON public.substitute_assignments(assignment_date, substitute_teacher_id);
CREATE INDEX IF NOT EXISTS idx_leave_requests_teacher ON public.leave_requests(teacher_id, status);
CREATE INDEX IF NOT EXISTS idx_notifications_pending ON public.notifications(status, scheduled_for) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON public.notifications(recipient_profile_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);
