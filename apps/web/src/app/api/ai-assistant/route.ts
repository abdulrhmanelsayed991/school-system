import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, createServiceRoleClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { getSchoolLocalNow, timeToSeconds } from "@/lib/school-utils";

const aiQuerySchema = z.object({
  question: z.string().min(2).max(500),
});

export async function POST(req: Request) {
  try {
    const { profile } = await requireAdmin();
    const rl = checkRateLimit(`ai-assistant:${profile.id}`, 30, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({ error: "تم تجاوز الحد المؤقت للاستعلامات" }, { status: 429 });
    }

    const body = await req.json();
    const parsed = aiQuerySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "اكتب سؤالك بوضوح" }, { status: 400 });
    }

    const q = parsed.data.question.trim();
    const service = createServiceRoleClient();

    const { data: settings } = await service
      .from("school_settings")
      .select("ai_assistant_enabled, timezone")
      .eq("id", 1)
      .single();

    if (settings && !settings.ai_assistant_enabled) {
      return NextResponse.json(
        { error: "المساعد الذكي معطل من إعدادات المدرسة" },
        { status: 403 }
      );
    }

    const tz = settings?.timezone ?? "Africa/Cairo";
    const nowLocal = getSchoolLocalNow(new Date(), tz);

    const [
      { data: teachers },
      { data: days },
      { data: periods },
      { data: classes },
      { data: subjects },
      { data: pubVersion },
      { data: latestDraft },
      { data: auditLogs },
      { data: assignments },
      { data: gradeSubjects },
    ] = await Promise.all([
      service.from("teachers").select("*").eq("is_active", true),
      service.from("school_days").select("*").eq("is_school_day", true).order("sort_order"),
      service.from("periods").select("*").eq("is_active", true).order("sort_order"),
      service.from("classes").select("*, grade:grades(name_ar)").eq("is_active", true),
      service.from("subjects").select("*").eq("is_active", true),
      service.from("timetable_versions").select("*").eq("status", "published").maybeSingle(),
      service
        .from("timetable_versions")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      service.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(20),
      service.from("teacher_class_assignments").select("*"),
      service.from("grade_subjects").select("*"),
    ]);

    const activeVersion = pubVersion ?? latestDraft;
    const { data: entries } = activeVersion
      ? await service
          .from("timetable_entries")
          .select("*")
          .eq("version_id", activeVersion.id)
          .eq("is_cancelled", false)
      : { data: [] };

    const teacherMap = new Map((teachers ?? []).map((t) => [t.id, t]));
    const classMap = new Map((classes ?? []).map((c) => [c.id, c]));
    const subjectMap = new Map((subjects ?? []).map((s) => [s.id, s]));
    const dayMap = new Map((days ?? []).map((d) => [d.id, d]));
    const periodMap = new Map((periods ?? []).map((p) => [p.id, p]));

    const qNorm = q.replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").toLowerCase();

    // Intent 1: Today's changes / audit logs
    if (qNorm.includes("تغيير") || qNorm.includes("تعديل") || qNorm.includes("اليوم")) {
      const todayLogs = (auditLogs ?? []).filter((l) =>
        l.created_at.startsWith(nowLocal.dateStr)
      );
      if (todayLogs.length === 0) {
        return NextResponse.json({
          answer: "لم تُسجل أي تعديلات في سجل النظام اليوم حتى الآن.",
          rows: [],
          requires_confirmation: false,
        });
      }
      return NextResponse.json({
        answer: `تم تسجيل ${todayLogs.length} تعديلات اليوم:`,
        rows: todayLogs.map((l) => ({
          الوقت: new Date(l.created_at).toLocaleTimeString("ar-EG"),
          العملية: l.summary_ar,
        })),
        requires_confirmation: false,
      });
    }

    // Intent 2: Classes starting within 10 minutes
    if (qNorm.includes("عشر دقايق") || qNorm.includes("10 دقايق") || qNorm.includes("تبدا خلال")) {
      const todayDay = (days ?? []).find((d) => d.day_of_week === nowLocal.dayOfWeek);
      const upcomingPeriods = (periods ?? []).filter((p) => {
        if (p.is_break) return false;
        const diff = timeToSeconds(p.start_time) - nowLocal.secondsSinceMidnight;
        return diff > 0 && diff <= 600;
      });
      if (!todayDay || upcomingPeriods.length === 0) {
        return NextResponse.json({
          answer: "لا توجد حصص تبدأ خلال الدقائق العشر القادمة حاليًا.",
          rows: [],
          requires_confirmation: false,
        });
      }
      const pIds = new Set(upcomingPeriods.map((p) => p.id));
      const soon = (entries ?? []).filter(
        (e) => e.school_day_id === todayDay.id && pIds.has(e.period_id)
      );
      return NextResponse.json({
        answer: `يوجد ${soon.length} حصة تبدأ خلال 10 دقائق:`,
        rows: soon.map((e) => ({
          المادة: subjectMap.get(e.subject_id)?.name_ar ?? "",
          المدرس: teacherMap.get(e.teacher_id)?.full_name ?? "",
          الفصل: classMap.get(e.class_id)?.code ?? "",
          الحصة: periodMap.get(e.period_id)?.name_ar ?? "",
        })),
        requires_confirmation: false,
      });
    }

    // Intent 3: Available teachers on specific day & period
    if (qNorm.includes("متاح") || qNorm.includes("فاضي")) {
      const matchedDay = (days ?? []).find((d) =>
        qNorm.includes(d.name_ar.replace(/[أإآ]/g, "ا").toLowerCase())
      );
      const matchedPeriod = (periods ?? []).find(
        (p) =>
          !p.is_break &&
          (qNorm.includes(p.name_ar.replace(/ة/g, "ه").toLowerCase()) ||
            qNorm.includes(`حصه ${p.period_number}`) ||
            qNorm.includes(String(p.period_number)))
      );

      if (!matchedDay || !matchedPeriod) {
        return NextResponse.json({
          answer:
            "حدّد اليوم والحصة بوضوح (مثال: اعرض المدرسين المتاحين يوم الأحد الحصة الرابعة).",
          rows: [],
          requires_confirmation: false,
        });
      }

      const busyTeacherIds = new Set(
        (entries ?? [])
          .filter(
            (e) => e.school_day_id === matchedDay.id && e.period_id === matchedPeriod.id
          )
          .map((e) => e.teacher_id)
      );
      const { data: unavailRows } = await service
        .from("teacher_availability")
        .select("teacher_id")
        .eq("school_day_id", matchedDay.id)
        .eq("period_id", matchedPeriod.id)
        .eq("is_available", false);

      const unavailIds = new Set((unavailRows ?? []).map((u) => u.teacher_id));
      const freeTeachers = (teachers ?? []).filter(
        (t) => !busyTeacherIds.has(t.id) && !unavailIds.has(t.id)
      );

      return NextResponse.json({
        answer: `المدرسون المتاحون يوم ${matchedDay.name_ar} في ${matchedPeriod.name_ar} (${freeTeachers.length} مدرسًا):`,
        rows: freeTeachers.map((t) => ({
          المدرس: t.full_name,
          "عدد الحصص الأسبوعي": t.weekly_quota,
          الهاتف: t.phone ?? "—",
        })),
        requires_confirmation: false,
      });
    }

    // Intent 4: Least loaded teachers
    if (qNorm.includes("اقل") && qNorm.includes("حصص")) {
      const counts = new Map<string, number>();
      for (const e of entries ?? []) {
        counts.set(e.teacher_id, (counts.get(e.teacher_id) ?? 0) + 1);
      }
      const sorted = [...(teachers ?? [])]
        .map((t) => ({
          المدرس: t.full_name,
          الحصص_الموزعة: counts.get(t.id) ?? 0,
          عدد_الحصص_المطلوب: t.weekly_quota,
          المتبقي: Math.max(0, t.weekly_quota - (counts.get(t.id) ?? 0)),
        }))
        .sort((a, b) => a.الحصص_الموزعة - b.الحصص_الموزعة)
        .slice(0, 10);

      return NextResponse.json({
        answer: "المدرسون الأقل في عدد الحصص الموزعة حاليًا:",
        rows: sorted,
        requires_confirmation: false,
      });
    }

    // Intent 5: Incomplete classes or undistributed subjects
    if (qNorm.includes("لم يكتمل") || qNorm.includes("ناقص") || qNorm.includes("غير موزعه")) {
      const incomplete: Record<string, string | number>[] = [];
      for (const c of classes ?? []) {
        const gradeReqs = (gradeSubjects ?? []).filter((gs) => gs.grade_id === c.grade_id);
        const expected = gradeReqs.reduce((acc, g) => acc + g.weekly_periods, 0);
        const actual = (entries ?? []).filter((e) => e.class_id === c.id).length;
        if (expected > actual) {
          incomplete.push({
            الفصل: c.full_name,
            المطلوب: expected,
            الموزع: actual,
            المتبقي: expected - actual,
          });
        }
      }
      return NextResponse.json({
        answer:
          incomplete.length > 0
            ? `توجد ${incomplete.length} فصول لم يكتمل عدد حصصها بالكامل:`
            : "جميع الفصول مكتملة وفقًا لمتطلبات الصفوف المسجلة.",
        rows: incomplete,
        requires_confirmation: false,
      });
    }

    // Intent 6: Specific teacher's classes
    const matchedTeacher = (teachers ?? []).find((t) => {
      const tNorm = t.full_name.replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").toLowerCase();
      return tNorm.split(/\s+/).some((part: string) => part.length >= 3 && qNorm.includes(part));
    });

    if (matchedTeacher) {
      const tEntries = (entries ?? []).filter((e) => e.teacher_id === matchedTeacher.id);
      return NextResponse.json({
        answer: `جدول ${matchedTeacher.full_name} (${tEntries.length} حصة):`,
        rows: tEntries.map((e) => ({
          اليوم: dayMap.get(e.school_day_id)?.name_ar ?? "",
          الحصة: periodMap.get(e.period_id)?.name_ar ?? "",
          المادة: subjectMap.get(e.subject_id)?.name_ar ?? "",
          الفصل: classMap.get(e.class_id)?.code ?? "",
        })),
        requires_confirmation: false,
      });
    }

    // Intent 7: Suggest solution / conflict proposal (requires admin confirmation, never mutates directly)
    if (qNorm.includes("اقترح") || qNorm.includes("تعارض") || qNorm.includes("حل")) {
      const unAssigned = (classes ?? []).filter(
        (c) => !(assignments ?? []).some((a) => a.class_id === c.id)
      );
      return NextResponse.json({
        answer:
          unAssigned.length > 0
            ? `توصية مبنية على بيانات المدرسة: هناك ${unAssigned.length} فصول بدون إسناد مدرسين بعد (${unAssigned.slice(0, 4).map((c) => c.code).join("، ")}). يمكنك فتح صفحة الفصول أو المدرسين لإسنادها ثم إعادة تشغيل محرك الجدول الذكي.`
            : "توصية: تأكد من أوقات توافر المدرسين في صفحة المدرسين، ويمكنك استخدام محرك الجدول الذكي مع تفعيل 'السماح بحل جزئي' لاكتشاف الحصص المسببة للتعارض.",
        rows: [],
        requires_confirmation: true,
        suggested_action: "مراجعة الإسنادات وإعادة تشغيل محرك التوليد (ينفذ فقط بتأكيد المدير)",
      });
    }

    return NextResponse.json({
      answer:
        "يمكنك سؤالي عن: المدرسين المتاحين يوم محدد وحصة محددة، جدول مدرس معين، الفصول غير المكتملة، المدرسين الأقل حصصًا، الحصص التي تبدأ خلال 10 دقائق، أو تعديلات اليوم.",
      rows: [],
      requires_confirmation: false,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "INTERNAL_ERROR";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "صلاحية المدير مطلوبة" }, { status: 403 });
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
