-- ============================================================================
-- 202611270002_functions_and_triggers.sql
-- Triggers, Helper Functions, and Transactional RPCs
-- ============================================================================

-- 1. Generic updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

DO $$
DECLARE
    tbl text;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'profiles', 'school_settings', 'educational_stages', 'grades',
        'classes', 'subjects', 'teachers', 'teacher_availability',
        'timetable_versions', 'timetable_entries', 'leave_requests',
        'notification_preferences'
    ]
    LOOP
        EXECUTE format(
            'DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;
             CREATE TRIGGER trg_%I_updated_at
             BEFORE UPDATE ON public.%I
             FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
            tbl, tbl, tbl, tbl
        );
    END LOOP;
END;
$$;

-- 2. Auth Helper Functions (SECURITY DEFINER with safe search_path)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid()
          AND role = 'admin'
          AND is_active = true
    );
$$;

CREATE OR REPLACE FUNCTION public.is_active_teacher()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid()
          AND role = 'teacher'
          AND is_active = true
    );
$$;

CREATE OR REPLACE FUNCTION public.current_teacher_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT t.id
    FROM public.teachers t
    JOIN public.profiles p ON p.id = t.profile_id
    WHERE t.profile_id = auth.uid()
      AND p.is_active = true
      AND t.is_active = true
    LIMIT 1;
$$;

-- 3. Prevent Privilege Escalation on profiles
CREATE OR REPLACE FUNCTION public.prevent_profile_privilege_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Allow service_role or SQL superuser migrations (auth.uid() IS NULL)
    IF auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;

    IF NOT public.is_admin() THEN
        IF NEW.role IS DISTINCT FROM OLD.role THEN
            RAISE EXCEPTION 'غير مصرح بتغيير الصلاحية (role)';
        END IF;
        IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
            RAISE EXCEPTION 'غير مصرح بتغيير حالة الحساب';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_profile_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_profile_escalation
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.prevent_profile_privilege_escalation();

-- 4. Auto-create notification preferences on profile insert
CREATE OR REPLACE FUNCTION public.ensure_notification_preferences()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.notification_preferences (profile_id)
    VALUES (NEW.id)
    ON CONFLICT (profile_id) DO NOTHING;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profile_notification_prefs ON public.profiles;
CREATE TRIGGER trg_profile_notification_prefs
AFTER INSERT ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.ensure_notification_preferences();

-- 5. Auto-generate class code ('1/1' or '1/1 ع') and full_name
CREATE OR REPLACE FUNCTION public.generate_class_code_and_name()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_grade_number int;
    v_grade_name text;
    v_is_prep boolean;
    v_computed_code text;
BEGIN
    SELECT g.grade_number, g.name_ar, s.is_prep_suffix
    INTO v_grade_number, v_grade_name, v_is_prep
    FROM public.grades g
    JOIN public.educational_stages s ON s.id = g.stage_id
    WHERE g.id = NEW.grade_id;

    IF v_grade_number IS NULL THEN
        RAISE EXCEPTION 'الصف الدراسي غير موجود';
    END IF;

    v_computed_code := v_grade_number::text || '/' || NEW.section_number::text;
    IF v_is_prep THEN
        v_computed_code := v_computed_code || ' ع';
    END IF;

    IF NEW.code IS NULL OR char_length(trim(NEW.code)) = 0 THEN
        NEW.code := v_computed_code;
    END IF;

    IF NEW.full_name IS NULL OR char_length(trim(NEW.full_name)) = 0 THEN
        NEW.full_name := v_grade_name || ' – فصل ' || NEW.code;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_classes_code_name ON public.classes;
CREATE TRIGGER trg_classes_code_name
BEFORE INSERT OR UPDATE OF grade_id, section_number, code, full_name ON public.classes
FOR EACH ROW EXECUTE FUNCTION public.generate_class_code_and_name();

