-- ============================================================================
-- 202611270004_seed_defaults.sql
-- Default Egyptian School Structure, School Days (Sat-Thu), Sample Periods
-- ============================================================================

INSERT INTO public.school_settings (id, school_name, timezone, academic_year)
VALUES (1, 'المدرسة الذكية النموذجية', 'Africa/Cairo', '2026-2027')
ON CONFLICT (id) DO NOTHING;

-- Educational Stages
INSERT INTO public.educational_stages (name_ar, code, sort_order, is_prep_suffix, is_active) VALUES
('المرحلة الابتدائية', 'PRIMARY', 1, false, true),
('المرحلة الإعدادية', 'PREP', 2, true, true),
('المرحلة الثانوية', 'SECONDARY', 3, false, true),
('رياض الأطفال', 'KG', 0, false, false)
ON CONFLICT (code) DO NOTHING;

-- Grades for Primary (1..6)
WITH st AS (SELECT id FROM public.educational_stages WHERE code = 'PRIMARY')
INSERT INTO public.grades (stage_id, name_ar, grade_number, sort_order)
SELECT st.id, v.name_ar, v.grade_number, v.grade_number
FROM st, (VALUES
    (1, 'الصف الأول الابتدائي'),
    (2, 'الصف الثاني الابتدائي'),
    (3, 'الصف الثالث الابتدائي'),
    (4, 'الصف الرابع الابتدائي'),
    (5, 'الصف الخامس الابتدائي'),
    (6, 'الصف السادس الابتدائي')
) AS v(grade_number, name_ar)
ON CONFLICT (stage_id, grade_number) DO NOTHING;

-- Grades for Prep (1..3) -> Classes will get 'ع' suffix automatically
WITH st AS (SELECT id FROM public.educational_stages WHERE code = 'PREP')
INSERT INTO public.grades (stage_id, name_ar, grade_number, sort_order)
SELECT st.id, v.name_ar, v.grade_number, v.grade_number
FROM st, (VALUES
    (1, 'الصف الأول الإعدادي'),
    (2, 'الصف الثاني الإعدادي'),
    (3, 'الصف الثالث الإعدادي')
) AS v(grade_number, name_ar)
ON CONFLICT (stage_id, grade_number) DO NOTHING;

-- Grades for Secondary (1..3)
WITH st AS (SELECT id FROM public.educational_stages WHERE code = 'SECONDARY')
INSERT INTO public.grades (stage_id, name_ar, grade_number, sort_order)
SELECT st.id, v.name_ar, v.grade_number, v.grade_number
FROM st, (VALUES
    (1, 'الصف الأول الثانوي'),
    (2, 'الصف الثاني الثانوي'),
    (3, 'الصف الثالث الثانوي')
) AS v(grade_number, name_ar)
ON CONFLICT (stage_id, grade_number) DO NOTHING;

-- Grades for KG (optional, inactive by default)
WITH st AS (SELECT id FROM public.educational_stages WHERE code = 'KG')
INSERT INTO public.grades (stage_id, name_ar, grade_number, sort_order, is_active)
SELECT st.id, v.name_ar, v.grade_number, v.grade_number, false
FROM st, (VALUES
    (1, 'المستوى الأول رياض أطفال (KG1)'),
    (2, 'المستوى الثاني رياض أطفال (KG2)')
) AS v(grade_number, name_ar)
ON CONFLICT (stage_id, grade_number) DO NOTHING;

-- School Days (Default Sat-Thu active, Friday holiday)
INSERT INTO public.school_days (day_of_week, name_ar, is_school_day, sort_order) VALUES
(6, 'السبت', true, 1),
(0, 'الأحد', true, 2),
(1, 'الاثنين', true, 3),
(2, 'الثلاثاء', true, 4),
(3, 'الأربعاء', true, 5),
(4, 'الخميس', true, 6),
(5, 'الجمعة', false, 7)
ON CONFLICT (day_of_week) DO NOTHING;

-- Default Editable Periods (6 classes + 1 break)
INSERT INTO public.periods (period_number, name_ar, start_time, end_time, is_break, sort_order) VALUES
(1, 'الحصة الأولى', '08:00', '08:45', false, 1),
(2, 'الحصة الثانية', '08:45', '09:30', false, 2),
(3, 'الحصة الثالثة', '09:30', '10:15', false, 3),
(0, 'الفسحة', '10:15', '10:35', true, 4),
(4, 'الحصة الرابعة', '10:35', '11:20', false, 5),
(5, 'الحصة الخامسة', '11:20', '12:05', false, 6),
(6, 'الحصة السادسة', '12:05', '12:50', false, 7)
ON CONFLICT (sort_order) DO NOTHING;

-- Common Default Subjects
INSERT INTO public.subjects (name_ar, code, color_hex, is_core) VALUES
('اللغة العربية', 'AR', '#1D4ED8', true),
('الرياضيات', 'MATH', '#0F766E', true),
('اللغة الإنجليزية', 'EN', '#7C3AED', true),
('العلوم', 'SCI', '#16A34A', true),
('الدراسات الاجتماعية', 'SOC', '#EA580C', true),
('التربية الدينية', 'REL', '#047857', false),
('الحاسب الآلي', 'ICT', '#0284C7', false),
('التربية الرياضية', 'PE', '#D97706', false)
ON CONFLICT (name_ar) DO NOTHING;
