-- ============================================================================
-- supabase/seed.sql
-- Sample classes & demo assignments for testing (safe to run after migrations)
-- ============================================================================

-- Create sample classes for Grade 1 Primary (1/1, 1/2) and Grade 1 Prep (1/1 ع, 1/2 ع)
DO $$
DECLARE
    v_g1_primary uuid;
    v_g1_prep uuid;
BEGIN
    SELECT g.id INTO v_g1_primary
    FROM public.grades g
    JOIN public.educational_stages s ON s.id = g.stage_id
    WHERE s.code = 'PRIMARY' AND g.grade_number = 1;

    SELECT g.id INTO v_g1_prep
    FROM public.grades g
    JOIN public.educational_stages s ON s.id = g.stage_id
    WHERE s.code = 'PREP' AND g.grade_number = 1;

    IF v_g1_primary IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.classes WHERE grade_id = v_g1_primary) THEN
        PERFORM public.create_classes_bulk(v_g1_primary, 2, 32);
    END IF;

    IF v_g1_prep IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.classes WHERE grade_id = v_g1_prep) THEN
        PERFORM public.create_classes_bulk(v_g1_prep, 2, 34);
    END IF;
END;
$$;