-- 6. Bulk create classes for a grade (1..N)
CREATE OR REPLACE FUNCTION public.create_classes_bulk(
    p_grade_id uuid,
    p_count int,
    p_default_capacity int DEFAULT 35
)
RETURNS SETOF public.classes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    i int;
    v_max_section int;
BEGIN
    IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'صلاحية المدير مطلوبة';
    END IF;

    IF p_count < 1 OR p_count > 50 THEN
        RAISE EXCEPTION 'عدد الفصول يجب أن يكون بين 1 و 50';
    END IF;

    SELECT COALESCE(MAX(section_number), 0) INTO v_max_section
    FROM public.classes
    WHERE grade_id = p_grade_id;

    FOR i IN 1..p_count LOOP
        RETURN QUERY
        INSERT INTO public.classes (grade_id, section_number, capacity, code, full_name)
        VALUES (p_grade_id, v_max_section + i, p_default_capacity, '', '')
        RETURNING *;
    END LOOP;
END;
$$;

-- 7. Copy class subject requirements and optionally teacher assignments to another class
CREATE OR REPLACE FUNCTION public.copy_class_setup(
    p_source_class_id uuid,
    p_target_class_id uuid,
    p_copy_teachers boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_copied_reqs int := 0;
    v_copied_teachers int := 0;
BEGIN
    IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'صلاحية المدير مطلوبة';
    END IF;

    INSERT INTO public.class_subject_requirements (class_id, subject_id, weekly_periods)
    SELECT p_target_class_id, subject_id, weekly_periods
    FROM public.class_subject_requirements
    WHERE class_id = p_source_class_id
    ON CONFLICT (class_id, subject_id)
    DO UPDATE SET weekly_periods = EXCLUDED.weekly_periods;

    GET DIAGNOSTICS v_copied_reqs = ROW_COUNT;

    IF p_copy_teachers THEN
        INSERT INTO public.teacher_class_assignments (teacher_id, class_id, subject_id, weekly_periods)
        SELECT teacher_id, p_target_class_id, subject_id, weekly_periods
        FROM public.teacher_class_assignments
        WHERE class_id = p_source_class_id
        ON CONFLICT (class_id, subject_id)
        DO UPDATE SET teacher_id = EXCLUDED.teacher_id, weekly_periods = EXCLUDED.weekly_periods;

        GET DIAGNOSTICS v_copied_teachers = ROW_COUNT;
    END IF;

    RETURN jsonb_build_object(
        'copied_requirements', v_copied_reqs,
        'copied_teacher_assignments', v_copied_teachers
    );
END;
$$;

-- 8. Transactional Publish Timetable Version
CREATE OR REPLACE FUNCTION public.publish_timetable_version(
    p_version_id uuid,
    p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_version record;
    v_entry_count int;
    v_conflict_count int;
    v_affected_teachers int;
BEGIN
    IF v_actor IS NOT NULL AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'صلاحية المدير مطلوبة لنشر الجدول';
    END IF;

    SELECT * INTO v_version
    FROM public.timetable_versions
    WHERE id = p_version_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'نسخة الجدول غير موجودة';
    END IF;

    SELECT COUNT(*) INTO v_entry_count
    FROM public.timetable_entries
    WHERE version_id = p_version_id;

    IF v_entry_count = 0 THEN
        RAISE EXCEPTION 'لا يمكن نشر جدول فارغ بدون حصص';
    END IF;

    -- Verify zero conflicts (defensive double check beyond unique constraints)
    SELECT COUNT(*) INTO v_conflict_count
    FROM (
        SELECT school_day_id, period_id, teacher_id
        FROM public.timetable_entries
        WHERE version_id = p_version_id AND is_cancelled = false
        GROUP BY school_day_id, period_id, teacher_id
        HAVING COUNT(*) > 1
        UNION ALL
        SELECT school_day_id, period_id, class_id
        FROM public.timetable_entries
        WHERE version_id = p_version_id AND is_cancelled = false
        GROUP BY school_day_id, period_id, class_id
        HAVING COUNT(*) > 1
    ) conflicts;

    IF v_conflict_count > 0 THEN
        RAISE EXCEPTION 'الجدول يحتوي على تعارضات ولا يمكن نشره';
    END IF;

    -- Archive currently published version (never overwrite silently)
    UPDATE public.timetable_versions
    SET status = 'archived'
    WHERE status = 'published' AND id <> p_version_id;

    -- Publish target version
    UPDATE public.timetable_versions
    SET status = 'published',
        published_by = v_actor,
        published_at = now()
    WHERE id = p_version_id;

    SELECT COUNT(DISTINCT teacher_id) INTO v_affected_teachers
    FROM public.timetable_entries
    WHERE version_id = p_version_id;

    INSERT INTO public.timetable_publications (version_id, published_by, notes, affected_teachers_count)
    VALUES (p_version_id, v_actor, p_notes, v_affected_teachers);

    -- Queue schedule_published notifications for affected active teachers
    INSERT INTO public.notifications (
        recipient_profile_id, type, title, body, data, idempotency_key, scheduled_for, status
    )
    SELECT DISTINCT
        t.profile_id,
        'schedule_published',
        'تم نشر جدول مدرسي محدث',
        'تم اعتماد ونشر نسخة الجدول: ' || v_version.title || '. يمكنك مراجعة حصصك الآن.',
        jsonb_build_object('version_id', p_version_id, 'version_title', v_version.title),
        'publish:' || p_version_id::text || ':' || t.profile_id::text,
        now(),
        'pending'
    FROM public.timetable_entries te
    JOIN public.teachers t ON t.id = te.teacher_id
    WHERE te.version_id = p_version_id
      AND t.profile_id IS NOT NULL
      AND t.is_active = true
    ON CONFLICT (idempotency_key) DO NOTHING;

    INSERT INTO public.audit_logs (actor_profile_id, action, entity_type, entity_id, summary_ar, new_data)
    VALUES (
        v_actor,
        'publish_timetable',
        'timetable_version',
        p_version_id,
        'قام المدير بنشر نسخة الجدول: ' || v_version.title,
        jsonb_build_object('version_id', p_version_id, 'entries_count', v_entry_count, 'notes', p_notes)
    );

    RETURN jsonb_build_object(
        'published', true,
        'version_id', p_version_id,
        'entries_count', v_entry_count,
        'affected_teachers', v_affected_teachers
    );
END;
$$;

-- 9. Transactional Substitute Assignment Approval
CREATE OR REPLACE FUNCTION public.approve_substitute_assignment(
    p_absence_id uuid,
    p_timetable_entry_id uuid,
    p_substitute_teacher_id uuid,
    p_assignment_date date,
    p_notes text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_entry record;
    v_sub_conflict int;
    v_sub_absent int;
    v_sub_id uuid;
    v_orig_profile uuid;
    v_sub_profile uuid;
    v_sub_name text;
    v_class_code text;
    v_subject_name text;
    v_period_name text;
BEGIN
    IF v_actor IS NOT NULL AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'صلاحية المدير مطلوبة لاعتماد المدرس البديل';
    END IF;

    SELECT te.*, c.code AS class_code, s.name_ar AS subject_name, p.name_ar AS period_name
    INTO v_entry
    FROM public.timetable_entries te
    JOIN public.classes c ON c.id = te.class_id
    JOIN public.subjects s ON s.id = te.subject_id
    JOIN public.periods p ON p.id = te.period_id
    WHERE te.id = p_timetable_entry_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'الحصة غير موجودة';
    END IF;

    IF v_entry.teacher_id = p_substitute_teacher_id THEN
        RAISE EXCEPTION 'لا يمكن تعيين نفس المدرس كبديل لنفسه';
    END IF;

    -- Check substitute teacher is not busy in regular timetable at same slot
    SELECT COUNT(*) INTO v_sub_conflict
    FROM public.timetable_entries te
    WHERE te.version_id = v_entry.version_id
      AND te.school_day_id = v_entry.school_day_id
      AND te.period_id = v_entry.period_id
      AND te.teacher_id = p_substitute_teacher_id
      AND te.is_cancelled = false;

    IF v_sub_conflict > 0 THEN
        RAISE EXCEPTION 'المدرس البديل لديه حصة أخرى في نفس التوقيت';
    END IF;

    -- Check substitute teacher is not already substituting another class at same date & period
    SELECT COUNT(*) INTO v_sub_conflict
    FROM public.substitute_assignments sa
    JOIN public.timetable_entries te ON te.id = sa.timetable_entry_id
    WHERE sa.assignment_date = p_assignment_date
      AND sa.substitute_teacher_id = p_substitute_teacher_id
      AND sa.status = 'assigned'
      AND te.school_day_id = v_entry.school_day_id
      AND te.period_id = v_entry.period_id;

    IF v_sub_conflict > 0 THEN
        RAISE EXCEPTION 'المدرس البديل مكلف بحصة بديلة أخرى في نفس التوقيت';
    END IF;

    -- Check substitute teacher is not absent on that date
    SELECT COUNT(*) INTO v_sub_absent
    FROM public.teacher_absences ta
    WHERE ta.teacher_id = p_substitute_teacher_id
      AND ta.status = 'active'
      AND p_assignment_date BETWEEN ta.absence_date AND ta.end_date;

    IF v_sub_absent > 0 THEN
        RAISE EXCEPTION 'المدرس البديل مسجل غائبًا في هذا التاريخ';
    END IF;

    INSERT INTO public.substitute_assignments (
        absence_id, timetable_entry_id, original_teacher_id, substitute_teacher_id,
        assignment_date, status, notes, assigned_by
    )
    VALUES (
        p_absence_id, p_timetable_entry_id, v_entry.teacher_id, p_substitute_teacher_id,
        p_assignment_date, 'assigned', p_notes, v_actor
    )
    ON CONFLICT (timetable_entry_id, assignment_date)
    DO UPDATE SET
        substitute_teacher_id = EXCLUDED.substitute_teacher_id,
        status = 'assigned',
        notes = EXCLUDED.notes,
        assigned_by = EXCLUDED.assigned_by
    RETURNING id INTO v_sub_id;

    SELECT profile_id INTO v_orig_profile FROM public.teachers WHERE id = v_entry.teacher_id;
    SELECT profile_id, full_name INTO v_sub_profile, v_sub_name FROM public.teachers WHERE id = p_substitute_teacher_id;

    -- Cancel pending reminders for original teacher on this date
    UPDATE public.notifications
    SET status = 'cancelled'
    WHERE related_entry_id = p_timetable_entry_id
      AND related_date = p_assignment_date
      AND recipient_profile_id = v_orig_profile
      AND status = 'pending';

    -- Notify substitute teacher
    IF v_sub_profile IS NOT NULL THEN
        INSERT INTO public.notifications (
            recipient_profile_id, type, title, body, data, idempotency_key,
            scheduled_for, status, related_entry_id, related_date
        )
        VALUES (
            v_sub_profile,
            'substitute_assigned',
            'تم تكليفك بحصة بديلة',
            'تم إسناد حصة بديلة لك: ' || v_entry.subject_name || ' – فصل ' || v_entry.class_code || ' (' || v_entry.period_name || ') بتاريخ ' || p_assignment_date::text,
            jsonb_build_object(
                'substitute_assignment_id', v_sub_id,
                'timetable_entry_id', p_timetable_entry_id,
                'assignment_date', p_assignment_date
            ),
            'sub_assigned:' || v_sub_id::text || ':' || p_substitute_teacher_id::text,
            now(),
            'pending',
            p_timetable_entry_id,
            p_assignment_date
        )
        ON CONFLICT (idempotency_key) DO NOTHING;
    END IF;

    INSERT INTO public.audit_logs (
        actor_profile_id, action, entity_type, entity_id, summary_ar, affected_teacher_id, new_data
    )
    VALUES (
        v_actor,
        'assign_substitute',
        'substitute_assignment',
        v_sub_id,
        'تم تعيين الأستاذ ' || COALESCE(v_sub_name, '') || ' بديلًا لحصة ' || v_entry.subject_name || ' فصل ' || v_entry.class_code || ' بتاريخ ' || p_assignment_date::text,
        p_substitute_teacher_id,
        jsonb_build_object('entry_id', p_timetable_entry_id, 'date', p_assignment_date, 'substitute_teacher_id', p_substitute_teacher_id)
    );

    RETURN v_sub_id;
END;
$$;

-- 10. Live Classes RPC (Egypt Timezone aware)
CREATE OR REPLACE FUNCTION public.get_live_classes(p_now timestamptz DEFAULT now())
RETURNS TABLE (
    entry_id uuid,
    subject_name text,
    teacher_id uuid,
    teacher_name text,
    is_substitute boolean,
    stage_name text,
    grade_name text,
    class_code text,
    period_number int,
    period_name text,
    start_time time,
    end_time time,
    remaining_seconds int
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_tz text;
    v_local_ts timestamp;
    v_local_date date;
    v_local_time time;
    v_dow int;
    v_blocked boolean;
BEGIN
    IF auth.uid() IS NOT NULL AND NOT (public.is_admin() OR public.is_active_teacher()) THEN
        RETURN;
    END IF;

    SELECT timezone INTO v_tz FROM public.school_settings WHERE id = 1;
    v_tz := COALESCE(v_tz, 'Africa/Cairo');
    v_local_ts := p_now AT TIME ZONE v_tz;
    v_local_date := v_local_ts::date;
    v_local_time := v_local_ts::time;
    v_dow := EXTRACT(DOW FROM v_local_ts)::int;

    SELECT EXISTS (
        SELECT 1 FROM public.holidays h
        WHERE h.blocks_classes = true
          AND v_local_date BETWEEN h.event_date AND COALESCE(h.end_date, h.event_date)
    ) INTO v_blocked;

    IF v_blocked THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT
        te.id AS entry_id,
        sub.name_ar AS subject_name,
        COALESCE(sub_t.id, orig_t.id) AS teacher_id,
        COALESCE(sub_t.full_name, orig_t.full_name) AS teacher_name,
        (sa.id IS NOT NULL) AS is_substitute,
        st.name_ar AS stage_name,
        g.name_ar AS grade_name,
        c.code AS class_code,
        p.period_number,
        p.name_ar AS period_name,
        p.start_time,
        p.end_time,
        GREATEST(0, EXTRACT(EPOCH FROM (p.end_time - v_local_time))::int) AS remaining_seconds
    FROM public.timetable_versions tv
    JOIN public.timetable_entries te ON te.version_id = tv.id
    JOIN public.school_days sd ON sd.id = te.school_day_id
    JOIN public.periods p ON p.id = te.period_id
    JOIN public.classes c ON c.id = te.class_id
    JOIN public.grades g ON g.id = c.grade_id
    JOIN public.educational_stages st ON st.id = g.stage_id
    JOIN public.subjects sub ON sub.id = te.subject_id
    JOIN public.teachers orig_t ON orig_t.id = te.teacher_id
    LEFT JOIN public.substitute_assignments sa
        ON sa.timetable_entry_id = te.id
       AND sa.assignment_date = v_local_date
       AND sa.status = 'assigned'
    LEFT JOIN public.teachers sub_t ON sub_t.id = sa.substitute_teacher_id
    WHERE tv.status = 'published'
      AND te.is_cancelled = false
      AND sd.day_of_week = v_dow
      AND sd.is_school_day = true
      AND p.is_break = false
      AND p.is_active = true
      AND v_local_time >= p.start_time
      AND v_local_time < p.end_time
      AND (
          public.is_admin()
          OR COALESCE(sub_t.id, orig_t.id) = public.current_teacher_id()
      )
    ORDER BY st.sort_order, g.sort_order, c.section_number;
END;
$$;
