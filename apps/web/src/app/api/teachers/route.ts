import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, createServiceRoleClient } from "@/lib/supabase/server";
import { recordAuditLog } from "@/lib/audit";
import { checkRateLimit } from "@/lib/rate-limit";

const createTeacherSchema = z.object({
  full_name: z.string().min(2, "الاسم الكامل مطلوب"),
  email: z.string().email("بريد إلكتروني غير صالح"),
  username: z.string().min(2).optional().nullable(),
  phone: z.string().optional().nullable(),
  password: z.string().min(6, "كلمة المرور 6 أحرف على الأقل"),
  weekly_quota: z.number().int().min(0).max(48).default(18),
  max_daily_periods: z.number().int().min(1).max(12).default(6),
  subject_ids: z.array(z.string().uuid()).default([]),
});

const patchTeacherSchema = z.object({
  teacher_id: z.string().uuid(),
  full_name: z.string().min(2).optional(),
  phone: z.string().nullable().optional(),
  weekly_quota: z.number().int().min(0).max(48).optional(),
  max_daily_periods: z.number().int().min(1).max(12).optional(),
  is_active: z.boolean().optional(),
  email: z.string().email("بريد إلكتروني غير صالح").optional(),
  new_password: z.string().min(6).optional(),
  subject_ids: z.array(z.string().uuid()).optional(),
});

export async function POST(req: Request) {
  try {
    const { profile } = await requireAdmin();
    const rl = checkRateLimit(`create-teacher:${profile.id}`, 40, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "تم تجاوز الحد المسموح للطلبات، حاول بعد قليل" },
        { status: 429 }
      );
    }

    const body = await req.json();
    const parsed = createTeacherSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "بيانات غير صالحة" },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const email = data.email.trim().toLowerCase();
    const service = createServiceRoleClient();

    // 1. Create Supabase Auth User securely (password hashed by Supabase Auth)
    const { data: authData, error: authErr } = await service.auth.admin.createUser({
      email,
      password: data.password,
      email_confirm: true,
      user_metadata: { full_name: data.full_name, role: "teacher", must_change: true },
    });

    if (authErr || !authData.user) {
      return NextResponse.json(
        { error: authErr?.message ?? "تعذر إنشاء حساب المدرس" },
        { status: 400 }
      );
    }

    const userId = authData.user.id;

    // 2. Insert Profile
    const { error: profErr } = await service.from("profiles").insert({
      id: userId,
      full_name: data.full_name.trim(),
      email,
      username: data.username?.trim() || null,
      phone: data.phone?.trim() || null,
      role: "teacher",
      is_active: true,
    });

    if (profErr) {
      await service.auth.admin.deleteUser(userId);
      return NextResponse.json({ error: profErr.message }, { status: 400 });
    }

    // 3. Insert Teacher record
    const { data: teacher, error: teacherErr } = await service
      .from("teachers")
      .insert({
        profile_id: userId,
        full_name: data.full_name.trim(),
        email,
        phone: data.phone?.trim() || null,
        weekly_quota: data.weekly_quota,
        max_daily_periods: data.max_daily_periods,
        is_active: true,
      })
      .select("*")
      .single();

    if (teacherErr || !teacher) {
      await service.auth.admin.deleteUser(userId);
      return NextResponse.json(
        { error: teacherErr?.message ?? "فشل حفظ بيانات المدرس" },
        { status: 400 }
      );
    }

    if (data.subject_ids.length > 0) {
      await service.from("teacher_subjects").insert(
        data.subject_ids.map((sid) => ({
          teacher_id: teacher.id,
          subject_id: sid,
        }))
      );
    }

    await recordAuditLog(service, {
      actorProfileId: profile.id,
      action: "create_teacher",
      entityType: "teacher",
      entityId: teacher.id,
      affectedTeacherId: teacher.id,
      summaryAr: `إضافة المدرس ${teacher.full_name} (${email}) بعدد حصص أسبوعي ${teacher.weekly_quota} حصة`,
      newData: { email, weekly_quota: teacher.weekly_quota },
    });

    return NextResponse.json({ teacher }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "INTERNAL_ERROR";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "صلاحية المدير مطلوبة" }, { status: 403 });
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const { profile } = await requireAdmin();
    const body = await req.json();
    const parsed = patchTeacherSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "بيانات غير صالحة" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const service = createServiceRoleClient();

    const { data: existing, error: fetchErr } = await service
      .from("teachers")
      .select("*")
      .eq("id", d.teacher_id)
      .single();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: "المدرس غير موجود" }, { status: 404 });
    }

    const updates: Record<string, unknown> = {};
    if (d.full_name !== undefined) updates.full_name = d.full_name.trim();
    if (d.phone !== undefined) updates.phone = d.phone?.trim() || null;
    if (d.weekly_quota !== undefined) updates.weekly_quota = d.weekly_quota;
    if (d.max_daily_periods !== undefined) updates.max_daily_periods = d.max_daily_periods;
    if (d.is_active !== undefined) updates.is_active = d.is_active;

    if (d.email !== undefined) updates.email = d.email.trim().toLowerCase();

    if (Object.keys(updates).length > 0) {
      const { error: updErr } = await service
        .from("teachers")
        .update(updates)
        .eq("id", d.teacher_id);
      if (updErr) return NextResponse.json({ error: updErr.message }, { status: 400 });
    }

    if (existing.profile_id) {
      const profUpdates: Record<string, unknown> = {};
      if (d.full_name !== undefined) profUpdates.full_name = d.full_name.trim();
      if (d.phone !== undefined) profUpdates.phone = d.phone?.trim() || null;
      if (d.is_active !== undefined) profUpdates.is_active = d.is_active;

      if (Object.keys(profUpdates).length > 0) {
        await service.from("profiles").update(profUpdates).eq("id", existing.profile_id);
      }

      if (d.email !== undefined) {
        await service
          .from("profiles")
          .update({ email: d.email.trim().toLowerCase() })
          .eq("id", existing.profile_id);
        const { error: emErr } = await service.auth.admin.updateUserById(
          existing.profile_id,
          { email: d.email.trim().toLowerCase(), email_confirm: true }
        );
        if (emErr) {
          return NextResponse.json({ error: emErr.message }, { status: 400 });
        }
      }

      if (d.new_password) {
        const { data: authUser } = await service.auth.admin.getUserById(existing.profile_id);
        const meta = (authUser && authUser.user && authUser.user.user_metadata) || {};
        const { error: pwErr } = await service.auth.admin.updateUserById(
          existing.profile_id,
          { password: d.new_password, user_metadata: { ...meta, must_change: true } }
        );
        if (pwErr) {
          return NextResponse.json({ error: pwErr.message }, { status: 400 });
        }
      }
    }

    if (d.subject_ids !== undefined) {
      await service.from("teacher_subjects").delete().eq("teacher_id", d.teacher_id);
      if (d.subject_ids.length > 0) {
        await service.from("teacher_subjects").insert(
          d.subject_ids.map((sid) => ({ teacher_id: d.teacher_id, subject_id: sid }))
        );
      }
    }

    await recordAuditLog(service, {
      actorProfileId: profile.id,
      action: d.new_password ? "reset_teacher_password" : "update_teacher",
      entityType: "teacher",
      entityId: d.teacher_id,
      affectedTeacherId: d.teacher_id,
      summaryAr: `تحديث بيانات المدرس ${d.full_name ?? existing.full_name}`,
      oldData: { is_active: existing.is_active, weekly_quota: existing.weekly_quota },
      newData: updates,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "INTERNAL_ERROR";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "صلاحية المدير مطلوبة" }, { status: 403 });
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
