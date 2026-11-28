"use client";

import React, { useCallback, useEffect, useState } from "react";
import { FileSpreadsheet, KeyRound, Plus, Power, Save, Upload } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { parseTeachersExcel, type TeacherImportRow } from "@/lib/excel-helpers";
import type { Period, SchoolDay, Subject, Teacher } from "@/types/database";

export default function TeachersPage() {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [days, setDays] = useState<SchoolDay[]>([]);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [teacherSubjects, setTeacherSubjects] = useState<
    { teacher_id: string; subject_id: string }[]
  >([]);
  const [distributedCounts, setDistributedCounts] = useState<Map<string, number>>(new Map());

  // Add Teacher form
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("Teacher@2026");
  const [weeklyQuota, setWeeklyQuota] = useState(18);
  const [maxDaily, setMaxDaily] = useState(6);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);

  // Availability Matrix Modal
  const [availTeacher, setAvailTeacher] = useState<Teacher | null>(null);
  const [unavailSet, setUnavailSet] = useState<Set<string>>(new Set());

  // Excel Import Preview
  const [importRows, setImportRows] = useState<TeacherImportRow[]>([]);
  const [defaultImportPassword, setDefaultImportPassword] = useState("Teacher@2026");

  // Password Reset modal
  const [resetTeacher, setResetTeacher] = useState<Teacher | null>(null);
  const [newPassword, setNewPassword] = useState("");

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async () => {
    const supabase = createClient();
    const [
      { data: tc },
      { data: sub },
      { data: d },
      { data: p },
      { data: ts },
      { data: pubVer },
    ] = await Promise.all([
      supabase.from("teachers").select("*").order("full_name"),
      supabase.from("subjects").select("*").eq("is_active", true).order("name_ar"),
      supabase.from("school_days").select("*").eq("is_school_day", true).order("sort_order"),
      supabase.from("periods").select("*").eq("is_break", false).eq("is_active", true).order("sort_order"),
      supabase.from("teacher_subjects").select("teacher_id, subject_id"),
      supabase.from("timetable_versions").select("id").eq("status", "published").maybeSingle(),
    ]);

    setTeachers(tc ?? []);
    setSubjects(sub ?? []);
    setDays(d ?? []);
    setPeriods(p ?? []);
    setTeacherSubjects(ts ?? []);

    if (pubVer?.id) {
      const { data: entries } = await supabase
        .from("timetable_entries")
        .select("teacher_id")
        .eq("version_id", pubVer.id)
        .eq("is_cancelled", false);
      const map = new Map<string, number>();
      for (const e of entries ?? []) {
        map.set(e.teacher_id, (map.get(e.teacher_id) ?? 0) + 1);
      }
      setDistributedCounts(map);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleAddTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    setBusy(true);
    try {
      const res = await fetch("/api/teachers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName,
          email,
          phone,
          password,
          weekly_quota: weeklyQuota,
          max_daily_periods: maxDaily,
          subject_ids: selectedSubjectIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) setErr(data.error ?? "تعذر إضافة المدرس");
      else {
        setFullName("");
        setEmail("");
        setPhone("");
        setSelectedSubjectIds([]);
        setMsg("تم إنشاء حساب المدرس وإضافته بنجاح");
        loadAll();
      }
    } finally {
      setBusy(false);
    }
  };

  const toggleTeacherStatus = async (t: Teacher) => {
    setErr(null);
    const res = await fetch("/api/teachers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ teacher_id: t.id, is_active: !t.is_active }),
    });
    if (!res.ok) {
      const d = await res.json();
      setErr(d.error);
    } else {
      loadAll();
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTeacher || newPassword.length < 6) return;
    const res = await fetch("/api/teachers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ teacher_id: resetTeacher.id, new_password: newPassword }),
    });
    const d = await res.json();
    if (!res.ok) setErr(d.error);
    else {
      setMsg(`تم تحديث كلمة مرور الأستاذ ${resetTeacher.full_name}`);
      setResetTeacher(null);
      setNewPassword("");
    }
  };

  const openAvailabilityModal = async (t: Teacher) => {
    setAvailTeacher(t);
    const supabase = createClient();
    const { data } = await supabase
      .from("teacher_availability")
      .select("school_day_id, period_id, is_available")
      .eq("teacher_id", t.id)
      .eq("is_available", false);

    setUnavailSet(
      new Set((data ?? []).map((r) => `${r.school_day_id}|${r.period_id}`))
    );
  };

  const saveAvailability = async () => {
    if (!availTeacher) return;
    setBusy(true);
    const supabase = createClient();
    await supabase.from("teacher_availability").delete().eq("teacher_id", availTeacher.id);

    const rows = Array.from(unavailSet).map((key) => {
      const [school_day_id, period_id] = key.split("|");
      return {
        teacher_id: availTeacher.id,
        school_day_id,
        period_id,
        is_available: false,
      };
    });
    if (rows.length > 0) {
      await supabase.from("teacher_availability").insert(rows);
    }
    setBusy(false);
    setAvailTeacher(null);
    setMsg(`تم حفظ أوقات توافر ${availTeacher.full_name}`);
  };

  const handleExcelFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const existingEmails = new Set(teachers.map((t) => t.email.toLowerCase()));
    const parsed = parseTeachersExcel(buf, existingEmails);
    setImportRows(parsed);
  };

  const confirmImport = async () => {
    const validRows = importRows.filter((r) => r.errors.length === 0);
    if (validRows.length === 0) {
      setErr("لا توجد صفوف صالحة للاستيراد");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/teachers/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: validRows,
          default_password: defaultImportPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) setErr(data.error);
      else {
        setMsg(`تم استيراد ${data.created_count} مدرسًا بنجاح (فشل ${data.failed?.length ?? 0}).`);
        setImportRows([]);
        loadAll();
      }
    } finally {
      setBusy(false);
    }
  };

  const subjectNameMap = new Map(subjects.map((s) => [s.id, s.name_ar]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold">إدارة المدرسين وعدد الحصص والتوافر</h2>
          <p className="text-sm text-[var(--text-secondary)]">
            إنشاء حسابات مستقلة للمدرسين، تحديد المواد وعدد الحصص وأوقات التوافر، أو الاستيراد من Excel.
          </p>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
          <FileSpreadsheet className="h-4 w-4" />
          <span>استيراد من Excel</span>
          <input type="file" accept=".xlsx,.xls" onChange={handleExcelFile} className="hidden" />
        </label>
      </div>

      {msg && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{msg}</div>}
      {err && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{err}</div>}

      {/* Excel Preview */}
      {importRows.length > 0 && (
        <section className="rounded-2xl border-2 border-emerald-500/40 bg-[var(--bg-card)] p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-bold">معاينة استيراد Excel ({importRows.length} صف)</h3>
            <div className="flex items-center gap-2">
              <input
                type="text"
                dir="ltr"
                value={defaultImportPassword}
                onChange={(e) => setDefaultImportPassword(e.target.value)}
                placeholder="كلمة المرور الافتراضية"
                className="rounded-xl border border-[var(--border-color)] px-3 py-1.5 text-xs"
              />
              <button
                onClick={confirmImport}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
              >
                <Upload className="h-3.5 w-3.5" />
                تأكيد استيراد الصفوف الصالحة ({importRows.filter((r) => r.errors.length === 0).length})
              </button>
              <button
                onClick={() => setImportRows([])}
                className="rounded-xl border border-[var(--border-color)] px-3 py-2 text-xs"
              >
                إلغاء
              </button>
            </div>
          </div>
          <div className="max-h-64 overflow-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-[var(--border-color)]">
                  <th className="p-2">الصف</th>
                  <th className="p-2">الاسم</th>
                  <th className="p-2">البريد</th>
                  <th className="p-2">عدد الحصص الأسبوعي</th>
                  <th className="p-2">المواد</th>
                  <th className="p-2">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {importRows.map((r) => (
                  <tr key={r.rowNumber} className="border-b border-[var(--border-color)]">
                    <td className="p-2">{r.rowNumber}</td>
                    <td className="p-2">{r.full_name}</td>
                    <td className="p-2" dir="ltr">{r.email}</td>
                    <td className="p-2">{r.weekly_quota}</td>
                    <td className="p-2">{r.subjects_raw || "—"}</td>
                    <td className="p-2">
                      {r.errors.length === 0 ? (
                        <span className="rounded bg-emerald-100 px-2 py-0.5 text-emerald-700">صالح</span>
                      ) : (
                        <span className="rounded bg-red-100 px-2 py-0.5 text-red-700">
                          {r.errors.join("، ")}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Add Teacher Form */}
      <form
        onSubmit={handleAddTeacher}
        className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 space-y-4"
      >
        <h3 className="flex items-center gap-2 font-bold">
          <Plus className="h-4 w-4 text-blue-600" />
          إضافة مدرس جديد
        </h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">الاسم الكامل</label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="الاسم الكامل"
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">البريد الإلكتروني</label>
            <input
              required
              type="email"
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="teacher@school.edu.eg"
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">رقم الهاتف (اختياري)</label>
            <input
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="رقم الهاتف (اختياري)"
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">كلمة المرور الأولية</label>
            <input
              required
              minLength={6}
              dir="ltr"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="كلمة المرور الأولية"
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex gap-2">
            <div className="w-1/2">
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">عدد الحصص الأسبوعي</label>
              <input
                type="number"
                min={0}
                max={48}
                value={weeklyQuota}
                onChange={(e) => setWeeklyQuota(Number(e.target.value))}
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
              />
            </div>
            <div className="w-1/2">
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">الحد الأقصى يوميًا</label>
              <input
                type="number"
                min={1}
                max={12}
                value={maxDaily}
                onChange={(e) => setMaxDaily(Number(e.target.value))}
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
              />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-[var(--text-secondary)]">المواد المؤهل لها:</span>
          {subjects.map((s) => {
            const checked = selectedSubjectIds.includes(s.id);
            return (
              <button
                key={s.id}
                type="button"
                onClick={() =>
                  setSelectedSubjectIds((prev) =>
                    checked ? prev.filter((id) => id !== s.id) : [...prev, s.id]
                  )
                }
                className={`rounded-full px-3 py-1 text-xs font-medium border ${
                  checked
                    ? "border-blue-600 bg-blue-600 text-white"
                    : "border-[var(--border-color)]"
                }`}
              >
                {s.name_ar}
              </button>
            );
          })}
        </div>
        <button
          disabled={busy}
          className="rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {busy ? "جاري الحفظ..." : "إنشاء حساب المدرس"}
        </button>
      </form>

      {/* Teachers Table */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
        <h3 className="mb-4 font-bold">قائمة المدرسين ({teachers.length})</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead>
              <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)]">
                <th className="p-2.5">الاسم</th>
                <th className="p-2.5">البريد</th>
                <th className="p-2.5">المواد</th>
                <th className="p-2.5">عدد الحصص / الموزع / المتبقي</th>
                <th className="p-2.5">الحالة</th>
                <th className="p-2.5">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {teachers.map((t) => {
                const dist = distributedCounts.get(t.id) ?? 0;
                const rem = Math.max(0, t.weekly_quota - dist);
                const subNames = teacherSubjects
                  .filter((ts) => ts.teacher_id === t.id)
                  .map((ts) => subjectNameMap.get(ts.subject_id))
                  .filter(Boolean)
                  .join("، ");
                return (
                  <tr key={t.id} className="border-b border-[var(--border-color)]">
                    <td className="p-2.5 font-semibold">{t.full_name}</td>
                    <td className="p-2.5 text-xs" dir="ltr">{t.email}</td>
                    <td className="p-2.5 text-xs">{subNames || "—"}</td>
                    <td className="p-2.5 text-xs">
                      <strong>{t.weekly_quota}</strong> / {dist} /{" "}
                      <span className={rem > 0 ? "text-orange-600 font-bold" : "text-emerald-600"}>
                        {rem}
                      </span>
                    </td>
                    <td className="p-2.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          t.is_active
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-red-100 text-red-700"
                        }`}
                      >
                        {t.is_active ? "نشط" : "معطل"}
                      </span>
                    </td>
                    <td className="p-2.5">
                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={() => openAvailabilityModal(t)}
                          className="rounded-lg border border-blue-600 px-2.5 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-50"
                        >
                          أوقات التوافر
                        </button>
                        <button
                          onClick={() => setResetTeacher(t)}
                          className="rounded-lg border border-[var(--border-color)] p-1.5 text-xs"
                          title="إعادة تعيين كلمة المرور"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => toggleTeacherStatus(t)}
                          className="rounded-lg border border-[var(--border-color)] p-1.5 text-xs"
                          title="تفعيل / تعطيل"
                        >
                          <Power className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Availability Modal */}
      {availTeacher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-3xl rounded-2xl bg-[var(--bg-card)] p-6 shadow-xl">
            <h3 className="mb-1 text-lg font-bold">
              أوقات توافر: {availTeacher.full_name}
            </h3>
            <p className="mb-4 text-xs text-[var(--text-secondary)]">
              اضغط على أي فترة لتبديل الحالة (أخضر = متاح، أحمر = غير متاح).
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-center text-xs">
                <thead>
                  <tr>
                    <th className="p-2">الحصة \ اليوم</th>
                    {days.map((d) => (
                      <th key={d.id} className="p-2">{d.name_ar}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {periods.map((p) => (
                    <tr key={p.id} className="border-t border-[var(--border-color)]">
                      <td className="p-2 font-semibold">{p.name_ar}</td>
                      {days.map((d) => {
                        const key = `${d.id}|${p.id}`;
                        const blocked = unavailSet.has(key);
                        return (
                          <td key={d.id} className="p-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setUnavailSet((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(key)) next.delete(key);
                                  else next.add(key);
                                  return next;
                                })
                              }
                              className={`w-full rounded-lg py-1.5 font-semibold ${
                                blocked
                                  ? "bg-red-100 text-red-700"
                                  : "bg-emerald-100 text-emerald-700"
                              }`}
                            >
                              {blocked ? "غير متاح" : "متاح"}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setAvailTeacher(null)}
                className="rounded-xl border border-[var(--border-color)] px-4 py-2 text-sm"
              >
                إلغاء
              </button>
              <button
                onClick={saveAvailability}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white"
              >
                <Save className="h-4 w-4" />
                حفظ التوافر
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Password Reset Modal */}
      {resetTeacher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleResetPassword}
            className="w-full max-w-md rounded-2xl bg-[var(--bg-card)] p-6 shadow-xl space-y-4"
          >
            <h3 className="text-lg font-bold">تغيير كلمة مرور: {resetTeacher.full_name}</h3>
            <input
              type="text"
              required
              minLength={6}
              dir="ltr"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="كلمة المرور الجديدة (6 أحرف على الأقل)"
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTeacher(null)}
                className="rounded-xl border border-[var(--border-color)] px-4 py-2 text-sm"
              >
                إلغاء
              </button>
              <button className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white">
                تحديث كلمة المرور
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
