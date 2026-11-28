"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Check, UserCheck, UserMinus, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getSchoolLocalNow } from "@/lib/school-utils";
import type { LeaveRequest, Teacher, TeacherAbsence } from "@/types/database";

interface AffectedEntry {
  id: string;
  school_day_id: string;
  period_id: string;
  subject_id: string;
  class_id: string;
  day_name: string;
  day_of_week: number;
  period_name: string;
  subject_name: string;
  class_code: string;
}

export default function AbsencesPage() {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [absences, setAbsences] = useState<TeacherAbsence[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [teacherSubjects, setTeacherSubjects] = useState<
    { teacher_id: string; subject_id: string }[]
  >([]);

  const [absTeacherId, setAbsTeacherId] = useState("");
  const [absDate, setAbsDate] = useState(() => getSchoolLocalNow().dateStr);
  const [absEndDate, setAbsEndDate] = useState(() => getSchoolLocalNow().dateStr);
  const [absReason, setAbsReason] = useState("");

  const [selectedAbsence, setSelectedAbsence] = useState<TeacherAbsence | null>(null);
  const [affectedEntries, setAffectedEntries] = useState<AffectedEntry[]>([]);
  const [candidateSubs, setCandidateSubs] = useState<Map<string, Teacher[]>>(new Map());
  const [chosenSubs, setChosenSubs] = useState<Map<string, string>>(new Map());
  const [assignedMap, setAssignedMap] = useState<Map<string, string>>(new Map());

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const supabase = createClient();
    const [{ data: tc }, { data: ab }, { data: lv }, { data: ts }] = await Promise.all([
      supabase.from("teachers").select("*").eq("is_active", true).order("full_name"),
      supabase.from("teacher_absences").select("*").order("absence_date", { ascending: false }).limit(30),
      supabase.from("leave_requests").select("*").order("created_at", { ascending: false }).limit(30),
      supabase.from("teacher_subjects").select("teacher_id, subject_id"),
    ]);
    setTeachers(tc ?? []);
    setAbsences(ab ?? []);
    setLeaves(lv ?? []);
    setTeacherSubjects(ts ?? []);
    if (!absTeacherId && tc?.[0]) setAbsTeacherId(tc[0].id);
  }, [absTeacherId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const recordAbsence = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    const supabase = createClient();
    const { data, error } = await supabase
      .from("teacher_absences")
      .insert({
        teacher_id: absTeacherId,
        absence_date: absDate,
        end_date: absEndDate < absDate ? absDate : absEndDate,
        reason: absReason.trim() || null,
      })
      .select("*")
      .single();

    if (error) setErr(error.message);
    else {
      setAbsReason("");
      setMsg("تم تسجيل الغياب بنجاح. اختر البدلاء للحصص المتأثرة أدناه.");
      await loadAll();
      if (data) inspectAbsenceAffected(data);
    }
  };

  const inspectAbsenceAffected = async (absence: TeacherAbsence) => {
    setSelectedAbsence(absence);
    setErr(null);
    const supabase = createClient();

    const { data: pubVer } = await supabase
      .from("timetable_versions")
      .select("id")
      .eq("status", "published")
      .maybeSingle();

    if (!pubVer) {
      setAffectedEntries([]);
      return;
    }

    const [{ data: entries }, { data: allEntries }, { data: activeAbs }, { data: existingSubs }] =
      await Promise.all([
        supabase
          .from("timetable_entries")
          .select(`
            id, school_day_id, period_id, subject_id, class_id,
            day:school_days(name_ar, day_of_week),
            period:periods(name_ar),
            subject:subjects(name_ar),
            class:classes(code)
          `)
          .eq("version_id", pubVer.id)
          .eq("teacher_id", absence.teacher_id)
          .eq("is_cancelled", false),
        supabase
          .from("timetable_entries")
          .select("teacher_id, school_day_id, period_id")
          .eq("version_id", pubVer.id)
          .eq("is_cancelled", false),
        supabase
          .from("teacher_absences")
          .select("teacher_id")
          .eq("status", "active")
          .lte("absence_date", absence.absence_date)
          .gte("end_date", absence.absence_date),
        supabase
          .from("substitute_assignments")
          .select("timetable_entry_id, substitute_teacher_id")
          .eq("assignment_date", absence.absence_date)
          .eq("status", "assigned"),
      ]);

    const targetDow = new Date(`${absence.absence_date}T12:00:00Z`).getUTCDay();
    const mapped: AffectedEntry[] = [];
    for (const r of entries ?? []) {
      const d = Array.isArray(r.day) ? r.day[0] : r.day;
      if (!d || d.day_of_week !== targetDow) continue;
      const p = Array.isArray(r.period) ? r.period[0] : r.period;
      const s = Array.isArray(r.subject) ? r.subject[0] : r.subject;
      const c = Array.isArray(r.class) ? r.class[0] : r.class;
      mapped.push({
        id: r.id,
        school_day_id: r.school_day_id,
        period_id: r.period_id,
        subject_id: r.subject_id,
        class_id: r.class_id,
        day_name: d.name_ar,
        day_of_week: d.day_of_week,
        period_name: p?.name_ar ?? "",
        subject_name: s?.name_ar ?? "",
        class_code: c?.code ?? "",
      });
    }

    const absentIds = new Set((activeAbs ?? []).map((a) => a.teacher_id));
    const subCandMap = new Map<string, Teacher[]>();

    for (const entry of mapped) {
      const busyIds = new Set(
        (allEntries ?? [])
          .filter((ae) => ae.school_day_id === entry.school_day_id && ae.period_id === entry.period_id)
          .map((ae) => ae.teacher_id)
      );
      const qualifiedIds = new Set(
        teacherSubjects
          .filter((ts) => ts.subject_id === entry.subject_id)
          .map((ts) => ts.teacher_id)
      );

      const candidates = teachers.filter(
        (t) =>
          t.id !== absence.teacher_id &&
          !absentIds.has(t.id) &&
          !busyIds.has(t.id) &&
          (qualifiedIds.size === 0 || qualifiedIds.has(t.id))
      );
      subCandMap.set(entry.id, candidates);
    }

    setAffectedEntries(mapped);
    setCandidateSubs(subCandMap);
    setAssignedMap(
      new Map((existingSubs ?? []).map((s) => [s.timetable_entry_id, s.substitute_teacher_id]))
    );
  };

  const approveSubstitute = async (entryId: string) => {
    if (!selectedAbsence) return;
    const subTeacherId = chosenSubs.get(entryId);
    if (!subTeacherId) {
      setErr("اختر المدرس البديل أولًا");
      return;
    }
    setErr(null);
    const supabase = createClient();
    const { error } = await supabase.rpc("approve_substitute_assignment", {
      p_absence_id: selectedAbsence.id,
      p_timetable_entry_id: entryId,
      p_substitute_teacher_id: subTeacherId,
      p_assignment_date: selectedAbsence.absence_date,
    });
    if (error) setErr(error.message);
    else {
      setMsg("تم اعتماد المدرس البديل وإرسال الإشعارات وتحديث الجداول.");
      inspectAbsenceAffected(selectedAbsence);
    }
  };

  const reviewLeave = async (leave: LeaveRequest, status: "approved" | "rejected") => {
    let rejectionReason: string | null = null;
    if (status === "rejected") {
      rejectionReason = prompt("سبب الرفض (اختياري):") ?? null;
    }
    const supabase = createClient();
    const { error } = await supabase
      .from("leave_requests")
      .update({
        status,
        rejection_reason: rejectionReason,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", leave.id);

    if (error) {
      setErr(error.message);
      return;
    }

    if (status === "approved" && leave.request_category === "leave") {
      const { data: absRow } = await supabase
        .from("teacher_absences")
        .insert({
          teacher_id: leave.teacher_id,
          absence_date: leave.start_date,
          end_date: leave.end_date,
          reason: `إجازة معتمدة (${leave.leave_type})`,
          leave_request_id: leave.id,
        })
        .select("*")
        .single();
      if (absRow) await inspectAbsenceAffected(absRow);
    }
    setMsg(status === "approved" ? "تمت الموافقة على الطلب" : "تم رفض الطلب");
    loadAll();
  };

  const teacherMap = new Map(teachers.map((t) => [t.id, t.full_name]));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold">إدارة الغياب والبدلاء وطلبات الإجازة</h2>
        <p className="text-sm text-[var(--text-secondary)]">
          تسجيل غياب المدرس، عرض الحصص المتأثرة، اقتراح البدلاء المؤهلين المتاحين، ومراجعة طلبات الإجازة.
        </p>
      </div>

      {msg && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{msg}</div>}
      {err && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{err}</div>}

      {/* Record Absence */}
      <form
        onSubmit={recordAbsence}
        className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 space-y-3"
      >
        <h3 className="flex items-center gap-2 font-bold">
          <UserMinus className="h-4 w-4 text-red-600" />
          تسجيل غياب مدرس
        </h3>
        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">المدرس</label>
            <select
              value={absTeacherId}
              onChange={(e) => setAbsTeacherId(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            >
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>{t.full_name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">من تاريخ</label>
            <input
              type="date"
              value={absDate}
              onChange={(e) => setAbsDate(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">إلى تاريخ (اختياري)</label>
            <input
              type="date"
              value={absEndDate}
              onChange={(e) => setAbsEndDate(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">سبب الغياب (اختياري)</label>
            <input
              value={absReason}
              onChange={(e) => setAbsReason(e.target.value)}
              placeholder="سبب الغياب (اختياري)"
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
        </div>
        <button className="rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700">
          تسجيل الغياب وعرض الحصص المتأثرة
        </button>
      </form>

      {/* Affected Classes & Substitutes */}
      {selectedAbsence && (
        <section className="rounded-2xl border-2 border-blue-500/40 bg-[var(--bg-card)] p-5 space-y-3">
          <h3 className="flex items-center gap-2 font-bold">
            <UserCheck className="h-4 w-4 text-blue-600" />
            الحصص المتأثرة لغياب: {teacherMap.get(selectedAbsence.teacher_id)} ({selectedAbsence.absence_date})
          </h3>
          {affectedEntries.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">
              لا توجد حصص مجدولة لهذا المدرس في هذا التاريخ.
            </p>
          ) : (
            <div className="space-y-2.5">
              {affectedEntries.map((ae) => {
                const cands = candidateSubs.get(ae.id) ?? [];
                const alreadySubId = assignedMap.get(ae.id);
                return (
                  <div
                    key={ae.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-color)] p-3 text-sm"
                  >
                    <div>
                      <p className="font-bold">
                        {ae.subject_name} — فصل {ae.class_code} ({ae.period_name})
                      </p>
                      {alreadySubId && (
                        <p className="text-xs font-semibold text-emerald-700">
                          البديل المعتمد: {teacherMap.get(alreadySubId)}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={chosenSubs.get(ae.id) ?? alreadySubId ?? ""}
                        onChange={(e) =>
                          setChosenSubs((prev) => new Map(prev).set(ae.id, e.target.value))
                        }
                        className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-1.5 text-xs"
                      >
                        <option value="">اختر بديلًا مقترحًا ({cands.length} متاح)...</option>
                        {cands.map((c) => (
                          <option key={c.id} value={c.id}>{c.full_name}</option>
                        ))}
                      </select>
                      <button
                        onClick={() => approveSubstitute(ae.id)}
                        className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        اعتماد البديل
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Absences & Leave Requests Lists */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
          <h3 className="mb-3 font-bold">سجل الغياب ({absences.length})</h3>
          <div className="space-y-2 text-sm">
            {absences.map((a) => (
              <div key={a.id} className="flex items-center justify-between rounded-xl border border-[var(--border-color)] p-3">
                <div>
                  <p className="font-semibold">{teacherMap.get(a.teacher_id) ?? "—"}</p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {a.absence_date} {a.end_date !== a.absence_date ? `→ ${a.end_date}` : ""} •{" "}
                    {a.reason ?? "بدون سبب محدد"}
                  </p>
                </div>
                <button
                  onClick={() => inspectAbsenceAffected(a)}
                  className="rounded-lg border border-blue-600 px-2.5 py-1 text-xs font-semibold text-blue-600"
                >
                  تعيين بدلاء
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
          <h3 className="mb-3 font-bold">طلبات الإجازة وتعديل الجدول ({leaves.length})</h3>
          <div className="space-y-2 text-sm">
            {leaves.map((l) => (
              <div key={l.id} className="rounded-xl border border-[var(--border-color)] p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{teacherMap.get(l.teacher_id) ?? "—"}</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      l.status === "approved"
                        ? "bg-emerald-100 text-emerald-700"
                        : l.status === "rejected"
                        ? "bg-red-100 text-red-700"
                        : "bg-orange-100 text-orange-700"
                    }`}
                  >
                    {l.status === "pending"
                      ? "قيد المراجعة"
                      : l.status === "approved"
                      ? "معتمد"
                      : "مرفوض"}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  {l.request_category === "leave" ? `إجازة (${l.leave_type})` : "طلب تعديل جدول"} •{" "}
                  {l.start_date} → {l.end_date}
                </p>
                {l.notes && <p className="text-xs">{l.notes}</p>}
                {l.status === "pending" && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => reviewLeave(l, "approved")}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white"
                    >
                      <Check className="h-3.5 w-3.5" />
                      موافقة
                    </button>
                    <button
                      onClick={() => reviewLeave(l, "rejected")}
                      className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1 text-xs font-semibold text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                      رفض
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
