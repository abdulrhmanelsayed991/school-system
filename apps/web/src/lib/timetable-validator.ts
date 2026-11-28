import type {
  Period,
  SchoolDay,
  Teacher,
  TeacherAvailability,
  TimetableEntry,
} from "@/types/database";

export interface EntryCandidate {
  id?: string; // existing entry id if moving/editing
  class_id: string;
  subject_id: string;
  teacher_id: string;
  school_day_id: string;
  period_id: string;
  half?: number | null; // NULL/undefined = full period, 1 = first half, 2 = second half
}

export interface ConflictResult {
  valid: boolean;
  reasons: string[];
}

export function validateManualTimetableChange(params: {
  candidate: EntryCandidate;
  existingEntries: TimetableEntry[];
  teachers: Teacher[];
  teacherSubjects: { teacher_id: string; subject_id: string }[];
  availability: TeacherAvailability[];
  periods: Period[];
  days: SchoolDay[];
}): ConflictResult {
  const {
    candidate,
    existingEntries,
    teachers,
    teacherSubjects,
    availability,
    periods,
    days,
  } = params;
  const reasons: string[] = [];

  const day = days.find((d) => d.id === candidate.school_day_id);
  if (!day || !day.is_school_day) {
    reasons.push("اليوم المحدد ليس يوم دراسة فعالًا.");
  }

  const period = periods.find((p) => p.id === candidate.period_id);
  if (!period || period.is_break || !period.is_active) {
    reasons.push("لا يمكن جدولة حصة أثناء وقت الاستراحة أو في فترة غير مفعلة.");
  }

  const teacher = teachers.find((t) => t.id === candidate.teacher_id);
  if (!teacher || !teacher.is_active) {
    reasons.push("المدرس المحدد غير موجود أو حسابه معطل.");
  }

  // Check subject qualification if teacher has qualifications defined
  const teacherQuals = teacherSubjects.filter((ts) => ts.teacher_id === candidate.teacher_id);
  if (
    teacherQuals.length > 0 &&
    !teacherQuals.some((ts) => ts.subject_id === candidate.subject_id)
  ) {
    reasons.push(`المدرس ${teacher?.full_name ?? ""} غير مؤهل لتدريس هذه المادة.`);
  }

  // Check teacher availability
  const unavail = availability.find(
    (av) =>
      av.teacher_id === candidate.teacher_id &&
      av.school_day_id === candidate.school_day_id &&
      av.period_id === candidate.period_id &&
      !av.is_available
  );
  if (unavail) {
    reasons.push(`المدرس ${teacher?.full_name ?? ""} غير متاح في هذا التوقيت.`);
  }

  const otherEntries = existingEntries.filter((e) => e.id !== candidate.id && !e.is_cancelled);

  // Split-period rule: two entries may share a slot only when they are
  // opposite halves (1 and 2) of the SAME class. A full-period entry
  // conflicts with anything in the slot.
  const sameHalfOrFull = (a: number | null | undefined, b: number | null | undefined) =>
    a == null || b == null || a === b;

  // Check teacher double-booking
  const teacherConflict = otherEntries.find(
    (e) =>
      e.teacher_id === candidate.teacher_id &&
      e.school_day_id === candidate.school_day_id &&
      e.period_id === candidate.period_id &&
      !(
        e.class_id === candidate.class_id &&
        e.half != null &&
        candidate.half != null &&
        e.half !== candidate.half
      )
  );
  if (teacherConflict) {
    reasons.push(`تعارض مدرس: ${teacher?.full_name ?? "المدرس"} لديه حصة أخرى في نفس التوقيت.`);
  }

  // Check class double-booking
  const classConflict = otherEntries.find(
    (e) =>
      e.class_id === candidate.class_id &&
      e.school_day_id === candidate.school_day_id &&
      e.period_id === candidate.period_id &&
      sameHalfOrFull(e.half, candidate.half)
  );
  if (classConflict) {
    reasons.push("تعارض فصل: هذا الفصل لديه حصة أخرى مسجلة في نفس اليوم والحصة.");
  }

  // Check teacher weekly quota
  if (teacher) {
    const teacherWeeklyCount = otherEntries.filter(
      (e) => e.teacher_id === candidate.teacher_id
    ).length;
    if (teacherWeeklyCount + 1 > teacher.weekly_quota) {
      reasons.push(
        `تجاوز عدد الحصص الأسبوعي: عدد حصص المدرس ${teacher.full_name} هو ${teacher.weekly_quota} حصة وقد اكتمل.`
      );
    }

    const teacherDailyCount = otherEntries.filter(
      (e) =>
        e.teacher_id === candidate.teacher_id &&
        e.school_day_id === candidate.school_day_id
    ).length;
    if (teacherDailyCount + 1 > teacher.max_daily_periods) {
      reasons.push(
        `تجاوز الحد اليومي: الحد الأقصى للمدرس ${teacher.full_name} هو ${teacher.max_daily_periods} حصص يوميًا.`
      );
    }
  }

  return {
    valid: reasons.length === 0,
    reasons,
  };
}
