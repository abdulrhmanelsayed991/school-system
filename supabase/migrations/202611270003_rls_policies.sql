-- ============================================================================
-- 202611270003_rls_policies.sql
-- Strict Row Level Security (RLS) across all tables
-- ============================================================================

DO $$
DECLARE
    tbl text;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'profiles', 'school_settings', 'educational_stages', 'grades', 'classes',
        'subjects', 'grade_subjects', 'class_subject_requirements', 'teachers',
        'teacher_subjects', 'teacher_class_assignments', 'school_days', 'periods',
        'teacher_availability', 'timetable_versions', 'timetable_entries',
        'timetable_publications', 'holidays', 'leave_requests', 'teacher_absences',
        'substitute_assignments', 'notifications', 'notification_preferences',
        'notification_devices', 'audit_logs'
    ]
    LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    END LOOP;
END;
$$;

-- 1. PROFILES
CREATE POLICY profiles_select ON public.profiles
FOR SELECT TO authenticated
USING (public.is_admin() OR id = auth.uid());

CREATE POLICY profiles_admin_insert ON public.profiles
FOR INSERT TO authenticated
WITH CHECK (public.is_admin());

CREATE POLICY profiles_update ON public.profiles
FOR UPDATE TO authenticated
USING (public.is_admin() OR id = auth.uid())
WITH CHECK (public.is_admin() OR id = auth.uid());

CREATE POLICY profiles_admin_delete ON public.profiles
FOR DELETE TO authenticated
USING (public.is_admin());

-- 2. SCHOOL SETTINGS (authenticated users can read name/timezone; only admin writes)
CREATE POLICY school_settings_select ON public.school_settings
FOR SELECT TO authenticated
USING (public.is_admin() OR public.is_active_teacher());

CREATE POLICY school_settings_admin_all ON public.school_settings
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 3. STRUCTURE & CURRICULUM READABLE BY ACTIVE TEACHERS (needed to display their own class/subject labels)
CREATE POLICY stages_select ON public.educational_stages
FOR SELECT TO authenticated
USING (public.is_admin() OR public.is_active_teacher());

CREATE POLICY stages_admin_write ON public.educational_stages
FOR ALL TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY grades_select ON public.grades
FOR SELECT TO authenticated
USING (public.is_admin() OR public.is_active_teacher());

CREATE POLICY grades_admin_write ON public.grades
FOR ALL TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY classes_select ON public.classes
FOR SELECT TO authenticated
USING (public.is_admin() OR public.is_active_teacher());

CREATE POLICY classes_admin_write ON public.classes
FOR ALL TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY subjects_select ON public.subjects
FOR SELECT TO authenticated
USING (public.is_admin() OR public.is_active_teacher());

CREATE POLICY subjects_admin_write ON public.subjects
FOR ALL TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY grade_subjects_admin_all ON public.grade_subjects
FOR ALL TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY class_subject_reqs_admin_all ON public.class_subject_requirements
FOR ALL TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY school_days_select ON public.school_days
FOR SELECT TO authenticated
USING (public.is_admin() OR public.is_active_teacher());

CREATE POLICY school_days_admin_write ON public.school_days
FOR ALL TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY periods_select ON public.periods
FOR SELECT TO authenticated
USING (public.is_admin() OR public.is_active_teacher());

CREATE POLICY periods_admin_write ON public.periods
FOR ALL TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY holidays_select ON public.holidays
FOR SELECT TO authenticated
USING (public.is_admin() OR public.is_active_teacher());

CREATE POLICY holidays_admin_write ON public.holidays
FOR ALL TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

-- 4. TEACHERS & SENSITIVE ASSIGNMENTS (Teachers ONLY see their own record, never other teachers!)
CREATE POLICY teachers_select ON public.teachers
FOR SELECT TO authenticated
USING (public.is_admin() OR id = public.current_teacher_id());

CREATE POLICY teachers_admin_write ON public.teachers
FOR ALL TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY teacher_subjects_select ON public.teacher_subjects
FOR SELECT TO authenticated
USING (public.is_admin() OR teacher_id = public.current_teacher_id());

CREATE POLICY teacher_subjects_admin_write ON public.teacher_subjects
FOR ALL TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY teacher_class_assignments_select ON public.teacher_class_assignments
FOR SELECT TO authenticated
USING (public.is_admin() OR teacher_id = public.current_teacher_id());

