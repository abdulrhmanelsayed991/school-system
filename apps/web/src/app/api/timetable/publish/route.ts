import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, createServiceRoleClient } from "@/lib/supabase/server";
import { recordAuditLog } from "@/lib/audit";

const publishSchema = z.object({
  version_id: z.string().uuid(),
  notes: z.string().optional(),
});

type Entry = {
  id: string;
  class_id: string;
  teacher_id: string;
  school_day_id: string;
  period_id: string;
  half: number | null;
  is_cancelled: boolean;
};

type Slot = { full: number; halves: Set<number> };

/**
 * Conflict detection that understands split periods.
 * A slot is (day, period, class) or (day, period, teacher). A slot may hold:
 *  - one full-period entry, or
 *  - up to two half entries (half = 1 and half = 2).
 * A full entry together with any half entry overlaps and is a conflict.
 */
function findConflicts(entries: Entry[]): string[] {
  const slots = new Map<string, Slot>();
  for (const e of entries) {
    if (e.is_cancelled) continue;
    for (const prefix of ["class", "teacher"] as const) {
      const owner = prefix === "class" ? e.class_id : e.teacher_id;
      const key = `${prefix}|${owner}|${e.school_day_id}|${e.period_id}`;
      const slot = slots.get(key) ?? { full: 0, halves: new Set<number>() };
      if (e.half === null || e.half === undefined) slot.full += 1;
      else slot.halves.add(e.half);
      slots.set(key, slot);
    }
  }
  const conflicts: string[] = [];
  for (const [key, slot] of slots) {
    const overlaps = slot.full > 0 && slot.halves.size > 0;
    const duplicated = slot.full > 1 || slot.halves.size > 2;
    if (overlaps || duplicated) conflicts.push(key);
  }
  return conflicts;
}

export async function POST(req: Request) {
  try {
    const { profile } = await requireAdmin();
    const body = await req.json();
    const parsed = publishSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "معرف النسخة غير صالح" }, { status: 400 });
    }

    const versionId = parsed.data.version_id;
    const service = createServiceRoleClient();

    const { data: version, error: versionError } = await service
      .from("timetable_versions")
      .select("id, title, status")
      .eq("id", versionId)
      .maybeSingle();

    if (versionError) {
      return NextResponse.json({ error: versionError.message }, { status: 400 });
    }
    if (!version) {
      return NextResponse.json({ error: "نسخة الجدول غير موجودة" }, { status: 404 });
    }
    if (version.status === "archived") {
      return NextResponse.json({ error: "لا يمكن نشر نسخة مؤرشفة" }, { status: 400 });
    }

    const { data: entries, error: entriesError } = await service
      .from("timetable_entries")
      .select("id, class_id, teacher_id, school_day_id, period_id, half, is_cancelled")
      .eq("version_id", versionId);

    if (entriesError) {
      return NextResponse.json({ error: entriesError.message }, { status: 400 });
    }

    const list = (entries ?? []) as Entry[];
    const active = list.filter((e) => !e.is_cancelled);

    if (active.length === 0) {
      return NextResponse.json({ error: "لا يمكن نشر جدول فارغ بدون حصص" }, { status: 400 });
    }

    const conflicts = findConflicts(list);
    if (conflicts.length > 0) {
      return NextResponse.json(
        {
          error: "الجدول يحتوي على تعارضات ولا يمكن نشره",
          conflicts_count: conflicts.length,
        },
        { status: 400 }
      );
    }

    // Archive the currently published version, then publish this one.
    const { error: archiveError } = await service
      .from("timetable_versions")
      .update({ status: "archived" })
      .eq("status", "published")
      .neq("id", versionId);

    if (archiveError) {
      return NextResponse.json({ error: archiveError.message }, { status: 500 });
    }

    const { error: publishError } = await service
      .from("timetable_versions")
      .update({
        status: "published",
        published_by: profile.id,
        published_at: new Date().toISOString(),
      })
      .eq("id", versionId);

    if (publishError) {
      return NextResponse.json({ error: publishError.message }, { status: 500 });
    }

    const teacherIds = Array.from(new Set(active.map((e) => e.teacher_id)));

    const { error: publicationError } = await service.from("timetable_publications").insert({
      version_id: versionId,
      published_by: profile.id,
      notes: parsed.data.notes ?? null,
      affected_teachers_count: teacherIds.length,
    });

    if (publicationError) {
      console.error("publication record failed:", publicationError.message);
    }

    // Queue a notification for every affected active teacher.
    const { data: teachers } = await service
      .from("teachers")
      .select("id, profile_id")
      .in("id", teacherIds.length > 0 ? teacherIds : ["00000000-0000-0000-0000-000000000000"])
      .eq("is_active", true);

    const notificationRows = (teachers ?? [])
      .filter((t) => t.profile_id)
      .map((t) => ({
        recipient_profile_id: t.profile_id,
        type: "schedule_published",
        title: "تم نشر جدول مدرسي محدث",
        body: `تم اعتماد ونشر نسخة الجدول: ${version.title}. يمكنك مراجعة حصصك الآن.`,
        data: { version_id: versionId, version_title: version.title },
        idempotency_key: `publish:${versionId}:${t.profile_id}`,
        scheduled_for: new Date().toISOString(),
        status: "pending",
      }));

    if (notificationRows.length > 0) {
      const { error: notifyError } = await service
        .from("notifications")
        .upsert(notificationRows, { onConflict: "idempotency_key", ignoreDuplicates: true });
      if (notifyError) {
        console.error("publish notifications failed:", notifyError.message);
      }
    }

    await recordAuditLog(service, {
      actorProfileId: profile.id,
      action: "publish_timetable",
      entityType: "timetable_version",
      entityId: versionId,
      summaryAr: `قام المدير بنشر نسخة الجدول: ${version.title}`,
      newData: {
        version_id: versionId,
        entries_count: active.length,
        notes: parsed.data.notes ?? null,
      },
    });

    return NextResponse.json({
      published: true,
      version_id: versionId,
      entries_count: active.length,
      affected_teachers: teacherIds.length,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "INTERNAL_ERROR";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "صلاحية المدير مطلوبة" }, { status: 403 });
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
