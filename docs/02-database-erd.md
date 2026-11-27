# مخطط قاعدة البيانات — PostgreSQL Database ERD & Schema Specification

## 1. مخطط العلاقات (Entity Relationship Diagram)

```mermaid
erDiagram
    profiles ||--o| teachers : "links auth user"
    educational_stages ||--|{ grades : "contains"
    grades ||--|{ classes : "contains"
    grades ||--|{ grade_subjects : "requires"
    subjects ||--|{ grade_subjects : "assigned to"
    teachers ||--|{ teacher_subjects : "qualified for"
    subjects ||--|{ teacher_subjects : "taught by"
    teachers ||--|{ teacher_class_assignments : "assigned to"
    classes ||--|{ teacher_class_assignments : "has teacher"
    subjects ||--|{ teacher_class_assignments : "for subject"
    teachers ||--|{ teacher_availability : "available at"
    school_days ||--|{ teacher_availability : "day"
    periods ||--|{ teacher_availability : "period"
    timetable_versions ||--|{ timetable_entries : "contains"
    timetable_versions ||--o{ timetable_publications : "published in"
    classes ||--|{ timetable_entries : "scheduled in"
    subjects ||--|{ timetable_entries : "subject"
    teachers ||--|{ timetable_entries : "teaches"
    school_days ||--|{ timetable_entries : "on day"
    periods ||--|{ timetable_entries : "at period"
    teachers ||--|{ teacher_absences : "absent"
    teacher_absences ||--|{ substitute_assignments : "triggers"
    timetable_entries ||--|{ substitute_assignments : "covered by"
    teachers ||--|{ substitute_assignments : "substitute"
    teachers ||--|{ leave_requests : "submits"
    profiles ||--|{ notifications : "receives"
    profiles ||--|| notification_preferences : "configures"
    profiles ||--|{ notification_devices : "registers"
    profiles ||--|{ audit_logs : "performs"
```

---

## 2. الجداول الأساسية (25 جدولًا مترابطًا)

1. **`profiles`**: معرف المستخدم (`id` مرتبط بـ `auth.users`), `full_name`, `email`, `username`, `phone`, `role` (`admin` | `teacher`), `is_active`, `created_at`, `updated_at`.
2. **`school_settings`**: إعدادات المدرسة الواحدة (`school_name`, `school_logo_url`, `timezone` افتراضي `Africa/Cairo`, `academic_year`, `period_duration_minutes`, `prevent_same_subject_twice_daily`, `ai_assistant_enabled`, `reminder_10_min_enabled`, `updated_at`).
3. **`educational_stages`**: المراحل (`id`, `name_ar`, `code`, `sort_order`, `is_prep_suffix` لتطبيق حرف `ع` على المرحلة الإعدادية، `is_active`).
4. **`grades`**: الصفوف (`id`, `stage_id`, `name_ar`, `grade_number`, `sort_order`, `is_active`).
5. **`classes`**: الفصول (`id`, `grade_id`, `section_number`, `code` مثل `1/1` أو `1/1 ع`, `full_name` مثل `الصف الأول الإعدادي – فصل 1/1 ع`, `capacity`, `is_active`, قيد فريد `(grade_id, section_number)`).
6. **`subjects`**: المواد (`id`, `name_ar`, `code`, `color_hex`, `is_core`, `is_active`).
7. **`grade_subjects`**: نصاب المادة الأسبوعي على مستوى الصف (`id`, `grade_id`, `subject_id`, `weekly_periods`, قيد فريد `(grade_id, subject_id)`).
8. **`class_subject_requirements`**: تخصيص الحصص على مستوى الفصل إن اختلف عن الصف (`id`, `class_id`, `subject_id`, `weekly_periods`, قيد فريد `(class_id, subject_id)`).
9. **`teachers`**: بيانات المدرسين (`id`, `profile_id` فريد، `employee_code`, `full_name`, `email`, `phone`, `weekly_quota`, `max_daily_periods`, `is_active`).
10. **`teacher_subjects`**: المواد المؤهل لها المدرس (`id`, `teacher_id`, `subject_id`, قيد فريد `(teacher_id, subject_id)`).
11. **`teacher_class_assignments`**: إسناد المدرس لتدريس مادة لفصل محدد (`id`, `teacher_id`, `class_id`, `subject_id`, `weekly_periods`, قيد فريد `(class_id, subject_id)`).
12. **`school_days`**: أيام الأسبوع (`id`, `day_of_week` من 0=الأحد إلى 6=السبت، `name_ar`, `is_school_day`, `sort_order`).
13. **`periods`**: الحصص والاستراحات الموحدة (`id`, `period_number`, `name_ar`, `start_time`, `end_time`, `is_break`, `sort_order`, قيد فحص `end_time > start_time`).
14. **`teacher_availability`**: توافر المدرس حسب اليوم والحصة (`id`, `teacher_id`, `school_day_id`, `period_id`, `is_available`, قيد فريد `(teacher_id, school_day_id, period_id)`).
15. **`timetable_versions`**: نسخ الجداول (`id`, `version_number`, `title`, `status` [`draft` | `under_review` | `published` | `archived`], `source_version_id`, `notes`, `generation_metrics` JSONB, `created_by`, `published_by`, `published_at`, `created_at`).
16. **`timetable_entries`**: حصص الجدول (`id`, `version_id`, `class_id`, `subject_id`, `teacher_id`, `school_day_id`, `period_id`, `is_locked`, `is_cancelled`, `cancellation_reason`, `notes`).
    - **قيود التكامل الصارمة**:
      - `UNIQUE (version_id, class_id, school_day_id, period_id)` — مستحيل وجود فصل في حصتين متزامنتين.
      - `UNIQUE (version_id, teacher_id, school_day_id, period_id)` — مستحيل وجود مدرس في حصتين متزامنتين.
