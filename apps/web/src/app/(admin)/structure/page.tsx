"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Copy, Plus, Power, School } from "lucide-react";
import { sortClasses } from "@/lib/school-utils";
import { createClient } from "@/lib/supabase/client";
import type { EducationalStage, Grade, SchoolClass } from "@/types/database";

export default function StructurePage() {
  const [stages, setStages] = useState<EducationalStage[]>([]);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // New Stage form
  const [newStageName, setNewStageName] = useState("");
  const [newStageCode, setNewStageCode] = useState("");
  const [newStagePrep, setNewStagePrep] = useState(false);

  // New Grade form
  const [gradeStageId, setGradeStageId] = useState("");
  const [newGradeName, setNewGradeName] = useState("");
  const [newGradeNum, setNewGradeNum] = useState(1);

  // Bulk Class creation form
  const [bulkGradeId, setBulkGradeId] = useState("");
  const [bulkCount, setBulkCount] = useState(3);
  const [bulkCapacity, setBulkCapacity] = useState(35);

  // Copy class setup
  const [copySourceId, setCopySourceId] = useState("");
  const [copyTargetId, setCopyTargetId] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    const supabase = createClient();
    const [{ data: st }, { data: gr }, { data: cl }] = await Promise.all([
      supabase.from("educational_stages").select("*").order("sort_order"),
      supabase.from("grades").select("*").order("sort_order"),
      supabase
        .from("classes")
        .select("*, grade:grades(*, stage:educational_stages(*))")
        .order("code"),
    ]);
    setStages(st ?? []);
    setGrades(gr ?? []);
    setClasses(sortClasses((cl as SchoolClass[]) ?? []));
    if (!gradeStageId && st?.[0]) setGradeStageId(st[0].id);
    if (!bulkGradeId && gr?.[0]) setBulkGradeId(gr[0].id);
    setLoading(false);
  }, [gradeStageId, bulkGradeId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateStage = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    const supabase = createClient();
    const { error: err } = await supabase.from("educational_stages").insert({
      name_ar: newStageName.trim(),
      code: newStageCode.trim().toUpperCase(),
      is_prep_suffix: newStagePrep,
      sort_order: stages.length + 1,
    });
    if (err) setError(err.message);
    else {
      setNewStageName("");
      setNewStageCode("");
      setNewStagePrep(false);
      setMessage("تمت إضافة المرحلة بنجاح");
      loadAll();
    }
  };

  const toggleStageActive = async (st: EducationalStage) => {
    const supabase = createClient();
    await supabase
      .from("educational_stages")
      .update({ is_active: !st.is_active })
      .eq("id", st.id);
    loadAll();
  };

  const handleCreateGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    const supabase = createClient();
    const { error: err } = await supabase.from("grades").insert({
      stage_id: gradeStageId,
      name_ar: newGradeName.trim(),
      grade_number: newGradeNum,
      sort_order: newGradeNum,
    });
    if (err) setError(err.message);
    else {
      setNewGradeName("");
      setMessage("تمت إضافة الصف الدراسي");
      loadAll();
    }
  };

  const handleBulkCreateClasses = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    const supabase = createClient();
    const { data, error: err } = await supabase.rpc("create_classes_bulk", {
      p_grade_id: bulkGradeId,
      p_count: bulkCount,
      p_default_capacity: bulkCapacity,
    });
    if (err) setError(err.message);
    else {
      setMessage(`تم إنشاء ${(data as unknown[])?.length ?? bulkCount} فصل تلقائيًا بنجاح`);
      loadAll();
    }
  };

  const toggleClassActive = async (c: SchoolClass) => {
    const supabase = createClient();
    await supabase.from("classes").update({ is_active: !c.is_active }).eq("id", c.id);
    loadAll();
  };

  const handleCopySetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!copySourceId || !copyTargetId || copySourceId === copyTargetId) {
      setError("اختر فصلًا مصدرًا وفصلًا هدفًا مختلفين");
      return;
    }
    const supabase = createClient();
    const { error: err } = await supabase.rpc("copy_class_setup", {
      p_source_class_id: copySourceId,
      p_target_class_id: copyTargetId,
      p_copy_teachers: true,
    });
    if (err) setError(err.message);
    else setMessage("تم نسخ مواد ومدرسي الفصل بنجاح");
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold">الهيكل التعليمي: المراحل والصفوف والفصول</h2>
        <p className="text-sm text-[var(--text-secondary)]">
          يتم ترقيم الفصول تلقائيًا (1/1، 1/2...) مع إضافة حرف (ع) لفصول المرحلة الإعدادية فقط (1/1 ع).
        </p>
      </div>

      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Stages */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
        <h3 className="mb-4 text-lg font-bold">1. المراحل التعليمية</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {stages.map((st) => (
            <div
              key={st.id}
              className="flex items-center justify-between rounded-xl border border-[var(--border-color)] p-3"
            >
              <div>
                <p className="font-semibold">{st.name_ar}</p>
                <p className="text-xs text-[var(--text-secondary)]">
                  {st.is_prep_suffix ? "تمييز الفصول بحرف (ع)" : "ترقيم قياسي"} •{" "}
                  {st.is_active ? "مفعلة" : "معطلة"}
                </p>
              </div>
              <button
                onClick={() => toggleStageActive(st)}
                className={`rounded-lg p-2 text-xs font-semibold ${
                  st.is_active
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-slate-200 text-slate-600"
                }`}
                title="تفعيل/تعطيل المرحلة"
              >
                <Power className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>

        <form onSubmit={handleCreateStage} className="mt-4 flex flex-wrap items-end gap-3 border-t border-[var(--border-color)] pt-4">
          <div>
            <label className="mb-1 block text-xs font-medium">اسم المرحلة الجديدة</label>
            <input
              required
              value={newStageName}
              onChange={(e) => setNewStageName(e.target.value)}
              placeholder="مثال: القسم الدولي"
              className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">الكود</label>
            <input
              required
              dir="ltr"
              value={newStageCode}
              onChange={(e) => setNewStageCode(e.target.value)}
              placeholder="INTL"
              className="w-32 rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={newStagePrep}
              onChange={(e) => setNewStagePrep(e.target.checked)}
            />
            إضافة حرف (ع) للفصول
          </label>
          <button className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
            <Plus className="h-4 w-4" />
            إضافة مرحلة
          </button>
        </form>
      </section>

      {/* Bulk Create Classes & New Grade */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
          <h3 className="mb-3 text-lg font-bold">2. إنشاء فصول تلقائيًا حسب الصف</h3>
          <form onSubmit={handleBulkCreateClasses} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium">الصف الدراسي</label>
              <select
                value={bulkGradeId}
                onChange={(e) => setBulkGradeId(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
              >
                {grades.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name_ar}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium">عدد الفصول المراد إنشاؤها</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={bulkCount}
                  onChange={(e) => setBulkCount(Number(e.target.value))}
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">سعة الفصل (اختياري)</label>
                <input
                  type="number"
                  min={1}
                  value={bulkCapacity}
                  onChange={(e) => setBulkCapacity(Number(e.target.value))}
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
                />
              </div>
            </div>
            <button className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
              <School className="h-4 w-4" />
              إنشاء الفصول تلقائيًا
            </button>
          </form>
        </section>

        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
          <h3 className="mb-3 text-lg font-bold">إضافة صف جديد / نسخ إعدادات فصل</h3>
          <form onSubmit={handleCreateGrade} className="mb-4 flex flex-wrap items-end gap-2 border-b border-[var(--border-color)] pb-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">المرحلة</label>
              <select
                value={gradeStageId}
                onChange={(e) => setGradeStageId(e.target.value)}
                className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
              >
                {stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name_ar}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex-1">
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">اسم الصف الجديد</label>
              <input
                required
                value={newGradeName}
                onChange={(e) => setNewGradeName(e.target.value)}
                placeholder="اسم الصف الجديد"
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">ترتيب الصف</label>
              <input
                type="number"
                min={1}
                max={12}
                value={newGradeNum}
                onChange={(e) => setNewGradeNum(Number(e.target.value))}
                className="w-20 rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
              />
            </div>
            <button className="rounded-xl bg-slate-800 px-4 py-2 text-sm font-semibold text-white">
              إضافة صف
            </button>
          </form>

          <form onSubmit={handleCopySetup} className="flex flex-wrap items-center gap-2">
            <select
              value={copySourceId}
              onChange={(e) => setCopySourceId(e.target.value)}
              className="flex-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            >
              <option value="">من فصل...</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_name}
                </option>
              ))}
            </select>
            <select
              value={copyTargetId}
              onChange={(e) => setCopyTargetId(e.target.value)}
              className="flex-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            >
              <option value="">إلى فصل...</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_name}
                </option>
              ))}
            </select>
            <button className="inline-flex items-center gap-1 rounded-xl border border-blue-600 px-3 py-2 text-sm font-semibold text-blue-600 hover:bg-blue-50">
              <Copy className="h-4 w-4" />
              نسخ الإعدادات
            </button>
          </form>
        </section>
      </div>

      {/* Classes Table */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
        <h3 className="mb-4 text-lg font-bold">قائمة الفصول الدراسية ({classes.length})</h3>
        {loading ? (
          <p className="py-6 text-center text-sm text-[var(--text-secondary)]">جاري التحميل...</p>
        ) : classes.length === 0 ? (
          <p className="py-6 text-center text-sm text-[var(--text-secondary)]">
            لا توجد فصول مضافة بعد. استخدم أداة الإنشاء التلقائي أعلاه.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)]">
                  <th className="py-2 px-3">الكود</th>
                  <th className="py-2 px-3">الاسم الكامل</th>
                  <th className="py-2 px-3">المرحلة</th>
                  <th className="py-2 px-3">السعة</th>
                  <th className="py-2 px-3">الحالة</th>
                  <th className="py-2 px-3">إجراء</th>
                </tr>
              </thead>
              <tbody>
                {classes.map((c) => (
                  <tr key={c.id} className="border-b border-[var(--border-color)]">
                    <td className="py-2.5 px-3 font-bold text-blue-600">{c.code}</td>
                    <td className="py-2.5 px-3 font-medium">{c.full_name}</td>
                    <td className="py-2.5 px-3 text-[var(--text-secondary)]">
                      {c.grade?.stage?.name_ar ?? "—"}
                    </td>
                    <td className="py-2.5 px-3">{c.capacity ?? "—"}</td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          c.is_active
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {c.is_active ? "نشط" : "مؤرشف"}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <button
                        onClick={() => toggleClassActive(c)}
                        className="text-xs font-semibold text-blue-600 hover:underline"
                      >
                        {c.is_active ? "أرشفة" : "تفعيل"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
