import React from "react";
import { redirect } from "next/navigation";
import AdminShell from "@/components/AdminShell";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0F172A] p-6 text-white">
        <div className="max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-8 text-center">
          <h1 className="text-xl font-bold">إعداد متغيرات البيئة مطلوب</h1>
          <p className="mt-3 text-sm text-slate-300">
            يرجى إضافة <code className="text-blue-300">NEXT_PUBLIC_SUPABASE_URL</code> و{" "}
            <code className="text-blue-300">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> و{" "}
            <code className="text-blue-300">SUPABASE_SERVICE_ROLE_KEY</code> في إعدادات{" "}
            <code className="text-blue-300">Environment Variables</code> على Vercel (أو ملف{" "}
            <code className="text-blue-300">apps/web/.env.local</code> محليًا) ثم إعادة النشر.
          </p>
        </div>
      </div>
    );
  }

  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const [{ data: profile }, { data: settings }] = await Promise.all([
    supabase.from("profiles").select("full_name, role, is_active").eq("id", user.id).single(),
    supabase.from("school_settings").select("school_name").eq("id", 1).maybeSingle(),
  ]);

  if (!profile || profile.role !== "admin" || !profile.is_active) {
    redirect("/unauthorized");
  }

  return (
    <AdminShell
      schoolName={settings?.school_name ?? "المدرسة الذكية النموذجية"}
      adminName={profile.full_name}
    >
      {children}
    </AdminShell>
  );
}