CREATE POLICY teacher_class_assignments_admin_write ON public.teacher_class_assignments
FOR ALL TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY teacher_availability_select ON public.teacher_availability
FOR SELECT TO authenticated
USING (public.is_admin() OR teacher_id = public.current_teacher_id());

CREATE POLICY teacher_availability_admin_write ON public.teacher_availability
FOR ALL TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

-- 5. TIMETABLE VERSIONS & ENTRIES (Teachers ONLY see published version & ONLY their own or substitute classes)
CREATE POLICY timetable_versions_select ON public.timetable_versions
FOR SELECT TO authenticated
USING (public.is_admin() OR (public.is_active_teacher() AND status = 'published'));

CREATE POLICY timetable_versions_admin_write ON public.timetable_versions
FOR ALL TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY timetable_entries_select ON public.timetable_entries
FOR SELECT TO authenticated
USING (
    public.is_admin()
    OR (
        public.is_active_teacher()
        AND EXISTS (
            SELECT 1 FROM public.timetable_versions tv
            WHERE tv.id = timetable_entries.version_id AND tv.status = 'published'
        )
        AND (
            teacher_id = public.current_teacher_id()
            OR EXISTS (
                SELECT 1 FROM public.substitute_assignments sa
                WHERE sa.timetable_entry_id = timetable_entries.id
                  AND sa.substitute_teacher_id = public.current_teacher_id()
                  AND sa.status = 'assigned'
            )
        )
    )
);

CREATE POLICY timetable_entries_admin_write ON public.timetable_entries
FOR ALL TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY timetable_publications_admin_all ON public.timetable_publications
FOR ALL TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

-- 6. ABSENCES, SUBSTITUTES & LEAVE REQUESTS
CREATE POLICY teacher_absences_select ON public.teacher_absences
FOR SELECT TO authenticated
USING (public.is_admin() OR teacher_id = public.current_teacher_id());

CREATE POLICY teacher_absences_admin_write ON public.teacher_absences
FOR ALL TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY substitute_assignments_select ON public.substitute_assignments
FOR SELECT TO authenticated
USING (
    public.is_admin()
    OR substitute_teacher_id = public.current_teacher_id()
    OR original_teacher_id = public.current_teacher_id()
);

CREATE POLICY substitute_assignments_admin_write ON public.substitute_assignments
FOR ALL TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY leave_requests_select ON public.leave_requests
FOR SELECT TO authenticated
USING (public.is_admin() OR teacher_id = public.current_teacher_id());

CREATE POLICY leave_requests_teacher_insert ON public.leave_requests
FOR INSERT TO authenticated
WITH CHECK (
    public.is_admin()
    OR (
        public.is_active_teacher()
        AND teacher_id = public.current_teacher_id()
        AND status = 'pending'
    )
);

CREATE POLICY leave_requests_admin_update_delete ON public.leave_requests
FOR UPDATE TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY leave_requests_admin_delete ON public.leave_requests
FOR DELETE TO authenticated
USING (public.is_admin());

-- 7. NOTIFICATIONS, PREFERENCES & DEVICES
CREATE POLICY notifications_select ON public.notifications
FOR SELECT TO authenticated
USING (public.is_admin() OR recipient_profile_id = auth.uid());

CREATE POLICY notifications_teacher_mark_read ON public.notifications
FOR UPDATE TO authenticated
USING (public.is_admin() OR recipient_profile_id = auth.uid())
WITH CHECK (public.is_admin() OR recipient_profile_id = auth.uid());

CREATE POLICY notifications_admin_insert_delete ON public.notifications
FOR INSERT TO authenticated
WITH CHECK (public.is_admin());

CREATE POLICY notifications_admin_delete ON public.notifications
FOR DELETE TO authenticated
USING (public.is_admin());

CREATE POLICY notification_prefs_select_update ON public.notification_preferences
FOR ALL TO authenticated
USING (public.is_admin() OR profile_id = auth.uid())
WITH CHECK (public.is_admin() OR profile_id = auth.uid());

CREATE POLICY notification_devices_all ON public.notification_devices
FOR ALL TO authenticated
USING (public.is_admin() OR profile_id = auth.uid())
WITH CHECK (public.is_admin() OR profile_id = auth.uid());

-- 8. AUDIT LOGS (Admin only)
CREATE POLICY audit_logs_admin_select ON public.audit_logs
FOR SELECT TO authenticated
USING (public.is_admin());

CREATE POLICY audit_logs_admin_insert ON public.audit_logs
FOR INSERT TO authenticated
WITH CHECK (public.is_admin());
