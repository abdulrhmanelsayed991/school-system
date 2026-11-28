"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BookPlus, Link2, Trash2 } from "lucide-react";
import { sortClasses } from "@/lib/school-utils";
import { createClient } from "@/lib/supabase/client";
import type { Grade, SchoolClass, Subject, Teacher } from "@/types/database";

export default function SubjectsPage() {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [gradeSubjects, setGradeSubjects] = useState<
    { id: string; grade_id: string; subject_id: string; weekly_periods: number }[]
  >([]);
  const [assignments, setAssignments] = useState<
    { id: string; teacher_id: string; class_id: string; subject_id: string; weekly_periods: number | null }[]
  >([]);

  const [nameAr, setNameAr] = useState("");
  const [code, setCode] = useState("");
  const [colorHex, setColorHex] = useState("#2563EB");
  const [isCore, setIsCore] = useState(true);

  const [gsGradeId, setGsGradeId] = useState("");
  const [gsSubjectId, setGsSubjectId] = useState("");
  const [gsPeriods, setGsPeriods] = useState(4);

  const [asgTeacherId, setAsgTeacherId] = useState("");
  const [asgClassId, setAsgClassId] = useState("");
  const [asgSubjectId, setAsgSubjectId] = useState("");
  const [asgPeriods, setAsgPeriods] = useState<number>(4);

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const supabase = createClient();
    const [
      { data: sub },
      { data: gr },
      { data: cl },
      { data: tc },
      { data: gs },
      { data: asg },
    ] = await Promise.all([
      supabase.from("subjects").select("*").order("name_ar"),
      supabase.from("grades").select("*").eq("is_active", true).order("sort_order"),
      supabase.from("classes").select("*").eq("is_active", true).order("code"),
      supabase.from("teachers").select("*").eq("is_active", true).order("full_name"),
      supabase.from("grade_subjects").select("*"),
      supabase.from("teacher_class_assignments").select("*"),
    ]);
    setSubjects(sub ?? []);
    setGrades(gr ?? []);
    setClasses(sortClasses(cl ?? []));
    setTeachers(tc ?? []);
    setGradeSubjects(gs ?? []);
    setAssignments(asg ?? []);
    if (!gsGradeId && gr?.[0]) setGsGradeId(gr[0].id);
    if (!gsSubjectId && sub?.[0]) setGsSubjectId(sub[0].id);
    if (!asgTeacherId && tc?.[0]) setAsgTeacherId(tc[0].id);
    if (!asgClassId && cl?.[0]) setAsgClassId(cl[0].id);
    if (!asgSubjectId && sub?.[0]) setAsgSubjectId(sub[0].id);
  }, [gsGradeId, gsSubjectId, asgTeacherId, asgClassId, asgSubjectId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    const supabase = createClient();
    const { error } = await supabase.from("subjects").insert({
      name_ar: nameAr.trim(),
      code: code.trim().toUpperCase() || null,
      color_hex: colorHex,
      is_core: isCore,
    });
    if (error) setErr(error.message);
    else {
      setNameAr("");
      setCode("");
      setMsg("تمت إضافة المادة بنجاح");
      loadAll();
    }
  };

  const handleBindGradeSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    const supabase = createClient();
    const { error } = await supabase.from("grade_subjects").upsert(
      {
        grade_id: gsGradeId,
        subject_id: gsSubjectId,
        weekly_periods: gsPeriods,
      },
      { onConflict: "grade_id,subject_id" }
    );
    if (error) setErr(error.message);
    else {
      setMsg("تم ربط المادة بالصف وتحديد عدد الحصص الأسبوعي");
      loadAll();
    }
  };

  const handleBindTeacherClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    const supabase = createClient();
    // Ensure teacher_subjects qualification exists
    await supabase
      .from("teacher_subjects")
      .upsert({ teacher_id: asgTeacherId, subject_id: asgSubjectId }, { onConflict: "teacher_id,subject_id" });

    const { error } = await supabase.from("teacher_class_assignments").upsert(
      {
        teacher_id: asgTeacherId,
        class_id: asgClassId,
        subject_id: asgSubjectId,
        weekly_periods: asgPeriods,
      },
      { onConflict: "class_id,subject_id" }
    );
    if (error) setErr(error.message);
    else {
      setMsg("تم إسناد المادة والفصل للمدرس بنجاح");
      loadAll();
    }
  };

  const removeAssignment = async (id: string) => {
    const supabase = createClient();
    await supabase.from("teacher_class_assignments").delete().eq("id", id);
    loadAll();
  };

  const gradeMap = new Map(grades.map((g) => [g.id, g.name_ar]));
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const teacherMap = new Map(teachers.map((t) => [t.id, t.full_name]));
  const classMap = new Map(classes.map((c) => [c.id, c.full_name]));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold">إدارة المواد الدراسية والإسنادات</h2>
        <p className="text-sm text-[var(--text-secondary)]">
          إضافة المواد، تحديد عدد حصصها لكل صف، وإسناد المدرسين للفصول والمواد.
        </p>
      </div>

      {msg && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{msg}</div>}
      {err && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{err}</div>}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Add Subject */}
        <form onSubmit={handleAddSubject} className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
          <h3 className="flex items-center gap-2 font-bold">
            <BookPlus className="h-4 w-4 text-blue-600" />
            إضافة مادة جديدة
          </h3>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">اسم المادة</label>
            <input
              required
              value={nameAr}
              onChange={(e) => setNameAr(e.target.value)}
              placeholder="اسم المادة (مثال: الفيزياء)"
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex gap-2">
            <div className="flex-1">
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">كود المادة</label>
              <input
                dir="ltr"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Code (PHY)"
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">اللون</label>
              <input
                type="color"
                value={colorHex}
                onChange={(e) => setColorHex(e.target.value)}
                className="h-10 w-14 rounded-xl border border-[var(--border-color)]"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={isCore} onChange={(e) => setIsCore(e.target.checked)} />
            مادة أساسية
          </label>
          <button className="w-full rounded-xl bg-blue-600 py-2 text-sm font-semibold text-white hover:bg-blue-700">
            حفظ المادة
          </button>
        </form>

        {/* Bind Subject to Grade */}
        <form onSubmit={handleBindGradeSubject} className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
          <h3 className="font-bold">تحديد حصص المادة للصف</h3>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">الصف الدراسي</label>
            <select
              value={gsGradeId}
              onChange={(e) => setGsGradeId(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            >
              {grades.map((g) => (
                <option key={g.id} value={g.id}>{g.name_ar}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">المادة</label>
            <select
              value={gsSubjectId}
              onChange={(e) => setGsSubjectId(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>{s.name_ar}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">عدد الحصص الأسبوعية</label>
            <input
              type="number"
              min={1}
              max={25}
              value={gsPeriods}
              onChange={(e) => setGsPeriods(Number(e.target.value))}
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
          <button className="w-full rounded-xl bg-slate-800 py-2 text-sm font-semibold text-white">
            حفظ عدد حصص الصف
          </button>
        </form>

        {/* Assign Teacher to Class + Subject */}
        <form onSubmit={handleBindTeacherClass} className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
          <h3 className="flex items-center gap-2 font-bold">
            <Link2 className="h-4 w-4 text-blue-600" />
            إسناد مدرس لفصل ومادة
          </h3>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">المدرس</label>
            <select
              value={asgTeacherId}
              onChange={(e) => setAsgTeacherId(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            >
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>{t.full_name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">الفصل</label>
            <select
              value={asgClassId}
              onChange={(e) => setAsgClassId(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.full_name}</option>
              ))}
            </select>
          </div>
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">المادة</label>
              <select
                value={asgSubjectId}
                onChange={(e) => setAsgSubjectId(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.name_ar}</option>
                ))}
              </select>
            </div>
            <div className="w-24">
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">حصص/أسبوع</label>
              <input
                type="number"
                min={1}
                max={20}
                value={asgPeriods}
                onChange={(e) => setAsgPeriods(Number(e.target.value))}
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <button className="w-full rounded-xl bg-blue-600 py-2 text-sm font-semibold text-white hover:bg-blue-700">
            اعتماد الإسناد
          </button>
        </form>
      </div>

      {/* Subjects & Assignments Tables */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
          <h3 className="mb-3 font-bold">المواد المسجلة ({subjects.length})</h3>
          <div className="flex flex-wrap gap-2">
            {subjects.map((s) => (
              <span
                key={s.id}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-color)] px-3 py-1.5 text-sm font-medium"
              >
                <span className="h-3 w-3 rounded-full" style={{ backgroundColor: s.color_hex }} />
                {s.name_ar}
                {s.is_core && <span className="text-xs text-blue-600">(أساسية)</span>}
              </span>
            ))}
          </div>
          <h4 className="mt-5 mb-2 text-sm font-bold">عدد حصص المواد حسب الصف ({gradeSubjects.length})</h4>
          <div className="max-h-60 overflow-y-auto space-y-1.5 text-sm">
            {gradeSubjects.map((gs) => (
              <div key={gs.id} className="flex justify-between rounded-lg bg-[var(--bg-page)] px-3 py-1.5">
                <span>{gradeMap.get(gs.grade_id) ?? "—"} — {subjectMap.get(gs.subject_id)?.name_ar ?? "—"}</span>
                <strong>{gs.weekly_periods} حصص</strong>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
          <h3 className="mb-3 font-bold">إسنادات المدرسين للفصول ({assignments.length})</h3>
          <div className="max-h-80 overflow-y-auto space-y-2 text-sm">
            {assignments.map((a) => (
              <div key={a.id} className="flex items-center justify-between rounded-xl border border-[var(--border-color)] px-3 py-2">
                <div>
                  <p className="font-semibold">{teacherMap.get(a.teacher_id) ?? "—"}</p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {subjectMap.get(a.subject_id)?.name_ar ?? "—"} • {classMap.get(a.class_id) ?? "—"} •{" "}
                    {a.weekly_periods ?? "حسب الصف"} حصص/أسبوع
                  </p>
                </div>
                <button
                  onClick={() => removeAssignment(a.id)}
                  className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                  title="حذف الإسناد"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
