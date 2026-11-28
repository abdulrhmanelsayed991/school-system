"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Period, SchoolDay, SchoolSettings } from "@/types/database";

export default function SettingsPage() {
  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [days, setDays] = useState<SchoolDay[]>([]);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Add Period
  const [pName, setPName] = useState("");
  const [pNum, setPNum] = useState(7);
  const [pStart, setPStart] = useState("12:50");
  const [pEnd, setPEnd] = useState("13:35");
  const [pBreak, setPBreak] = useState(false);

  const loadAll = useCallback(async () => {
    const supabase = createClient();
    const [{ data: st }, { data: d }, { data: p }] = await Promise.all([
      supabase.from("school_settings").select("*").eq("id", 1).single(),
      supabase.from("school_days").select("*").order("sort_order"),
      supabase.from("periods").select("*").order("sort_order"),
    ]);
    setSettings(st as SchoolSettings);
    setDays(d ?? []);
    setPeriods(p ?? []);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setMsg(null);
    setErr(null);
    const supabase = createClient();
    const { error } = await supabase
      .from("school_settings")
      .update({
        school_name: settings.school_name,
        academic_year: settings.academic_year,
        timezone: settings.timezone,
        default_period_minutes: settings.default_period_minutes,
        prevent_same_subject_twice_daily: settings.prevent_same_subject_twice_daily,
        balance_core_subjects: settings.balance_core_subjects,
        minimize_teacher_gaps: settings.minimize_teacher_gaps,
        ai_assistant_enabled: settings.ai_assistant_enabled,
        reminder_10_min_enabled: settings.reminder_10_min_enabled,
      })
      .eq("id", 1);

    if (error) setErr(error.message);
    else setMsg("تم حفظ إعدادات المدرسة بنجاح");
  };

  const toggleDay = async (day: SchoolDay) => {
    const supabase = createClient();
    await supabase
      .from("school_days")
      .update({ is_school_day: !day.is_school_day })
      .eq("id", day.id);
    loadAll();
  };

  const updatePeriodTime = async (p: Period, start: string, end: string) => {
    const supabase = createClient();
    const { error } = await supabase
      .from("periods")
      .update({ start_time: start, end_time: end })
      .eq("id", p.id);
    if (error) setErr(error.message);
    else {
      setMsg(`تم تحديث توقيت ${p.name_ar}`);
      loadAll();
    }
  };

  const addPeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = createClient();
    const maxSort = periods.reduce((m, p) => Math.max(m, p.sort_order), 0);
    const { error } = await supabase.from("periods").insert({
      period_number: pBreak ? 0 : pNum,
      name_ar: pName.trim(),
      start_time: pStart,
      end_time: pEnd,
      is_break: pBreak,
      sort_order: maxSort + 1,
    });
    if (error) setErr(error.message);
    else {
      setPName("");
      setMsg("تمت إضافة الفترة الزمنية");
      loadAll();
    }
  };

  const deletePeriod = async (id: string) => {
    const supabase = createClient();
    const { error } = await supabase.from("periods").delete().eq("id", id);
    if (error) setErr("لا يمكن حذف فترة مرتبطة بحصص مسجلة بالفعل.");
    else loadAll();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold">إعدادات المدرسة ومواعيد الحصص الموحدة</h2>
        <p className="text-sm text-[var(--text-secondary)]">
          جميع الحصص لها توقيت موحد على مستوى المدرسة، مع دعم أيام الدراسة من السبت إلى الخميس وتوقيت مصر.
        </p>
      </div>

      {msg && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{msg}</div>}
      {err && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{err}</div>}

      {settings && (
        <form
          onSubmit={saveSettings}
          className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 space-y-4"
        >
          <h3 className="font-bold">الإعدادات العامة ومحرك التوزيع</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium">اسم المدرسة</label>
              <input
                value={settings.school_name}
                onChange={(e) => setSettings({ ...settings, school_name: e.target.value })}
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">العام الدراسي</label>
              <input
                dir="ltr"
                value={settings.academic_year}
                onChange={(e) => setSettings({ ...settings, academic_year: e.target.value })}
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">المنطقة الزمنية</label>
              <input
                dir="ltr"
                value={settings.timezone}
                onChange={(e) => setSettings({ ...settings, timezone: e.target.value })}
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">مدة الحصة الافتراضية (دقيقة)</label>
              <input
                type="number"
                value={settings.default_period_minutes}
                onChange={(e) =>
                  setSettings({ ...settings, default_period_minutes: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-5 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={settings.prevent_same_subject_twice_daily}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    prevent_same_subject_twice_daily: e.target.checked,
                  })
                }
              />
              تجنب تكرار المادة في اليوم نفسه
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={settings.minimize_teacher_gaps}
                onChange={(e) =>
                  setSettings({ ...settings, minimize_teacher_gaps: e.target.checked })
                }
              />
              تقليل الفترات الفارغة للمدرس
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={settings.reminder_10_min_enabled}
                onChange={(e) =>
                  setSettings({ ...settings, reminder_10_min_enabled: e.target.checked })
                }
              />
              تفعيل تذكير قبل الحصة بـ 10 دقائق
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={settings.ai_assistant_enabled}
                onChange={(e) =>
                  setSettings({ ...settings, ai_assistant_enabled: e.target.checked })
                }
              />
              تفعيل المساعد الذكي
            </label>
          </div>

          <button className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white">
            <Save className="h-4 w-4" />
            حفظ الإعدادات
          </button>
        </form>
      )}

      {/* School Days */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
        <h3 className="mb-3 font-bold">أيام الدراسة الأسبوعية</h3>
        <div className="flex flex-wrap gap-2">
          {days.map((d) => (
            <button
              key={d.id}
              onClick={() => toggleDay(d)}
              className={`rounded-xl px-4 py-2 text-sm font-semibold ${
                d.is_school_day
                  ? "bg-blue-600 text-white"
                  : "border border-[var(--border-color)] text-[var(--text-secondary)]"
              }`}
            >
              {d.name_ar} ({d.is_school_day ? "دراسة" : "إجازة"})
            </button>
          ))}
        </div>
      </section>

      {/* Periods */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 space-y-4">
        <h3 className="font-bold">جدول مواعيد الحصص والاستراحات الموحد</h3>
        <div className="space-y-2">
          {periods.map((p) => (
            <div
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-color)] p-3 text-sm"
            >
              <div className="flex items-center gap-2">
                <span className="font-bold">{p.name_ar}</span>
                {p.is_break && (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">
                    استراحة
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="time"
                  defaultValue={p.start_time.slice(0, 5)}
                  aria-label={`بداية ${p.name_ar}`}
                  onBlur={(e) => updatePeriodTime(p, e.target.value, p.end_time.slice(0, 5))}
                  className="rounded-lg border border-[var(--border-color)] px-2 py-1 text-xs"
                />
                <span>→</span>
                <input
                  type="time"
                  defaultValue={p.end_time.slice(0, 5)}
                  aria-label={`نهاية ${p.name_ar}`}
                  onBlur={(e) => updatePeriodTime(p, p.start_time.slice(0, 5), e.target.value)}
                  className="rounded-lg border border-[var(--border-color)] px-2 py-1 text-xs"
                />
                <button
                  onClick={() => deletePeriod(p.id)}
                  className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={addPeriod} className="flex flex-wrap items-end gap-2 border-t border-[var(--border-color)] pt-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">اسم الفترة</label>
            <input
              required
              value={pName}
              onChange={(e) => setPName(e.target.value)}
              placeholder="اسم الحصة (مثال: الحصة السابعة)"
              className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">ترتيب الفترة</label>
            <input
              type="number"
              min={0}
              value={pNum}
              onChange={(e) => setPNum(Number(e.target.value))}
              className="w-20 rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">وقت البداية</label>
            <input
              type="time"
              value={pStart}
              onChange={(e) => setPStart(e.target.value)}
              className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">وقت النهاية</label>
            <input
              type="time"
              value={pEnd}
              onChange={(e) => setPEnd(e.target.value)}
              className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
          <label className="flex items-center gap-1.5 text-xs">
            <input
              type="checkbox"
              checked={pBreak}
              onChange={(e) => setPBreak(e.target.checked)}
            />
            استراحة
          </label>
          <button className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white">
            <Plus className="h-4 w-4" />
            إضافة فترة
          </button>
        </form>
      </section>
    </div>
  );
}
