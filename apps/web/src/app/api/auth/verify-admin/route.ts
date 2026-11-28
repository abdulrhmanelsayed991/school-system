import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createServerSupabase, createServiceRoleClient } from "@/lib/supabase/server";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const accessToken =
      typeof body?.access_token === "string" ? body.access_token : null;

    let userId: string | null = null;
    if (accessToken) {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
      const temp = createClient(url, anonKey);
      const { data, error } = await temp.auth.getUser(accessToken);
      if (!error && data.user) userId = data.user.id;
    }

    if (!userId) {
      const supabase = await createServerSupabase();
      const { data } = await supabase.auth.getUser();
      userId = data.user?.id ?? null;
    }

    if (!userId) {
      return NextResponse.json(
        { ok: false, error: "تعذر التحقق من جلسة المستخدم." },
        { status: 401 }
      );
    }

    const service = createServiceRoleClient();
    const { data: profile, error: profErr } = await service
      .from("profiles")
      .select("role, is_active, full_name")
      .eq("id", userId)
      .maybeSingle();

    if (profErr) {
      return NextResponse.json(
        {
          ok: false,
          error: `خطأ في قاعدة البيانات (${profErr.message}). تأكد من تشغيل ملفات SQL Migrations.`,
        },
        { status: 500 }
      );
    }

    if (!profile) {
      return NextResponse.json(
        {
          ok: false,
          error: "الحساب مسجل في Authentication لكن غير موجود في جدول public.profiles.",
        },
        { status: 403 }
      );
    }

    if (profile.role !== "admin" || !profile.is_active) {
      return NextResponse.json(
        {
          ok: false,
          error: "هذا الحساب مخصص للمدرسين أو غير مفعل. لوحة الويب مخصصة لإدارة المدرسة فقط.",
        },
        { status: 403 }
      );
    }

    return NextResponse.json({ ok: true, role: profile.role, full_name: profile.full_name });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "خطأ غير متوقع" },
      { status: 500 }
    );
  }
}
