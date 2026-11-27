"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  BookOpen,
  Building2,
  CalendarClock,
  Clock,
  FileWarning,
  Layers,
  Radio,
  UserCheck,
  UserMinus,
  Users,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  formatRemainingArabic,
  formatTime12Ar,
  getSchoolLocalNow,
  timeToSeconds,
} from "@/lib/school-utils";

interface LiveClassRow {
  entry_id: string;
  subject_name: string;
  teacher_name: string;
  is_substitute: boolean;
  stage_name: string;
  grade_name: string;
  class_code: string;
  period_number: number;
  period_name: string;
  start_time: string;
  end_time: string;
}

export default function AdminDashboardPage() {
  const [loading, setLoading] = useState(true);
  const [tickNow, setTickNow] = useState(() => new Date());
  const [timezone, setTimezone] = useState("Africa/Cairo");
  const [stats, setStats] = useState({
    teachers: 0,
    stages: 0,
    grades: 0,
    classes: 0,
    subjects: 0,
    requiredPeriods: 0,
    placedPeriods: 0,
    absentToday: 0,
    pendingLeaves: 0,
  });
  const [todayEntries, setTodayEntries] = useState<LiveClassRow[]>([]);
  const [recentLogs, setRecentLogs] = useState<
    { id: string; summary_ar: string; created_at: string }[]
  >([]);
  const [isHolidayBlocked, setIsHolidayBlocked] = useState(false);

  const loadDashboard = useCallback(async () => {
    try {
      const supabase = createClient();
      const { data: settings } = await supabase
        .from("school_settings")
        .select("timezone")
        .eq("id", 1)
        .maybeSingle();

      const tz = settings?.timezone ?? "Africa/Cairo";
      setTimezone(tz);
      const localNow = getSchoolLocalNow(new Date(), tz);

      const [
        teachersRes,
        stagesRes,
        gradesRes,
        classesRes,
        subjectsRes,
        assignmentsRes,
        gradeSubjectsRes,
        pubVersionRes,
        absencesRes,
        leavesRes,
        holidaysRes,
        logsRes,
      ] = await Promise.all([
        supabase.from("teachers").select("id", { count: "exact", head: true }).eq("is_active", true),
        supabase.from("educational_stages").select("id", { count: "exact", head: true }).eq("is_active", true),
        supabase.from("grades").select("id", { count: "exact", head: true }).eq("is_active", true),
        supabase.from("classes").select("id, grade_id", { count: "exact" }).eq("is_active", true),
        supabase.from("subjects").select("id", { count: "exact", head: true }).eq("is_active", true),
        supabase.from("teacher_class_assignments").select("weekly_periods, class_id, subject_id"),
        supabase.from("grade_subjects").select("grade_id, subject_id, weekly_periods"),
        supabase.from("timetable_versions").select("id").eq("status", "published").maybeSingle(),
        supabase
          .from("teacher_absences")
          .select("id", { count: "exact", head: true })
          .eq("status", "active")
          .lte("absence_date", localNow.dateStr)
          .gte("end_date", localNow.dateStr),
        supabase
          .from("leave_requests")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending"),
        supabase
          .from("holidays")
          .select("id")
          .eq("blocks_classes", true)
          .lte("event_date", localNow.dateStr)
          .or(`end_date.is.null,end_date.gte.${localNow.dateStr}`),
        supabase
          .from("audit_logs")
          .select("id, summary_ar, created_at")
          .order("created_at", { ascending: false })
          .limit(6),
      ]);

      setIsHolidayBlocked((holidaysRes.data?.length ?? 0) > 0);
      setRecentLogs(logsRes.data ?? []);

      // Calculate total required weekly periods
      const classGradeMap = new Map(
        (classesRes.data ?? []).map((c: { id: string; grade_id: string }) => [c.id, c.grade_id])
      );
      const gsMap = new Map(
        (gradeSubjectsRes.data ?? []).map(
          (g: { grade_id: string; subject_id: string; weekly_periods: number }) => [
            `${g.grade_id}|${g.subject_id}`,
            g.weekly_periods,
          ]
        )
      );
      const totalRequired = (assignmentsRes.data ?? []).reduce(
        (sum: number, a: { weekly_periods: number | null; class_id: string; subject_id: string }) => {
          const gId = classGradeMap.get(a.class_id);
          const p = a.weekly_periods ?? (gId ? gsMap.get(`${gId}|${a.subject_id}`) : 0) ?? 0;
          return sum + p;
        },
        0
      );

      let placedCount = 0;
      const pubId = pubVersionRes.data?.id;
      if (pubId) {
        const { count } = await supabase
          .from("timetable_entries")
          .select("id", { count: "exact", head: true })
          .eq("version_id", pubId)
          .eq("is_cancelled", false);
        placedCount = count ?? 0;

        // Fetch today's full schedule for live + upcoming real-time transitions
        const { data: todayDay } = await supabase
          .from("school_days")
          .select("id, is_school_day")
          .eq("day_of_week", localNow.dayOfWeek)
          .maybeSingle();

        if (todayDay?.is_school_day) {
          const [{ data: entries }, { data: subs }] = await Promise.all([
            supabase
              .from("timetable_entries")
              .select(`
                id, is_cancelled,
                subject:subjects(name_ar),
                teacher:teachers(id, full_name),
                period:periods(period_number, name_ar, start_time, end_time, is_break, is_active),
                class:classes(code, grade:grades(name_ar, stage:educational_stages(name_ar)))
              `)
              .eq("version_id", pubId)
              .eq("school_day_id", todayDay.id)
              .eq("is_cancelled", false),
            supabase
              .from("substitute_assignments")
              .select("timetable_entry_id, substitute:teachers!substitute_assignments_substitute_teacher_id_fkey(full_name)")
              .eq("assignment_date", localNow.dateStr)
              .eq("status", "assigned"),
          ]);

          const subMap = new Map(
            (subs ?? []).map((s: Record<string, unknown>) => {
              const subTeacher = Array.isArray(s.substitute) ? s.substitute[0] : s.substitute;
              return [
                s.timetable_entry_id as string,
                (subTeacher as { full_name?: string } | null)?.full_name ?? null,
              ];
            })
          );

          const mapped: LiveClassRow[] = [];
          for (const e of entries ?? []) {
            const p = Array.isArray(e.period) ? e.period[0] : e.period;
            if (!p || p.is_break || !p.is_active) continue;
            const subj = Array.isArray(e.subject) ? e.subject[0] : e.subject;
            const teach = Array.isArray(e.teacher) ? e.teacher[0] : e.teacher;
            const cls = Array.isArray(e.class) ? e.class[0] : e.class;
            const grade = cls && (Array.isArray(cls.grade) ? cls.grade[0] : cls.grade);
            const stage = grade && (Array.isArray(grade.stage) ? grade.stage[0] : grade.stage);
            const subName = subMap.get(e.id);

            mapped.push({
              entry_id: e.id,
              subject_name: subj?.name_ar ?? "",
              teacher_name: subName ?? teach?.full_name ?? "",
              is_substitute: Boolean(subName),
              stage_name: stage?.name_ar ?? "",
              grade_name: grade?.name_ar ?? "",
              class_code: cls?.code ?? "",
              period_number: p.period_number,
              period_name: p.name_ar,
              start_time: p.start_time,
              end_time: p.end_time,
            });
          }
          setTodayEntries(mapped);
        } else {
          setTodayEntries([]);
        }
      }

      setStats({
        teachers: teachersRes.count ?? 0,
        stages: stagesRes.count ?? 0,
        grades: gradesRes.count ?? 0,
        classes: classesRes.count ?? 0,
        subjects: subjectsRes.count ?? 0,
        requiredPeriods: totalRequired,
        placedPeriods: placedCount,
        absentToday: absencesRes.count ?? 0,
        pendingLeaves: leavesRes.count ?? 0,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
    const supabase = createClient();
    const channel = supabase
      .channel("admin-live-dashboard")
      .on("postgres_changes", { event: "*", schema: "public", table: "timetable_entries" }, loadDashboard)
      .on("postgres_changes", { event: "*", schema: "public", table: "timetable_versions" }, loadDashboard)
      .on("postgres_changes", { event: "*", schema: "public", table: "substitute_assignments" }, loadDashboard)
      .on("postgres_changes", { event: "*", schema: "public", table: "teacher_absences" }, loadDashboard)
      .on("postgres_changes", { event: "*", schema: "public", table: "leave_requests" }, loadDashboard)
      .subscribe();

    const timer = setInterval(() => setTickNow(new Date()), 1000);
    return () => {
      clearInterval(timer);
      supabase.removeChannel(channel);
    };
  }, [loadDashboard]);

  const { liveClasses, upcomingClasses, localTimeDisplay } = useMemo(() => {
    const local = getSchoolLocalNow(tickNow, timezone);
    if (isHolidayBlocked) {
      return { liveClasses: [], upcomingClasses: [], localTimeDisplay: local.hhmm };
    }
    const nowSec = local.secondsSinceMidnight;
    const live: (LiveClassRow & { remainingSeconds: number })[] = [];
    const upcoming: (LiveClassRow & { startsInSeconds: number })[] = [];

    for (const row of todayEntries) {
      const startSec = timeToSeconds(row.start_time);
      const endSec = timeToSeconds(row.end_time);
      if (nowSec >= startSec && nowSec < endSec) {
        live.push({ ...row, remainingSeconds: endSec - nowSec });
      } else if (startSec > nowSec) {
        upcoming.push({ ...row, startsInSeconds: startSec - nowSec });
      }
    }
    upcoming.sort((a, b) => a.startsInSeconds - b.startsInSeconds);
    return { liveClasses: live, upcomingClasses: upcoming.slice(0, 6), localTimeDisplay: local.hhmm };
  }, [todayEntries, tickNow, timezone, isHolidayBlocked]);

  const unplacedPeriods = Math.max(0, stats.requiredPeriods - stats.placedPeriods);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold">لوحة التحكم والمتابعة المباشرة</h2>
          <p className="text-sm text-[var(--text-secondary)]">
            التوقيت المحلي للمدرسة ({timezone}): <strong dir="ltr">{localTimeDisplay}</strong>
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/timetable"
            className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            إدارة الجداول
          </Link>
          <Link
            href="/absences"
            className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] px-4 py-2 text-sm font-semibold hover:bg-[var(--primary-soft)]"
          >
            تسجيل غياب / بديل
          </Link>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <KpiCard icon={Users} label="المدرسون" value={stats.teachers} tone="blue" />
        <KpiCard icon={Layers} label="المراحل" value={stats.stages} tone="slate" />
        <KpiCard icon={Building2} label="الصفوف / الفصول" value={`${stats.grades} / ${stats.classes}`} tone="slate" />
        <KpiCard icon={BookOpen} label="المواد الدراسية" value={stats.subjects} tone="blue" />
        <KpiCard icon={Activity} label="الحصص الجارية الآن" value={liveClasses.length} tone="green" />
        <KpiCard icon={CalendarClock} label="الحصص الموزعة" value={stats.placedPeriods} tone="green" />
        <KpiCard icon={FileWarning} label="حصص غير موزعة" value={unplacedPeriods} tone={unplacedPeriods > 0 ? "orange" : "green"} />
        <KpiCard icon={Clock} label="حصص قادمة اليوم" value={upcomingClasses.length} tone="orange" />
        <KpiCard icon={UserMinus} label="المدرسون الغائبون اليوم" value={stats.absentToday} tone={stats.absentToday > 0 ? "red" : "slate"} />
        <KpiCard icon={UserCheck} label="طلبات إجازة معلقة" value={stats.pendingLeaves} tone={stats.pendingLeaves > 0 ? "orange" : "slate"} />
      </div>

      {/* Live Classes Now */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 shadow-xs">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-3 w-3 rounded-full bg-blue-600 animate-pulse" />
            <h3 className="text-lg font-bold">الحصص الجارية الآن</h3>
          </div>
          <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-700">
            تحديث تلقائي مباشر ({liveClasses.length})
          </span>
        </div>

        {loading ? (
          <div className="py-8 text-center text-sm text-[var(--text-secondary)]">
            جاري تحميل الحصص المباشرة...
          </div>
        ) : liveClasses.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-color)] py-10 text-center text-sm text-[var(--text-secondary)]">
            {isHolidayBlocked
              ? "اليوم عطلة مدرسية مسجلة في التقويم — لا توجد حصص جارية حاليًا."
              : "لا توجد حصص جارية حاليًا."}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {liveClasses.map((item, index) => (
              <div
                key={item.entry_id}
                className="rounded-xl border-2 border-blue-500/40 bg-blue-50/60 p-4 dark:bg-blue-950/30"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2.5 py-0.5 text-xs font-bold text-white">
                    <Radio className="h-3 w-3" />
                    شغالة الآن #{index + 1}
                  </span>
                  {item.is_substitute && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                      بديل
                    </span>
                  )}
                </div>
                <p className="text-base font-bold">
                  حصة {item.subject_name} – الأستاذ {item.teacher_name}
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {item.stage_name} | {item.grade_name} | فصل{" "}
                  <strong className="text-[var(--text-primary)]">{item.class_code}</strong>
                </p>
                <div className="mt-3 flex items-center justify-between border-t border-blue-200/70 pt-2 text-xs dark:border-blue-900">
                  <span>
                    {formatTime12Ar(item.start_time)} – {formatTime12Ar(item.end_time)}
                  </span>
                  <span className="font-semibold text-blue-700 dark:text-blue-300">
                    المتبقي: {formatRemainingArabic(item.remainingSeconds)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Upcoming & Recent Audit Logs */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 shadow-xs">
          <h3 className="mb-3 text-base font-bold">الحصص القادمة اليوم</h3>
          {upcomingClasses.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--text-secondary)]">
              لا توجد حصص قادمة متبقية اليوم.
            </p>
          ) : (
            <div className="space-y-2.5">
              {upcomingClasses.map((u) => (
                <div
                  key={u.entry_id}
                  className="flex items-center justify-between rounded-xl border border-[var(--border-color)] p-3 text-sm"
                >
                  <div>
                    <p className="font-semibold">
                      {u.subject_name} — {u.teacher_name}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {u.period_name} | فصل {u.class_code}
                    </p>
                  </div>
                  <span className="rounded-lg bg-orange-100 px-2.5 py-1 text-xs font-semibold text-orange-700">
                    يبدأ {formatTime12Ar(u.start_time)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-base font-bold">آخر التعديلات</h3>
            <Link href="/audit" className="text-xs font-medium text-blue-600 hover:underline">
              عرض السجل الكامل
            </Link>
          </div>
          {recentLogs.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--text-secondary)]">
              لا توجد تعديلات مسجلة بعد.
            </p>
          ) : (
            <div className="space-y-2.5">
              {recentLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border-color)] p-3 text-sm"
                >
                  <span>{log.summary_ar}</span>
                  <span className="shrink-0 text-xs text-[var(--text-secondary)]">
                    {new Date(log.created_at).toLocaleString("ar-EG")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function KpiCard({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string | number;
  tone: "blue" | "green" | "orange" | "red" | "slate";
}) {
  const colors = {
    blue: "bg-blue-100 text-blue-700",
    green: "bg-emerald-100 text-emerald-700",
    orange: "bg-orange-100 text-orange-700",
    red: "bg-red-100 text-red-700",
    slate: "bg-slate-100 text-slate-700",
  }[tone];

  return (
    <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 shadow-xs">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-[var(--text-secondary)]">{label}</span>
        <span className={`rounded-xl p-2 ${colors}`}>
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <p className="mt-2 text-2xl font-bold">{value}</p>
    </div>
  );
}
