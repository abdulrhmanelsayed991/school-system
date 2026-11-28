import { NextResponse } from "next/server";
import { createServerSupabase, createServiceRoleClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Teacher-app: returns only the signed-in teacher's own schedule. */
export async function GET() {
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const svc = createServiceRoleClient();
  const { data: profile } = await svc
    .from("profiles")
    .select("role, is_active, full_name")
    .eq("id", user.id)
    .maybeSingle();
  if (!profile || !profile.is_active || (profile.role !== "teacher" && profile.role !== "admin")) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const { data: teacher } = await svc
    .from("teachers")
    .select("id, full_name")
    .eq("profile_id", user.id)
    .maybeSingle();
  if (!teacher) {
    return NextResponse.json({ error: "no_teacher_record" }, { status: 404 });
  }

  const { data: versions } = await svc
    .from("timetable_versions")
    .select("id, title, status, created_at")
    .order("created_at", { ascending: false });
  const chosen =
    (versions ?? []).find((v) => v.status === "published") ?? (versions ?? [])[0] ?? null;

  const [days, periods, classes, subjects, entries] = await Promise.all([
    svc.from("school_days").select("id, name_ar, day_of_week, sort_order").eq("is_school_day", true).order("sort_order"),
    svc.from("periods").select("id, name_ar, start_time, end_time, is_break, sort_order").eq("is_active", true).order("sort_order"),
    svc.from("classes").select("id, code, full_name"),
    svc.from("subjects").select("id, name_ar"),
    chosen
      ? svc
          .from("timetable_entries")
          .select("id, class_id, subject_id, school_day_id, period_id, half")
          .eq("version_id", chosen.id)
          .eq("teacher_id", teacher.id)
          .eq("is_cancelled", false)
      : Promise.resolve({ data: [] as never[] }),
  ]);

  return NextResponse.json({
    teacher: { name: teacher.full_name },
    version: chosen ? { title: chosen.title, status: chosen.status } : null,
    days: days.data ?? [],
    periods: periods.data ?? [],
    classes: classes.data ?? [],
    subjects: subjects.data ?? [],
    entries: entries.data ?? [],
  });
}
