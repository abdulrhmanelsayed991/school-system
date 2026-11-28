import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, createServiceRoleClient } from "@/lib/supabase/server";
import { validateManualTimetableChange } from "@/lib/timetable-validator";
import { recordAuditLog } from "@/lib/audit";

const upsertSchema = z.object({
  id: z.string().uuid().optional(),
  version_id: z.string().uuid(),
  class_id: z.string().uuid(),
  subject_id: z.string().uuid(),
  teacher_id: z.string().uuid(),
  school_day_id: z.string().uuid(),
  period_id: z.string().uuid(),
  is_locked: z.boolean().optional(),
  is_cancelled: z.boolean().optional(),
  cancellation_reason: z.string().nullable().optional(),
  half: z.union([z.literal(1), z.literal(2)]).nullable().optional(),
});

export async function POST(req: Request) {
  try {
    const { profile } = await requireAdmin();
    const body = await req.json();
    const parsed = upsertSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "بيانات الحصة غير صالحة" }, { status: 400 });
    }

    const cand = parsed.data;
    const service = createServiceRoleClient();

    const [
      { data: version },
      { data: existingEntries },
      { data: teachers },
      { data: teacherSubjects },
      { data: availability },
      { data: periods },
      { data: days },
    ] = await Promise.all([
      service.from("timetable_versions").select("*").eq("id", cand.version_id).single(),
      service.from("timetable_entries").select("*").eq("version_id", cand.version_id),
      service.from("teachers").select("*"),
      service.from("teacher_subjects").select("teacher_id, subject_id"),
      service.from("teacher_availability").select("*"),
      service.from("periods").select("*"),
      service.from("school_days").select("*"),
    ]);

    if (!version) {
      return NextResponse.json({ error: "نسخة الجدول غير موجودة" }, { status: 404 });
    }

    if (!cand.is_cancelled) {
      const check = validateManualTimetableChange({
        candidate: cand,
        existingEntries: existingEntries ?? [],
        teachers: teachers ?? [],
        teacherSubjects: teacherSubjects ?? [],
        availability: availability ?? [],
        periods: periods ?? [],
        days: days ?? [],
      });
      if (!check.valid) {
        return NextResponse.json(
          { error: check.reasons.join(" | "), reasons: check.reasons },
          { status: 409 }
        );
      }
    }

    let savedEntry;
    const oldEntry = cand.id
      ? (existingEntries ?? []).find((e) => e.id === cand.id)
      : null;

    if (cand.id) {
      const { data, error } = await service
        .from("timetable_entries")
        .update({
          class_id: cand.class_id,
          subject_id: cand.subject_id,
          teacher_id: cand.teacher_id,
          school_day_id: cand.school_day_id,
          period_id: cand.period_id,
          half: cand.half ?? oldEntry?.half ?? null,
          is_locked: cand.is_locked ?? oldEntry?.is_locked ?? false,
          is_cancelled: cand.is_cancelled ?? false,
          cancellation_reason: cand.cancellation_reason ?? null,
        })
        .eq("id", cand.id)
        .select("*")
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      savedEntry = data;
    } else {
      const { data, error } = await service
        .from("timetable_entries")
        .insert({
          version_id: cand.version_id,
          class_id: cand.class_id,
          subject_id: cand.subject_id,
          teacher_id: cand.teacher_id,
          school_day_id: cand.school_day_id,
          period_id: cand.period_id,
          half: cand.half ?? null,
          is_locked: cand.is_locked ?? false,
          is_cancelled: cand.is_cancelled ?? false,
          cancellation_reason: cand.cancellation_reason ?? null,
        })
        .select("*")
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      savedEntry = data;
    }

    // Notify ONLY affected teacher if version is already published
    if (version.status === "published") {
      const [{ data: subj }, { data: cls }, { data: day }, { data: period }, { data: teacher }] =
        await Promise.all([
          service.from("subjects").select("name_ar").eq("id", cand.subject_id).single(),
          service.from("classes").select("code").eq("id", cand.class_id).single(),
          service.from("school_days").select("name_ar").eq("id", cand.school_day_id).single(),
          service.from("periods").select("name_ar").eq("id", cand.period_id).single(),
          service.from("teachers").select("profile_id, full_name").eq("id", cand.teacher_id).single(),
        ]);

      if (teacher?.profile_id) {
        const isCancelledNow = Boolean(cand.is_cancelled && !oldEntry?.is_cancelled);
        await service.from("notifications").insert({
          recipient_profile_id: teacher.profile_id,
          type: isCancelledNow ? "class_cancelled" : "schedule_updated",
          title: isCancelledNow ? "تم إلغاء حصة في جدولك" : "تم تعديل موعد حصتك",
          body: isCancelledNow
            ? `تم إلغاء حصة ${subj?.name_ar ?? ""} – فصل ${cls?.code ?? ""} (${day?.name_ar ?? ""}، ${period?.name_ar ?? ""}).`
            : `المادة: ${subj?.name_ar ?? ""} | الفصل: ${cls?.code ?? ""} | الموعد الجديد: ${day?.name_ar ?? ""}، ${period?.name_ar ?? ""}.`,
          data: { entry_id: savedEntry.id, version_id: version.id },
          idempotency_key: `manual:${savedEntry.id}:${Date.now()}`,
          scheduled_for: new Date().toISOString(),
          status: "pending",
          related_entry_id: savedEntry.id,
        });
      }
    }

    await recordAuditLog(service, {
      actorProfileId: profile.id,
      action: cand.id ? "update_timetable_entry" : "create_timetable_entry",
      entityType: "timetable_entry",
      entityId: savedEntry.id,
      affectedTeacherId: cand.teacher_id,
      summaryAr: cand.id
        ? "قام المدير بتعديل حصة في الجدول الأسبوعي"
        : "قام المدير بإضافة حصة جديدة في الجدول الأسبوعي",
      oldData: oldEntry ?? null,
      newData: savedEntry,
    });

    return NextResponse.json({ entry: savedEntry });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "INTERNAL_ERROR";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "صلاحية المدير مطلوبة" }, { status: 403 });
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const { profile } = await requireAdmin();
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) return NextResponse.json({ error: "معرف الحصة مطلوب" }, { status: 400 });

    const service = createServiceRoleClient();
    const { data: old } = await service
      .from("timetable_entries")
      .select("*")
      .eq("id", id)
      .single();

    if (!old) return NextResponse.json({ error: "الحصة غير موجودة" }, { status: 404 });

    const { error } = await service.from("timetable_entries").delete().eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await recordAuditLog(service, {
      actorProfileId: profile.id,
      action: "delete_timetable_entry",
      entityType: "timetable_entry",
      entityId: id,
      affectedTeacherId: old.teacher_id,
      summaryAr: "قام المدير بحذف حصة من الجدول",
      oldData: old,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "INTERNAL_ERROR";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "صلاحية المدير مطلوبة" }, { status: 403 });
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
