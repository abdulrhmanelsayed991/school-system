"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  GitCompare,
  Lock,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Unlock,
} from "lucide-react";
import { sortClasses } from "@/lib/school-utils";
import { createClient } from "@/lib/supabase/client";
import type { DiagnosticIssue } from "@/lib/timetable-solver";
import type {
  Period,
  SchoolClass,
  SchoolDay,
  Subject,
  Teacher,
  TimetableEntry,
  TimetableVersion,
} from "@/types/database";

export default function TimetablePage() {
  const [versions, setVersions] = useState<TimetableVersion[]>([]);
  const [selectedVersionId, setSelectedVersionId] = useState<string>("");
  const [entries, setEntries] = useState<TimetableEntry[]>([]);
  const [days, setDays] = useState<SchoolDay[]>([]);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);

  const [viewMode, setViewMode] = useState<"class" | "teacher">("class");
  const [filterId, setFilterId] = useState<string>("");
  const [draftTitle, setDraftTitle] = useState("مسودة جدول المدرسة");
  const [allowPartial, setAllowPartial] = useState(true);
  const [preserveLocked, setPreserveLocked] = useState(true);

  const [diagnostics, setDiagnostics] = useState<DiagnosticIssue[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Drag & Drop state
  const [dragEntry, setDragEntry] = useState<TimetableEntry | null>(null);

  // Add/Edit slot modal
  const [editingSlot, setEditingSlot] = useState<{
    dayId: string;
    periodId: string;
    existing?: TimetableEntry;
  } | null>(null);
  const [formClassId, setFormClassId] = useState("");
  const [formSubjectId, setFormSubjectId] = useState("");
  const [formTeacherId, setFormTeacherId] = useState("");
  const [formLocked, setFormLocked] = useState(false);
  const [formHalf, setFormHalf] = useState<"" | "1" | "2">("");

  // Version diff state
  const [compareTargetId, setCompareTargetId] = useState("");
  const [diffRows, setDiffRows] = useState<
    {
      change_type: string;
      class_code: string;
      day_name: string;
      period_name: string;
      subject_a: string | null;
      teacher_a: string | null;
      subject_b: string | null;
      teacher_b: string | null;
    }[]
  >([]);

  const loadBase = useCallback(async () => {
    const supabase = createClient();
    const [{ data: ver }, { data: d }, { data: p }, { data: cl }, { data: tc }, { data: sub }] =
      await Promise.all([
        supabase.from("timetable_versions").select("*").order("version_number", { ascending: false }),
        supabase.from("school_days").select("*").eq("is_school_day", true).order("sort_order"),
        supabase.from("periods").select("*").eq("is_active", true).order("sort_order"),
        supabase.from("classes").select("*").eq("is_active", true).order("code"),
        supabase.from("teachers").select("*").eq("is_active", true).order("full_name"),
        supabase.from("subjects").select("*").eq("is_active", true).order("name_ar"),
      ]);

    setVersions(ver ?? []);
    setDays(d ?? []);
    setPeriods(p ?? []);
    setClasses(sortClasses(cl ?? []));
    setTeachers(tc ?? []);
    setSubjects(sub ?? []);

    if (!selectedVersionId && ver?.[0]) {
      const pub = ver.find((v) => v.status === "published") ?? ver[0];
      setSelectedVersionId(pub.id);
    }
    if (!filterId && cl?.[0]) setFilterId(cl[0].id);
  }, [selectedVersionId, filterId]);

  const loadEntries = useCallback(async () => {
    if (!selectedVersionId) {
      setEntries([]);
      return;
    }
    const supabase = createClient();
    const { data } = await supabase
      .from("timetable_entries")
      .select("*")
      .eq("version_id", selectedVersionId);
    setEntries(data ?? []);
  }, [selectedVersionId]);

  useEffect(() => {
    loadBase();
  }, [loadBase]);

  useEffect(() => {
    loadEntries();
  }, [loadEntries]);

  const handleGenerate = async (regenerateExisting: boolean) => {
    setBusy(true);
    setMsg(null);
    setErr(null);
    setDiagnostics([]);
    try {
      const res = await fetch("/api/timetable/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          version_id: regenerateExisting ? selectedVersionId : undefined,
          title: draftTitle,
          preserve_locked_only: preserveLocked,
          allow_partial_solution: allowPartial,
          candidates_count: 3,
          save_draft: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error ?? "فشل تشغيل محرك الجدول");
        return;
      }
      setDiagnostics(data.result?.diagnostics ?? []);
      if (data.version_id) {
        setSelectedVersionId(data.version_id);
        await loadBase();
        await loadEntries();
      }
      const r = data.result;
      setMsg(
        `النتيجة (${r.status}): تم توزيع ${r.total_placed_periods} من أصل ${r.total_required_periods} حصة.`
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePublish = async () => {
    if (!selectedVersionId) return;
    if (!confirm("هل أنت متأكد من اعتماد ونشر هذه النسخة للمدرسين؟")) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/timetable/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version_id: selectedVersionId }),
      });
      const data = await res.json();
      if (!res.ok) setErr(data.error);
      else {
        setMsg(`تم نشر الجدول بنجاح وتحديث حسابات ${data.affected_teachers} مدرسًا.`);
        loadBase();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleClone = async () => {
    if (!selectedVersionId) return;
    const supabase = createClient();
    const { data: newId, error } = await supabase.rpc("clone_timetable_version", {
      p_source_version_id: selectedVersionId,
      p_new_title: `نسخة منسوخة (${new Date().toLocaleDateString("ar-EG")})`,
    });
    if (error) setErr(error.message);
    else {
      setSelectedVersionId(newId);
      setMsg("تم إنشاء نسخة مسودة جديدة بنجاح");
      loadBase();
    }
  };

  const handleCompare = async () => {
    if (!selectedVersionId || !compareTargetId) return;
    const supabase = createClient();
    const { data, error } = await supabase.rpc("compare_timetable_versions", {
      p_version_a: compareTargetId,
      p_version_b: selectedVersionId,
    });
    if (error) setErr(error.message);
    else setDiffRows(data ?? []);
  };

  const handleDropToCell = async (targetDayId: string, targetPeriodId: string) => {
    if (!dragEntry || !selectedVersionId) return;
    if (dragEntry.school_day_id === targetDayId && dragEntry.period_id === targetPeriodId) {
      setDragEntry(null);
      return;
    }
    setErr(null);
    setMsg(null);
    const res = await fetch("/api/timetable/entry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: dragEntry.id,
        version_id: selectedVersionId,
        class_id: dragEntry.class_id,
        subject_id: dragEntry.subject_id,
        teacher_id: dragEntry.teacher_id,
        school_day_id: targetDayId,
        period_id: targetPeriodId,
        is_locked: dragEntry.is_locked,
        half: dragEntry.half ?? null,
      }),
    });
    const data = await res.json();
    setDragEntry(null);
    if (!res.ok) setErr(data.error);
    else {
      setMsg("تم نقل الحصة بنجاح بدون تعارضات");
      loadEntries();
    }
  };

  const openSlotEditor = (dayId: string, periodId: string, existing?: TimetableEntry) => {
    setEditingSlot({ dayId, periodId, existing });
    setFormClassId(
      existing?.class_id ?? (viewMode === "class" ? filterId : classes[0]?.id ?? "")
    );
    setFormTeacherId(
      existing?.teacher_id ?? (viewMode === "teacher" ? filterId : teachers[0]?.id ?? "")
    );
    setFormSubjectId(existing?.subject_id ?? subjects[0]?.id ?? "");
    setFormLocked(existing?.is_locked ?? false);
    setFormHalf(existing?.half === 1 ? "1" : existing?.half === 2 ? "2" : "");
  };

  const saveSlotModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSlot || !selectedVersionId) return;
    setErr(null);
    const res = await fetch("/api/timetable/entry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: editingSlot.existing?.id,
        version_id: selectedVersionId,
        class_id: formClassId,
        subject_id: formSubjectId,
        teacher_id: formTeacherId,
        school_day_id: editingSlot.dayId,
        period_id: editingSlot.periodId,
        is_locked: formLocked,
        half: formHalf === "" ? null : Number(formHalf),
      }),
    });
    const data = await res.json();
    if (!res.ok) setErr(data.error);
    else {
      setEditingSlot(null);
      setMsg("تم حفظ الحصة في الجدول");
      loadEntries();
    }
  };

  const toggleLock = async (entry: TimetableEntry) => {
    const res = await fetch("/api/timetable/entry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...entry,
        is_locked: !entry.is_locked,
      }),
    });
    if (res.ok) loadEntries();
  };

  const deleteEntry = async (id: string) => {
    const res = await fetch(`/api/timetable/entry?id=${id}`, { method: "DELETE" });
    if (res.ok) {
      setEditingSlot(null);
      loadEntries();
    }
  };

  const currentVersion = versions.find((v) => v.id === selectedVersionId);
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const classMap = new Map(classes.map((c) => [c.id, c]));

  const filteredEntries = entries.filter((e) =>
    viewMode === "class" ? e.class_id === filterId : e.teacher_id === filterId
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold">محرك الجدول الذكي ومحرر الجداول الأسبوعي</h2>
          <p className="text-sm text-[var(--text-secondary)]">
            توليد تلقائي بقيود صارمة، تعديل يدوي بالسحب والإفلات، تثبيت الحصص، نسخ ومقارنة، ونشر رسمي.
          </p>
        </div>
      </div>

      {msg && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{msg}</div>}
      {err && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{err}</div>}

      {/* Smart Generator & Version Bar */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 space-y-4">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-medium">النسخة الحالية</label>
            <select
              value={selectedVersionId}
              onChange={(e) => setSelectedVersionId(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            >
              {versions.length === 0 && <option value="">لا توجد نسخ محفوظة بعد</option>}
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  #{v.version_number} — {v.title} ({v.status})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">عنوان المسودة الجديدة</label>
            <input
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex items-end gap-2">
            <button
              onClick={() => handleGenerate(false)}
              disabled={busy}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              توليد جدول جديد
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-color)] pt-3">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={preserveLocked}
                onChange={(e) => setPreserveLocked(e.target.checked)}
              />
              الحفاظ على الحصص المثبتة فقط عند إعادة التوزيع
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={allowPartial}
                onChange={(e) => setAllowPartial(e.target.checked)}
              />
              السماح بحل جزئي مع عرض تقرير التعارضات
            </label>
          </div>

          <div className="flex flex-wrap gap-2">
            {selectedVersionId && currentVersion?.status !== "published" && (
              <button
                onClick={() => handleGenerate(true)}
                disabled={busy}
                className="rounded-xl border border-blue-600 px-3 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-50"
              >
                إعادة توزيع غير المثبت
              </button>
            )}
            {selectedVersionId && (
              <>
                <button
                  onClick={handleClone}
                  className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-color)] px-3 py-1.5 text-xs font-semibold"
                >
                  <Copy className="h-3.5 w-3.5" />
                  إنشاء نسخة
                </button>
                <button
                  onClick={handlePublish}
                  disabled={busy || currentVersion?.status === "published"}
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  {currentVersion?.status === "published" ? "منشور حاليًا" : "اعتماد ونشر الجدول"}
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Diagnostics Report if partial/infeasible */}
      {diagnostics.length > 0 && (
        <section className="rounded-2xl border border-orange-300 bg-orange-50 p-5 text-orange-950">
          <h3 className="mb-3 flex items-center gap-2 font-bold">
            <AlertTriangle className="h-5 w-5 text-orange-600" />
            تقرير تعارضات وصعوبات التوزيع ({diagnostics.length})
          </h3>
          <div className="space-y-3">
            {diagnostics.map((d, i) => (
              <div key={i} className="rounded-xl border border-orange-200 bg-white p-3 text-sm">
                <p className="font-semibold text-red-700">{d.reason_ar}</p>
                <ul className="mt-1 list-disc pr-5 text-xs text-slate-700">
                  {d.suggestions_ar.map((s, si) => (
                    <li key={si}>{s}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Grid Filter & Weekly Timetable */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setViewMode("class");
                if (classes[0]) setFilterId(classes[0].id);
              }}
              className={`rounded-xl px-4 py-1.5 text-sm font-semibold ${
                viewMode === "class" ? "bg-blue-600 text-white" : "border border-[var(--border-color)]"
              }`}
            >
              عرض حسب الفصل
            </button>
            <button
              onClick={() => {
                setViewMode("teacher");
                if (teachers[0]) setFilterId(teachers[0].id);
              }}
              className={`rounded-xl px-4 py-1.5 text-sm font-semibold ${
                viewMode === "teacher" ? "bg-blue-600 text-white" : "border border-[var(--border-color)]"
              }`}
            >
              عرض حسب المدرس
            </button>
          </div>

          <select
            value={filterId}
            onChange={(e) => setFilterId(e.target.value)}
            className="min-w-56 rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
          >
            {viewMode === "class"
              ? classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.full_name}</option>
                ))
              : teachers.map((t) => (
                  <option key={t.id} value={t.id}>{t.full_name}</option>
                ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-center text-xs">
            <thead>
              <tr className="bg-[#0F172A] text-white">
                <th className="border border-slate-700 p-1.5 sm:p-2.5">الحصة / اليوم</th>
                {days.map((d) => (
                  <th key={d.id} className="border border-slate-700 p-1.5 sm:p-2.5">
                    {d.name_ar}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {periods.map((p) => {
                if (p.is_break) {
                  return (
                    <tr key={p.id} className="bg-amber-50 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                      <td className="border border-[var(--border-color)] p-2 font-bold">
                        {p.name_ar} ({p.start_time.slice(0, 5)}–{p.end_time.slice(0, 5)})
                      </td>
                      <td colSpan={days.length} className="border border-[var(--border-color)] p-2 font-semibold">
                        استراحة موحدة لجميع الفصول
                      </td>
                    </tr>
                  );
                }

                return (
                  <tr key={p.id}>
                    <td className="border border-[var(--border-color)] bg-[var(--bg-page)] p-2 font-semibold">
                      <div>{p.name_ar}</div>
                      <div className="text-[10px] text-[var(--text-secondary)]">
                        {p.start_time.slice(0, 5)} – {p.end_time.slice(0, 5)}
                      </div>
                    </td>
                    {days.map((d) => {
                      const cellEntries = filteredEntries
                        .filter((e) => e.school_day_id === d.id && e.period_id === p.id)
                        .sort((a, b) => (a.half ?? 0) - (b.half ?? 0));

                      return (
                        <td
                          key={d.id}
                          onDragOver={(ev) => ev.preventDefault()}
                          onDrop={() => handleDropToCell(d.id, p.id)}
                          className="h-20 min-w-24 border border-[var(--border-color)] p-1 align-top sm:min-w-32 sm:p-1.5"
                        >
                          <div className="flex h-full flex-col gap-1">
                          {cellEntries.map((cellEntry) => {
                            const subj = subjectMap.get(cellEntry.subject_id);
                            const teach = teacherMap.get(cellEntry.teacher_id);
                            const cls = classMap.get(cellEntry.class_id);
                            return (
                            <div
                              key={cellEntry.id}
                              draggable={!cellEntry.is_locked}
                              onDragStart={() => setDragEntry(cellEntry)}
                              onClick={() => openSlotEditor(d.id, p.id, cellEntry)}
                              className={`cursor-pointer rounded-xl border p-2 text-right transition hover:shadow-sm ${
                                cellEntry.is_cancelled
                                  ? "border-red-300 bg-red-50 line-through"
                                  : "border-blue-200 bg-blue-50/70 dark:border-blue-900 dark:bg-blue-950/30"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span
                                  className="font-bold"
                                  style={{ color: subj?.color_hex ?? "#1D4ED8" }}
                                >
                                  {subj?.name_ar ?? "مادة"}
                                </span>
                                <button
                                  type="button"
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    toggleLock(cellEntry);
                                  }}
                                  title={cellEntry.is_locked ? "فك التثبيت" : "تثبيت الحصة"}
                                >
                                  {cellEntry.is_locked ? (
                                    <Lock className="h-3.5 w-3.5 text-amber-600" />
                                  ) : (
                                    <Unlock className="h-3.5 w-3.5 text-slate-400" />
                                  )}
                                </button>
                              </div>
                              <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
                                {viewMode === "class" ? teach?.full_name : `فصل ${cls?.code ?? ""}`}
                              </div>
                              {cellEntry.half != null && (
                                <div className="mt-0.5 text-[10px] font-semibold text-violet-600">
                                  {cellEntry.half === 1 ? "النصف الأول" : "النصف الثاني"}
                                </div>
                              )}
                            </div>
                            );
                          })}
                          {cellEntries.length < 2 && (
                            <button
                              type="button"
                              onClick={() => openSlotEditor(d.id, p.id)}
                              className={`flex w-full items-center justify-center rounded-xl border border-dashed text-slate-400 hover:border-blue-400 hover:text-blue-600 ${
                                cellEntries.length === 0 ? "h-full border-transparent" : "border-slate-300 py-0.5"
                              }`}
                              title={cellEntries.length === 0 ? "إضافة حصة يدويًا" : "إضافة نصف حصة"}
                            >
                              <Plus className="h-4 w-4" />
                            </button>
                          )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Version Comparison */}
      {versions.length >= 2 && (
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 space-y-3">
          <h3 className="flex items-center gap-2 font-bold">
            <GitCompare className="h-4 w-4 text-blue-600" />
            مقارنة نسختين لمعرفة التغييرات
          </h3>
          <div className="flex flex-wrap gap-2">
            <select
              value={compareTargetId}
              onChange={(e) => setCompareTargetId(e.target.value)}
              className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            >
              <option value="">اختر نسخة سابقة للمقارنة...</option>
              {versions
                .filter((v) => v.id !== selectedVersionId)
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    #{v.version_number} — {v.title}
                  </option>
                ))}
            </select>
            <button
              onClick={handleCompare}
              className="rounded-xl bg-slate-800 px-4 py-2 text-sm font-semibold text-white"
            >
              مقارنة مع النسخة الحالية
            </button>
          </div>
          {diffRows.length > 0 && (
            <div className="max-h-56 overflow-y-auto space-y-1 text-xs">
              {diffRows.map((dr, idx) => (
                <div key={idx} className="flex justify-between rounded-lg bg-[var(--bg-page)] px-3 py-2">
                  <span>
                    [{dr.change_type}] فصل <strong>{dr.class_code}</strong> — {dr.day_name} ({dr.period_name})
                  </span>
                  <span>
                    {dr.subject_a ?? "فارغ"} ← {dr.subject_b ?? "محذوف"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Slot Editor Modal */}
      {editingSlot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={saveSlotModal}
            className="w-full max-w-md rounded-2xl bg-[var(--bg-card)] p-6 shadow-xl space-y-4"
          >
            <h3 className="text-lg font-bold">
              {editingSlot.existing ? "تعديل الحصة" : "إضافة حصة يدويًا"}
            </h3>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">الفصل</label>
              <select
                value={formClassId}
                onChange={(e) => setFormClassId(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.full_name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">المادة</label>
              <select
                value={formSubjectId}
                onChange={(e) => setFormSubjectId(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.name_ar}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">المدرس</label>
              <select
                value={formTeacherId}
                onChange={(e) => setFormTeacherId(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
              >
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>{t.full_name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">تقسيم الحصة</label>
              <select
                value={formHalf}
                onChange={(e) => setFormHalf(e.target.value as "" | "1" | "2")}
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
              >
                <option value="">حصة كاملة</option>
                <option value="1">النصف الأول</option>
                <option value="2">النصف الثاني</option>
              </select>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={formLocked}
                onChange={(e) => setFormLocked(e.target.checked)}
              />
              تثبيت الحصة (منع المحرك من تغييرها)
            </label>
            <div className="flex items-center justify-between pt-2">
              {editingSlot.existing ? (
                <button
                  type="button"
                  onClick={() => deleteEntry(editingSlot.existing!.id)}
                  className="inline-flex items-center gap-1 rounded-xl bg-red-100 px-3 py-2 text-xs font-semibold text-red-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  حذف
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingSlot(null)}
                  className="rounded-xl border border-[var(--border-color)] px-4 py-2 text-sm"
                >
                  إلغاء
                </button>
                <button className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white">
                  <CheckCircle2 className="h-4 w-4" />
                  حفظ وفحص التعارض
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
