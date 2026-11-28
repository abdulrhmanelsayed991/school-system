-- Split-period support: a slot (version/class/day/period) can hold up to two half entries.
-- half: NULL = full period, 1 = first half, 2 = second half.
ALTER TABLE public.timetable_entries ADD COLUMN IF NOT EXISTS half smallint;

ALTER TABLE public.timetable_entries DROP CONSTRAINT IF EXISTS uq_timetable_class_slot;
ALTER TABLE public.timetable_entries DROP CONSTRAINT IF EXISTS uq_timetable_teacher_slot;

CREATE UNIQUE INDEX IF NOT EXISTS uq_timetable_class_slot
  ON public.timetable_entries (version_id, class_id, school_day_id, period_id, COALESCE(half, 0));

CREATE UNIQUE INDEX IF NOT EXISTS uq_timetable_teacher_slot
  ON public.timetable_entries (version_id, teacher_id, school_day_id, period_id, COALESCE(half, 0));

-- Keep clone copies faithful: carry the half column too.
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
        is_locked, is_cancelled, cancellation_reason, notes, half
    )
    SELECT
        v_new_id, class_id, subject_id, teacher_id, school_day_id, period_id,
        is_locked, is_cancelled, cancellation_reason, notes, half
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
