import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, createServiceRoleClient } from "@/lib/supabase/server";
import { recordAuditLog } from "@/lib/audit";

const sendNotifSchema = z.object({
  title: z.string().min(2),
  body: z.string().min(2),
  target_teacher_ids: z.array(z.string().uuid()).optional(), // empty/omitted => all active teachers
});

export async function POST(req: Request) {
  try {
    const { profile } = await requireAdmin();
    const body = await req.json();
    const parsed = sendNotifSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "عنوان ومحتوى الإشعار مطلوبان" }, { status: 400 });
    }

    const service = createServiceRoleClient();
    let query = service
      .from("teachers")
      .select("id, profile_id, full_name")
      .eq("is_active", true)
      .not("profile_id", "is", null);

    if (parsed.data.target_teacher_ids && parsed.data.target_teacher_ids.length > 0) {
      query = query.in("id", parsed.data.target_teacher_ids);
    }

    const { data: recipients, error: recErr } = await query;
    if (recErr) return NextResponse.json({ error: recErr.message }, { status: 400 });

    const rows = (recipients ?? [])
      .filter((t) => Boolean(t.profile_id))
      .map((t) => ({
        recipient_profile_id: t.profile_id!,
        type: "admin_broadcast",
        title: parsed.data.title.trim(),
        body: parsed.data.body.trim(),
        data: { from_admin: profile.full_name },
        idempotency_key: `broadcast:${Date.now()}:${t.profile_id}`,
        scheduled_for: new Date().toISOString(),
        status: "pending",
      }));

    if (rows.length > 0) {
      const { error: insErr } = await service.from("notifications").insert(rows);
      if (insErr) return NextResponse.json({ error: insErr.message }, { status: 400 });
    }

    // Trigger Edge Function dispatch-notifications if deployed
    const fnUrl = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/dispatch-notifications`;
    try {
      await fetch(fnUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
        },
      });
    } catch {
      // Edge function may not be deployed yet in local dev; notifications stay queued cleanly in DB
    }

    await recordAuditLog(service, {
      actorProfileId: profile.id,
      action: "send_notification",
      entityType: "notification",
      summaryAr: `إرسال إشعار إداري (${parsed.data.title}) إلى ${rows.length} مدرس`,
      newData: { recipients_count: rows.length },
    });

    return NextResponse.json({ queued: rows.length });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "INTERNAL_ERROR";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "صلاحية المدير مطلوبة" }, { status: 403 });
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
