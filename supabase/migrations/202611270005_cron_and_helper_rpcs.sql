-- ============================================================================
-- 202611270005_cron_and_helper_rpcs.sql
-- Additional transactional RPCs for timetable editing, audit logging, and reminder invalidation
-- ============================================================================

-- Cancel pending reminders for a timetable entry (e.g. when moved, deleted, or cancelled)
CREATE OR REPLACE FUNCTION public.invalidate_entry_reminders()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        UPDATE public.notifications
        SET status = 'cancelled'
        WHERE related_entry_id = OLD.id
          AND status = 'pending';
        RETURN OLD;
    END IF;

    IF (NEW.is_cancelled = true AND OLD.is_cancelled = false)
       OR (NEW.school_day_id IS DISTINCT FROM OLD.school_day_id)
       OR (NEW.period_id IS DISTINCT FROM OLD.period_id)
       OR (NEW.teacher_id IS DISTINCT FROM OLD.teacher_id)
    THEN
        UPDATE public.notifications
        SET status = 'cancelled'
        WHERE related_entry_id = NEW.id
          AND status = 'pending';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_invalidate_entry_reminders ON public.timetable_entries;
CREATE TRIGGER trg_invalidate_entry_reminders
AFTER UPDATE OR DELETE ON public.timetable_entries
FOR EACH ROW EXECUTE FUNCTION public.invalidate_entry_reminders();

-- Clone an existing timetable version into a new Draft version
CREATE OR REPLACE FUNCTION public.clone_timetable_version(
    p_source_version_id uuid,
    p_new_title text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_new_id uuid;
BEGIN
    IF v_actor IS NOT NULL AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'صلاحية المدير مطلوبة';
    END IF;

    INSERT INTO public.timetable_versions (title, status, source_version_id, created_by)
    VALUES (p_new_title, 'draft', p_source_version_id, v_actor)
    RETURNING id INTO v_new_id;

    INSERT INTO public.timetable_entries (
        version_id, class_id, subject_id, teacher_id, school_day_id, period_id,
        is_locked, is_cancelled, cancellation_reason, notes
    )
    SELECT
        v_new_id, class_id, subject_id, teacher_id, school_day_id, period_id,
        is_locked, is_cancelled, cancellation_reason, notes
    FROM public.timetable_entries
    WHERE version_id = p_source_version_id;

    INSERT INTO public.audit_logs (actor_profile_id, action, entity_type, entity_id, summary_ar, new_data)
    VALUES (
        v_actor,
        'clone_timetable',
        'timetable_version',
        v_new_id,
        'تم إنشاء نسخة جدول جديدة (' || p_new_title || ') من نسخة سابقة',
        jsonb_build_object('source_version_id', p_source_version_id, 'new_version_id', v_new_id)
    );

    RETURN v_new_id;
END;
$$;

-- Compare two timetable versions and return slot differences
CREATE OR REPLACE FUNCTION public.compare_timetable_versions(
    p_version_a uuid,
    p_version_b uuid
)
RETURNS TABLE (
    change_type text,
    class_code text,
    day_name text,
    period_name text,
    subject_a text,
    teacher_a text,
    subject_b text,
    teacher_b text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    WITH a AS (
        SELECT te.class_id, te.school_day_id, te.period_id,
               s.name_ar AS subject_name, t.full_name AS teacher_name
        FROM public.timetable_entries te
        JOIN public.subjects s ON s.id = te.subject_id
        JOIN public.teachers t ON t.id = te.teacher_id
        WHERE te.version_id = p_version_a
    ),
    b AS (
        SELECT te.class_id, te.school_day_id, te.period_id,
               s.name_ar AS subject_name, t.full_name AS teacher_name
        FROM public.timetable_entries te
        JOIN public.subjects s ON s.id = te.subject_id
        JOIN public.teachers t ON t.id = te.teacher_id
        WHERE te.version_id = p_version_b
    )
    SELECT
        CASE
            WHEN a.class_id IS NULL THEN 'added'
            WHEN b.class_id IS NULL THEN 'removed'
            ELSE 'modified'
        END AS change_type,
        c.code AS class_code,
        sd.name_ar AS day_name,
        p.name_ar AS period_name,
        a.subject_name AS subject_a,
        a.teacher_name AS teacher_a,
        b.subject_name AS subject_b,
        b.teacher_name AS teacher_b
    FROM a
    FULL OUTER JOIN b
        ON a.class_id = b.class_id
       AND a.school_day_id = b.school_day_id
       AND a.period_id = b.period_id
    JOIN public.classes c ON c.id = COALESCE(a.class_id, b.class_id)
    JOIN public.school_days sd ON sd.id = COALESCE(a.school_day_id, b.school_day_id)
    JOIN public.periods p ON p.id = COALESCE(a.period_id, b.period_id)
    WHERE a.subject_name IS DISTINCT FROM b.subject_name
       OR a.teacher_name IS DISTINCT FROM b.teacher_name
    ORDER BY c.code, sd.sort_order, p.sort_order;
$$;
