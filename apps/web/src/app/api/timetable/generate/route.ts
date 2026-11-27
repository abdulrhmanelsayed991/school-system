import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, createServiceRoleClient } from "@/lib/supabase/server";
import { solveTimetableWithFallback } from "@/lib/timetable-solver";
import { recordAuditLog } from "@/lib/audit";
import { checkRateLimit } from "@/lib/rate-limit";

const generateSchema = z.object({
  version_id: z.string().uuid().optional(),
  title: z.string().min(2).default("مسودة جدول تلقائية"),
  preserve_locked_only: z.boolean().default(true),
  allow_partial_solution: z.boolean().default(true),
  candidates_count: z.number().int().min(1).max(5).default(3),
  save_draft: z.boolean().default(true),
});

export async function POST(req: Request) {
  try {
    const { profile } = await requireAdmin();
    const rl = checkRateLimit(`generate-timetable:${profile.id}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({ error: "يرجى الانتظار قبل إعادة التوليد" }, { status: 429 });
    }

    const body = await req.json();
    const parsed = generateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "مدخلات غير صالحة" }, { status: 400 });
    }

    const opts = parsed.data;
    const service = createServiceRoleClient();

    const [
      { data: settings },
      { data: days },
      { data: periods },
      { data: classes },
      { data: subjects },
      { data: teachers },
      { data: teacherSubjects },
      { data: gradeSubjects },
      { data: classSubjectReqs },
      { data: assignments },
      { data: availability },
    ] = await Promise.all([
      service.from("school_settings").select("*").eq("id", 1).single(),
      service.from("school_days").select("*").eq("is_school_day", true).order("sort_order"),
      service.from("periods").select("*").eq("is_active", true).order("sort_order"),
      service.from("classes").select("*").eq("is_active", true).order("code"),
      service.from("subjects").select("*").eq("is_active", true),
      service.from("teachers").select("*").eq("is_active", true),
      service.from("teacher_subjects").select("teacher_id, subject_id"),
      service.from("grade_subjects").select("*"),
      service.from("class_subject_requirements").select("*"),
      service.from("teacher_class_assignments").select("*"),
      service.from("teacher_availability").select("*"),
    ]);

    let lockedEntries: {
      class_id: string;
      subject_id: string;
      teacher_id: string;
      school_day_id: string;
      period_id: string;
    }[] = [];

    if (opts.version_id && opts.preserve_locked_only) {
      const { data: lockedRows } = await service
        .from("timetable_entries")
        .select("class_id, subject_id, teacher_id, school_day_id, period_id")
        .eq("version_id", opts.version_id)
        .eq("is_locked", true);
      lockedEntries = lockedRows ?? [];
    }

    const classMap = new Map((classes ?? []).map((c) => [c.id, c]));
    const gradeSubMap = new Map(
      (gradeSubjects ?? []).map((gs) => [`${gs.grade_id}|${gs.subject_id}`, gs.weekly_periods])
    );
    const classSubMap = new Map(
      (classSubjectReqs ?? []).map((cs) => [`${cs.class_id}|${cs.subject_id}`, cs.weekly_periods])
    );

    const qualMap = new Map<string, string[]>();
    for (const ts of teacherSubjects ?? []) {
      const arr = qualMap.get(ts.teacher_id) ?? [];
      arr.push(ts.subject_id);
      qualMap.set(ts.teacher_id, arr);
    }

    const requirements = (assignments ?? []).map((a) => {
      const cls = classMap.get(a.class_id);
      const overridePeriods = classSubMap.get(`${a.class_id}|${a.subject_id}`);
      const gradePeriods = cls
        ? gradeSubMap.get(`${cls.grade_id}|${a.subject_id}`)
        : undefined;
      return {
        class_id: a.class_id,
        subject_id: a.subject_id,
        teacher_id: a.teacher_id,
        weekly_periods: a.weekly_periods ?? overridePeriods ?? gradePeriods ?? 2,
      };
    });

    if (requirements.length === 0) {
      return NextResponse.json(
        {
          error:
            "لا توجد إسنادات (ربط مدرس + مادة + فصل) لتوليد الجدول. يرجى إسناد المدرسين للفصول والمواد أولًا.",
        },
        { status: 400 }
      );
    }

    const solveRes = await solveTimetableWithFallback({
      days: (days ?? []).map((d) => ({
        id: d.id,
        name_ar: d.name_ar,
        sort_order: d.sort_order,
      })),
      periods: (periods ?? []).map((p) => ({
        id: p.id,
        period_number: p.period_number,
        name_ar: p.name_ar,
        is_break: p.is_break,
        sort_order: p.sort_order,
      })),
      classes: (classes ?? []).map((c) => ({
        id: c.id,
        code: c.code,
        full_name: c.full_name,
      })),
      subjects: (subjects ?? []).map((s) => ({
        id: s.id,
        name_ar: s.name_ar,
        is_core: s.is_core,
      })),
      teachers: (teachers ?? []).map((t) => ({
        id: t.id,
        full_name: t.full_name,
        weekly_quota: t.weekly_quota,
        max_daily_periods: t.max_daily_periods,
        qualified_subject_ids: qualMap.get(t.id) ?? [],
      })),
      requirements,
      locked_entries: lockedEntries,
      availability: (availability ?? []).map((av) => ({
        teacher_id: av.teacher_id,
        school_day_id: av.school_day_id,
        period_id: av.period_id,
        is_available: av.is_available,
      })),
      preferences: {
        prevent_same_subject_twice_daily:
          settings?.prevent_same_subject_twice_daily ?? true,
        balance_core_subjects: settings?.balance_core_subjects ?? true,
        minimize_teacher_gaps: settings?.minimize_teacher_gaps ?? true,
        avoid_first_and_last_overload: true,
        allow_partial_solution: opts.allow_partial_solution,
        candidates_count: opts.candidates_count,
      },
    });

    // Do NOT silently save invalid/infeasible timetables!
    if (solveRes.status === "infeasible" && !opts.allow_partial_solution) {
      return NextResponse.json({ saved: false, result: solveRes }, { status: 200 });
    }

    let savedVersionId: string | null = null;
    if (opts.save_draft && solveRes.entries.length > 0) {
      if (opts.version_id) {
        // Check if version is still draft/under_review before modifying
        const { data: ver } = await service
          .from("timetable_versions")
          .select("id, status")
          .eq("id", opts.version_id)
          .single();

        if (ver && ver.status !== "published") {
          await service
            .from("timetable_entries")
            .delete()
            .eq("version_id", opts.version_id)
            .eq("is_locked", false);

          const nonLocked = solveRes.entries.filter((e) => !e.is_locked);
          if (nonLocked.length > 0) {
            await service.from("timetable_entries").insert(
              nonLocked.map((e) => ({
                version_id: opts.version_id,
                ...e,
              }))
            );
          }
          await service
            .from("timetable_versions")
            .update({ generation_metrics: solveRes.metrics })
            .eq("id", opts.version_id);
          savedVersionId = opts.version_id;
        }
      }

      if (!savedVersionId) {
        const { data: newVer, error: verErr } = await service
          .from("timetable_versions")
          .insert({
            title: opts.title,
            status: "draft",
            created_by: profile.id,
            generation_metrics: solveRes.metrics,
          })
          .select("id")
          .single();

        if (verErr || !newVer) {
          return NextResponse.json(
            { error: verErr?.message ?? "فشل حفظ المسودة" },
            { status: 500 }
          );
        }

        const { error: insErr } = await service.from("timetable_entries").insert(
          solveRes.entries.map((e) => ({
            version_id: newVer.id,
            ...e,
          }))
        );
        if (insErr) {
          return NextResponse.json({ error: insErr.message }, { status: 500 });
        }
        savedVersionId = newVer.id;
      }

      await recordAuditLog(service, {
        actorProfileId: profile.id,
        action: "generate_timetable",
        entityType: "timetable_version",
        entityId: savedVersionId,
        summaryAr: `توليد جدول (${opts.title}): تم توزيع ${solveRes.total_placed_periods} من أصل ${solveRes.total_required_periods} حصة`,
        newData: {
          status: solveRes.status,
          placed: solveRes.total_placed_periods,
          unplaced: solveRes.unplaced_periods,
        },
      });
    }

    return NextResponse.json({
      saved: Boolean(savedVersionId),
      version_id: savedVersionId,
      result: solveRes,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "INTERNAL_ERROR";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "صلاحية المدير مطلوبة" }, { status: 403 });
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
