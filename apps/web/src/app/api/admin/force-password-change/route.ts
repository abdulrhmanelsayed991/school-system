import { NextResponse } from "next/server";
import { requireAdmin, createServiceRoleClient } from "@/lib/supabase/server";
import { recordAuditLog } from "@/lib/audit";

/**
 * Marks every active teacher as "must change password on next sign-in".
 * Teachers keep their current password until they sign in, so nobody is locked out.
 */
export async function POST() {
  try {
    const { profile } = await requireAdmin();
    const service = createServiceRoleClient();

    const { data: teachers, error } = await service
      .from("teachers")
      .select("id, profile_id, full_name")
      .eq("is_active", true)
      .not("profile_id", "is", null);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    let updated = 0;
    for (const t of teachers ?? []) {
      if (!t.profile_id) continue;
      const { data: authUser } = await service.auth.admin.getUserById(t.profile_id);
      const meta = (authUser && authUser.user && authUser.user.user_metadata) || {};
      const { error: upErr } = await service.auth.admin.updateUserById(t.profile_id, {
        user_metadata: { ...meta, must_change: true },
      });
      if (!upErr) updated += 1;
    }

    await recordAuditLog(service, {
      actorProfileId: profile.id,
      action: "force_password_change",
      entityType: "teacher",
      summaryAr: "إلزام كل المدرسين بتغيير كلمة المرور عند أول دخول",
      newData: { updated },
    });

    return NextResponse.json({ ok: true, updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "INTERNAL_ERROR";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "صلاحية المدير مطلوبة" }, { status: 403 });
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
