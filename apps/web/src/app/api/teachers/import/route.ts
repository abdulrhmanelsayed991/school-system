import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, createServiceRoleClient } from "@/lib/supabase/server";
import { recordAuditLog } from "@/lib/audit";
import { checkRateLimit } from "@/lib/rate-limit";

const importRowSchema = z.object({
  full_name: z.string().min(2),
  email: z.string().email(),
  phone: z.string().optional().default(""),
  weekly_quota: z.number().int().min(0).max(48).default(18),
  max_daily_periods: z.number().int().min(1).max(12).default(6),
  subjects_raw: z.string().optional().default(""),
});

const bulkImportSchema = z.object({
  rows: z.array(importRowSchema).min(1).max(200),
  default_password: z.string().min(6).default("Teacher@2026"),
});

export async function POST(req: Request) {
  try {
    const { profile } = await requireAdmin();
    const rl = checkRateLimit(`import-teachers:${profile.id}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({ error: "حاول مجددًا بعد دقيقة" }, { status: 429 });
    }

    const body = await req.json();
    const parsed = bulkImportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "بيانات استيراد غير صالحة" },
        { status: 400 }
      );
    }

    const service = createServiceRoleClient();
    const { data: subjects } = await service.from("subjects").select("id, name_ar");
    const subjectByName = new Map(
      (subjects ?? []).map((s) => [s.name_ar.trim(), s.id])
    );

    const created: string[] = [];
    const failed: { email: string; reason: string }[] = [];

    for (const row of parsed.data.rows) {
      const email = row.email.trim().toLowerCase();
      const { data: authData, error: authErr } = await service.auth.admin.createUser({
        email,
        password: parsed.data.default_password,
        email_confirm: true,
        user_metadata: { full_name: row.full_name, role: "teacher" },
      });
      if (authErr || !authData.user) {
        failed.push({ email, reason: authErr?.message ?? "فشل إنشاء الحساب" });
        continue;
      }
      const userId = authData.user.id;
      const { error: pErr } = await service.from("profiles").insert({
        id: userId,
        full_name: row.full_name.trim(),
        email,
        phone: row.phone.trim() || null,
        role: "teacher",
        is_active: true,
      });
      if (pErr) {
        await service.auth.admin.deleteUser(userId);
        failed.push({ email, reason: pErr.message });
        continue;
      }

      const { data: teacher, error: tErr } = await service
        .from("teachers")
        .insert({
          profile_id: userId,
          full_name: row.full_name.trim(),
          email,
          phone: row.phone.trim() || null,
          weekly_quota: row.weekly_quota,
          max_daily_periods: row.max_daily_periods,
          is_active: true,
        })
        .select("id")
        .single();

      if (tErr || !teacher) {
        await service.auth.admin.deleteUser(userId);
        failed.push({ email, reason: tErr?.message ?? "فشل حفظ المدرس" });
        continue;
      }

      if (row.subjects_raw) {
        const names = row.subjects_raw
          .split(/[,،|/]/)
          .map((x) => x.trim())
          .filter(Boolean);
        const ids = names.map((n) => subjectByName.get(n)).filter(Boolean) as string[];
        if (ids.length > 0) {
          await service
            .from("teacher_subjects")
            .insert(ids.map((sid) => ({ teacher_id: teacher.id, subject_id: sid })));
        }
      }

      created.push(email);
    }

    await recordAuditLog(service, {
      actorProfileId: profile.id,
      action: "import_teachers_excel",
      entityType: "teacher",
      summaryAr: `استيراد مدرسين من Excel: نجح ${created.length} وفشل ${failed.length}`,
      newData: { created_count: created.length, failed_count: failed.length },
    });

    return NextResponse.json({ created_count: created.length, failed });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "INTERNAL_ERROR";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "صلاحية المدير مطلوبة" }, { status: 403 });
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
