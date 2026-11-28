"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CalendarPlus, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Holiday } from "@/types/database";

const EVENT_TYPE_LABELS: Record<Holiday["event_type"], string> = {
  official_holiday: "إجازة رسمية",
  school_holiday: "عطلة مدرسية",
  exam_day: "يوم امتحانات",
  activity_day: "يوم أنشطة",
  exceptional_study_day: "يوم دراسة استثنائي",
};

export default function CalendarPage() {
  const [events, setEvents] = useState<Holiday[]>([]);
  const [viewMode, setViewMode] = useState<"month" | "week">("month");
  const [title, setTitle] = useState("");
  const [eventDate, setEventDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState("");
  const [eventType, setEventType] = useState<Holiday["event_type"]>("official_holiday");
  const [blocksClasses, setBlocksClasses] = useState(true);
  const [notes, setNotes] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase.from("holidays").select("*").order("event_date");
    setEvents((data as Holiday[]) ?? []);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = createClient();
    const { error } = await supabase.from("holidays").insert({
      title: title.trim(),
      event_date: eventDate,
      end_date: endDate || null,
      event_type: eventType,
      blocks_classes: blocksClasses,
      notes: notes.trim() || null,
    });
    if (!error) {
      setTitle("");
      setNotes("");
      setMsg("تمت إضافة الحدث إلى التقويم المدرسي");
      loadAll();
    }
  };

  const handleDelete = async (id: string) => {
    const supabase = createClient();
    await supabase.from("holidays").delete().eq("id", id);
    loadAll();
  };

  const nowDate = new Date();
  const visibleEvents =
    viewMode === "week"
      ? events.filter((ev) => {
          const diff = Math.abs(new Date(ev.event_date).getTime() - nowDate.getTime());
          return diff <= 7 * 86400_000;
        })
      : events;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold">التقويم المدرسي والإجازات</h2>
          <p className="text-sm text-[var(--text-secondary)]">
            الأحداث المعلّمة بـ «توقف الدراسة» تمنع تشغيل الحصص والتذكيرات تلقائيًا في ذلك اليوم.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setViewMode("month")}
            className={`rounded-xl px-4 py-1.5 text-sm font-semibold ${
              viewMode === "month" ? "bg-blue-600 text-white" : "border border-[var(--border-color)]"
            }`}
          >
            عرض شهري / شامل
          </button>
          <button
            onClick={() => setViewMode("week")}
            className={`rounded-xl px-4 py-1.5 text-sm font-semibold ${
              viewMode === "week" ? "bg-blue-600 text-white" : "border border-[var(--border-color)]"
            }`}
          >
            عرض أسبوعي
          </button>
        </div>
      </div>

      {msg && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{msg}</div>}

      <form
        onSubmit={handleAdd}
        className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 space-y-3"
      >
        <h3 className="flex items-center gap-2 font-bold">
          <CalendarPlus className="h-4 w-4 text-blue-600" />
          إضافة حدث أو إجازة
        </h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">عنوان الحدث / الإجازة</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="عنوان الحدث / الإجازة"
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">نوع الحدث</label>
            <select
              value={eventType}
              onChange={(e) => {
                const v = e.target.value as Holiday["event_type"];
                setEventType(v);
                setBlocksClasses(v === "official_holiday" || v === "school_holiday");
              }}
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            >
              {Object.entries(EVENT_TYPE_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>{lbl}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">تاريخ البداية</label>
            <input
              type="date"
              required
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">تاريخ الانتهاء (اختياري)</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              placeholder="تاريخ الانتهاء (اختياري)"
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={blocksClasses}
              onChange={(e) => setBlocksClasses(e.target.checked)}
            />
            تتوقف الدراسة والحصص في هذا التاريخ
          </label>
          <button className="rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white">
            حفظ في التقويم
          </button>
        </div>
      </form>

      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
        <h3 className="mb-3 font-bold">الأحداث المسجلة ({visibleEvents.length})</h3>
        {visibleEvents.length === 0 ? (
          <p className="py-6 text-center text-sm text-[var(--text-secondary)]">
            لا توجد أحداث مسجلة في هذا النطاق.
          </p>
        ) : (
          <div className="space-y-2">
            {visibleEvents.map((ev) => (
              <div
                key={ev.id}
                className="flex items-center justify-between rounded-xl border border-[var(--border-color)] p-3 text-sm"
              >
                <div>
                  <p className="font-bold">{ev.title}</p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {EVENT_TYPE_LABELS[ev.event_type]} • {ev.event_date}
                    {ev.end_date ? ` → ${ev.end_date}` : ""} •{" "}
                    {ev.blocks_classes ? "توقف دراسة" : "يوم دراسي"}
                  </p>
                </div>
                <button
                  onClick={() => handleDelete(ev.id)}
                  className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
