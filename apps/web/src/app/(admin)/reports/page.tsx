"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { FileDown, FileSpreadsheet, Printer } from "lucide-react";
import { sortClasses } from "@/lib/school-utils";
import { createClient } from "@/lib/supabase/client";
import { exportRowsToExcel } from "@/lib/excel-helpers";
import { exportElementToA4Pdf } from "@/lib/pdf-export";
import type {
  Period,
  SchoolClass,
  SchoolDay,
  Subject,
  Teacher,
  TimetableEntry,
} from "@/types/database";

export default function ReportsPage() {
  const printRef = useRef<HTMLDivElement>(null);
  const [schoolName, setSchoolName] = useState("المدرسة الذكية النموذجية");
  const [targetType, setTargetType] = useState<"class" | "teacher">("class");
  const [targetId, setTargetId] = useState("");
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [days, setDays] = useState<SchoolDay[]>([]);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [entries, setEntries] = useState<TimetableEntry[]>([]);
  const [versionTitle, setVersionTitle] = useState("الجدول المعتمد");

  const loadAll = useCallback(async () => {
    const supabase = createClient();
    const [
      { data: st },
      { data: cl },
      { data: tc },
      { data: sub },
      { data: d },
      { data: p },
      { data: ver },
    ] = await Promise.all([
      supabase.from("school_settings").select("school_name").eq("id", 1).maybeSingle(),
      supabase.from("classes").select("*").eq("is_active", true).order("code"),
      supabase.from("teachers").select("*").eq("is_active", true).order("full_name"),
      supabase.from("subjects").select("*").eq("is_active", true),
      supabase.from("school_days").select("*").eq("is_school_day", true).order("sort_order"),
      supabase.from("periods").select("*").eq("is_active", true).order("sort_order"),
      supabase.from("timetable_versions").select("*").eq("status", "published").maybeSingle(),
    ]);

    if (st?.school_name) setSchoolName(st.school_name);
    setClasses(sortClasses(cl ?? []));
    setTeachers(tc ?? []);
    setSubjects(sub ?? []);
    setDays(d ?? []);
    setPeriods(p ?? []);
    if (!targetId && cl?.[0]) setTargetId(cl[0].id);

    if (ver) {
      setVersionTitle(ver.title);
      const { data: ent } = await supabase
        .from("timetable_entries")
        .select("*")
        .eq("version_id", ver.id)
        .eq("is_cancelled", false);
      setEntries(ent ?? []);
    }
  }, [targetId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const subjectMap = new Map(subjects.map((s) => [s.id, s.name_ar]));
  const teacherMap = new Map(teachers.map((t) => [t.id, t.full_name]));
  const classMap = new Map(classes.map((c) => [c.id, c]));
  const dayMap = new Map(days.map((d) => [d.id, d.name_ar]));
  const periodMap = new Map(periods.map((p) => [p.id, p]));

  const filtered = entries.filter((e) =>
    targetType === "class" ? e.class_id === targetId : e.teacher_id === targetId
  );

  const reportHeading =
    targetType === "class"
      ? `جدول ${classMap.get(targetId)?.full_name ?? "الفصل"}`
      : `جدول الأستاذ ${teacherMap.get(targetId) ?? "المدرس"}`;

  const exportTimetableExcel = () => {
    exportRowsToExcel(
      `timetable-${targetType}`,
      "الجدول",
      filtered.map((e) => ({
        اليوم: dayMap.get(e.school_day_id) ?? "",
        الحصة: periodMap.get(e.period_id)?.name_ar ?? "",
        المادة: subjectMap.get(e.subject_id) ?? "",
        المدرس: teacherMap.get(e.teacher_id) ?? "",
        الفصل: classMap.get(e.class_id)?.code ?? "",
      }))
    );
  };

  const exportAllTeachersExcel = () => {
    exportRowsToExcel(
      "teachers-report",
      "المدرسون",
      teachers.map((t) => ({
        الاسم: t.full_name,
        البريد: t.email,
        الهاتف: t.phone ?? "",
        النصاب_الأسبوعي: t.weekly_quota,
        الحصص_الموزعة: entries.filter((e) => e.teacher_id === t.id).length,
      }))
    );
  };

  const exportFullSchoolExcel = () => {
    exportRowsToExcel(
      "full-school-timetable",
      "جدول_المدرسة",
      entries.map((e) => ({
        الفصل: classMap.get(e.class_id)?.full_name ?? "",
        اليوم: dayMap.get(e.school_day_id) ?? "",
        الحصة: periodMap.get(e.period_id)?.name_ar ?? "",
        التوقيت: `${periodMap.get(e.period_id)?.start_time?.slice(0, 5) ?? ""} - ${periodMap.get(e.period_id)?.end_time?.slice(0, 5) ?? ""}`,
        المادة: subjectMap.get(e.subject_id) ?? "",
        المدرس: teacherMap.get(e.teacher_id) ?? "",
      }))
    );
  };

  const handleExportPdf = async () => {
    if (!printRef.current) return;
    await exportElementToA4Pdf(printRef.current, `timetable-${Date.now()}.pdf`, "landscape");
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold">التقارير والتصدير (PDF / Excel / طباعة)</h2>
          <p className="text-sm text-[var(--text-secondary)]">
            ملفات PDF عربية RTL بتنسيق A4 جاهزة للطباعة الفورية، وتصدير Excel شامل.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={exportAllTeachersExcel}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] px-3 py-2 text-xs font-semibold"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            تصدير المدرسين Excel
          </button>
          <button
            onClick={exportFullSchoolExcel}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] px-3 py-2 text-xs font-semibold"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            جدول المدرسة كامل Excel
          </button>
          <button
            onClick={exportTimetableExcel}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white"
          >
            <FileSpreadsheet className="h-4 w-4" />
            تصدير الجدول المعروض Excel
          </button>
          <button
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white"
          >
            <FileDown className="h-4 w-4" />
            تصدير PDF (A4)
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white"
          >
            <Printer className="h-4 w-4" />
            طباعة
          </button>
        </div>
      </div>

      {/* Selector */}
      <div className="no-print flex flex-wrap gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4">
        <select
          value={targetType}
          onChange={(e) => {
            const mode = e.target.value as "class" | "teacher";
            setTargetType(mode);
            if (mode === "class" && classes[0]) setTargetId(classes[0].id);
            if (mode === "teacher" && teachers[0]) setTargetId(teachers[0].id);
          }}
          className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
        >
          <option value="class">جدول فصل</option>
          <option value="teacher">جدول مدرس</option>
        </select>

        <select
          value={targetId}
          onChange={(e) => setTargetId(e.target.value)}
          className="min-w-60 rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
        >
          {targetType === "class"
            ? classes.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)
            : teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
        </select>
      </div>

      {/* Printable A4 RTL Sheet */}
      <div
        ref={printRef}
        className="print-container rounded-2xl border border-[var(--border-color)] bg-white p-6 text-slate-900 shadow-xs"
      >
        <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
          <div>
            <h3 className="text-xl font-bold">{schoolName}</h3>
            <p className="text-sm font-semibold text-blue-700">{reportHeading}</p>
          </div>
          <div className="text-left text-xs text-slate-600">
            <div>النسخة: {versionTitle}</div>
            <div>التاريخ: {new Date().toLocaleDateString("ar-EG")}</div>
          </div>
        </div>

        <table className="w-full border-collapse text-center text-xs">
          <thead>
            <tr className="bg-slate-900 text-white">
              <th className="border border-slate-700 p-2">الحصة / التوقيت</th>
              {days.map((d) => (
                <th key={d.id} className="border border-slate-700 p-2">{d.name_ar}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {periods.map((p) => (
              <tr key={p.id} className={p.is_break ? "bg-amber-50 font-semibold" : ""}>
                <td className="border border-slate-300 p-2 font-bold">
                  <div>{p.name_ar}</div>
                  <div className="text-[10px] text-slate-500">
                    {p.start_time.slice(0, 5)} – {p.end_time.slice(0, 5)}
                  </div>
                </td>
                {p.is_break ? (
                  <td colSpan={days.length} className="border border-slate-300 p-2">
                    استراحة
                  </td>
                ) : (
                  days.map((d) => {
                    const cell = filtered.find(
                      (e) => e.school_day_id === d.id && e.period_id === p.id
                    );
                    return (
                      <td key={d.id} className="border border-slate-300 p-2">
                        {cell ? (
                          <div>
                            <div className="font-bold">{subjectMap.get(cell.subject_id)}</div>
                            <div className="text-[11px] text-slate-600">
                              {targetType === "class"
                                ? teacherMap.get(cell.teacher_id)
                                : `فصل ${classMap.get(cell.class_id)?.code ?? ""}`}
                            </div>
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                    );
                  })
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