17. **`timetable_publications`**: سجل نشر النسخ (`id`, `version_id`, `published_by`, `published_at`, `notes`, `affected_teachers_count`).
18. **`holidays`**: التقويم المدرسي (`id`, `title`, `event_date`, `end_date`, `event_type` [`official_holiday` | `school_holiday` | `exam_day` | `activity_day` | `exceptional_study_day`], `blocks_classes`, `notes`).
19. **`teacher_absences`**: غياب المدرسين (`id`, `teacher_id`, `absence_date`, `end_date`, `reason`, `leave_request_id`, `recorded_by`, `status` [`active` | `cancelled`]).
20. **`substitute_assignments`**: تعيين البدلاء (`id`, `absence_id`, `timetable_entry_id`, `original_teacher_id`, `substitute_teacher_id`, `assignment_date`, `status` [`assigned` | `completed` | `cancelled`], `assigned_by`, قيد فريد `(timetable_entry_id, assignment_date)` لمنع تعارض تغطية الحصة نفسها).
21. **`leave_requests`**: طلبات الإجازة والتعديل (`id`, `teacher_id`, `request_category` [`leave` | `schedule_change`], `leave_type`, `start_date`, `end_date`, `notes`, `status` [`pending` | `approved` | `rejected`], `rejection_reason`, `reviewed_by`, `reviewed_at`).
22. **`notifications`**: الإشعارات المجدولة والفورية (`id`, `recipient_profile_id`, `type`, `title`, `body`, `data` JSONB, `idempotency_key` UNIQUE, `scheduled_for`, `sent_at`, `read_at`, `status` [`pending` | `sent` | `failed` | `cancelled`], `retry_count`, `error_message`, `related_entry_id`, `related_date`).
23. **`notification_preferences`**: تفضيلات إشعارات المدرس (`profile_id` PK, `remind_10_min`, `remind_5_min`, `schedule_changes`, `substitute_alerts`, `updated_at`).
24. **`notification_devices`**: رموز أجهزة FCM (`id`, `profile_id`, `fcm_token` UNIQUE, `platform` [`android` | `ios` | `web`], `device_name`, `is_active`, `last_seen_at`).
25. **`audit_logs`**: سجل التعديلات الشامل (`id`, `actor_profile_id`, `action`, `entity_type`, `entity_id`, `summary_ar`, `old_data` JSONB, `new_data` JSONB, `affected_teacher_id`, `created_at`).

---

## 3. الدوال والمشغلات (PostgreSQL Functions & Triggers)

- **`generate_class_code_and_name()`**: Trigger تلقائي يحسب `code` (`1/1` أو `1/1 ع` إذا كانت المرحلة `is_prep_suffix = true`) و`full_name` مثل `الصف الأول الإعدادي – فصل 1/1 ع`.
- **`publish_timetable_version(p_version_id uuid, p_notes text)`**: دالة Transactional تؤرشف النسخة المنشورة السابقة (`archived`)، وتعتمد النسخة الجديدة (`published`)، وتتحقق من عدم وجود تعارضات قبل النشر، وتكتب في `timetable_publications` و`audit_logs` في معاملة واحدة (Atomic Transaction).
- **`approve_substitute_assignment(...)`**: دالة Transactional تعيّن المدرس البديل، تتحقق من خلو جدول البديل في نفس اليوم والحصة، تلغي تذكير المدرس الأصلي في ذلك التاريخ، وتنشئ إشعار البديل.
- **`get_live_classes(p_now timestamptz)`**: دالة SQL تحسب الحصص الجارية الآن في توقيت المدرسة (`Africa/Cairo`) مع مراعاة العطلات (`holidays.blocks_classes`) والبدلاء (`substitute_assignments`) والحصص الملغاة.
- **`prevent_teacher_privilege_escalation()`**: Trigger يمنع أي مستخدم غير Admin من تغيير `role` أو `is_active`.
