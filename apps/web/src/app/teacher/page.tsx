"use client";

import React, { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Day = { id: string; name_ar: string; day_of_week: number };
type Period = { id: string; name_ar: string; start_time: string; end_time: string; is_break: boolean };
type Entry = { id: string; class_id: string; subject_id: string; school_day_id: string; period_id: string; half: number | null };
type Data = {
  teacher: { name: string };
  version: { title: string; status: string } | null;
  days: Day[];
  periods: Period[];
  classes: { id: string; code: string; full_name: string }[];
  subjects: { id: string; name_ar: string }[];
  entries: Entry[];
};

export default function TeacherHome() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"today" | "week">("today");

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/teacher/sw.js").catch(() => {});
    }
    fetch("/api/teacher-app/schedule")
      .then(async (r) => {
        if (r.status === 401 || r.status === 403) {
          window.location.href = "/teacher/login";
          return;
        }
        const j = await r.json();
        if (!r.ok) setError("لا يوجد سجل مدرس مرتبط بهذا الحساب.");
        else setData(j);
      })
      .catch(() => setError("تعذر تحميل الجدول."));
  }, []);

  const logout = async () => {
    await createClient().auth.signOut();
    window.location.href = "/teacher/login";
  };

  if (error) return <div style={{ padding: 24 }}>{error}</div>;
  if (!data) return <div style={{ padding: 24 }}>جاري التحميل...</div>;

  const subj = new Map(data.subjects.map((s) => [s.id, s.name_ar]));
  const cls = new Map(data.classes.map((c) => [c.id, c]));
  const lessons = data.periods.filter((p) => !p.is_break);
  const todayDow = new Date(new Date().toLocaleString("en-US", { timeZone: "Africa/Cairo" })).getDay();
  const todayDay = data.days.find((d) => d.day_of_week === todayDow);
  const cellsFor = (dayId: string, periodId: string) =>
    data.entries
      .filter((e) => e.school_day_id === dayId && e.period_id === periodId)
      .sort((a, b) => (a.half ?? 0) - (b.half ?? 0));
  const label = (e: Entry) =>
    `${subj.get(e.subject_id) ?? ""}${e.half ? (e.half === 1 ? " (النصف الأول)" : " (النصف الثاني)") : ""}`;
  const t = (s: string) => s.slice(0, 5);
  const todayCount = todayDay ? data.entries.filter((e) => e.school_day_id === todayDay.id).length : 0;

  const card: React.CSSProperties = { background: "#fff", borderRadius: 14, padding: 12, marginBottom: 10, border: "1px solid #e2e8f0" };
  const tabBtn = (active: boolean): React.CSSProperties => ({
    flex: 1, padding: 12, border: 0, borderRadius: 12, fontSize: 15, fontWeight: 700,
    background: active ? "#1d4ed8" : "#e2e8f0", color: active ? "#fff" : "#334155",
  });

  return (
    <div style={{ maxWidth: 720, margin: "0 auto", padding: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/teacher/logo.svg" alt="شعار المدرسة" style={{ width: 44, height: 44, borderRadius: 12, marginInlineEnd: 10 }} />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 12, color: "#64748b" }}>مدرسة عزبة اليمن للتعليم الأساسي</div>
          <div style={{ fontSize: 20, fontWeight: 800 }}>{data.teacher.name}</div>
        </div>
        <button onClick={logout} style={{ border: "1px solid #cbd5e1", background: "#fff", borderRadius: 10, padding: "8px 12px", fontSize: 13 }}>
          خروج
        </button>
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <button style={tabBtn(tab === "today")} onClick={() => setTab("today")}>حصص اليوم</button>
        <button style={tabBtn(tab === "week")} onClick={() => setTab("week")}>الجدول الأسبوعي</button>
      </div>

      {tab === "today" && (
        <div>
          <div style={{ fontWeight: 700, marginBottom: 8 }}>
            {todayDay ? `${todayDay.name_ar} - ${todayCount} حصة` : "اليوم إجازة أسبوعية"}
          </div>
          {todayDay &&
            lessons.map((p) => {
              const cells = cellsFor(todayDay.id, p.id);
              return (
                <div key={p.id} style={{ ...card, opacity: cells.length ? 1 : 0.55 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: "#475569" }}>
                    <b>{p.name_ar}</b>
                    <span dir="ltr">{t(p.start_time)} - {t(p.end_time)}</span>
                  </div>
                  {cells.length === 0 ? (
                    <div style={{ marginTop: 6, color: "#94a3b8" }}>فاضية</div>
                  ) : (
                    cells.map((e) => (
                      <div key={e.id} style={{ marginTop: 6 }}>
                        <div style={{ fontWeight: 800, fontSize: 16 }}>{label(e)}</div>
                        <div style={{ fontSize: 13, color: "#1d4ed8" }}>{cls.get(e.class_id)?.full_name ?? ""}</div>
                      </div>
                    ))
                  )}
                </div>
              );
            })}
        </div>
      )}

      {tab === "week" && (
        <div style={{ overflowX: "auto", background: "#fff", borderRadius: 14, border: "1px solid #e2e8f0" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, textAlign: "center", minWidth: 560 }}>
            <thead>
              <tr style={{ background: "#0f172a", color: "#fff" }}>
                <th style={{ padding: 8 }}>الحصة</th>
                {data.days.map((d) => (<th key={d.id} style={{ padding: 8 }}>{d.name_ar}</th>))}
              </tr>
            </thead>
            <tbody>
              {data.periods.map((p) => (
                <tr key={p.id} style={p.is_break ? { background: "#fffbeb" } : undefined}>
                  <td style={{ border: "1px solid #e2e8f0", padding: 6, fontWeight: 700 }}>
                    {p.name_ar}
                    <div style={{ fontSize: 10, color: "#64748b" }} dir="ltr">{t(p.start_time)}</div>
                  </td>
                  {p.is_break ? (
                    <td colSpan={data.days.length} style={{ border: "1px solid #e2e8f0", padding: 6 }}>استراحة</td>
                  ) : (
                    data.days.map((d) => {
                      const cells = cellsFor(d.id, p.id);
                      return (
                        <td key={d.id} style={{ border: "1px solid #e2e8f0", padding: 6, background: d.day_of_week === todayDow ? "#eff6ff" : undefined }}>
                          {cells.length === 0 ? "—" : cells.map((e) => (
                            <div key={e.id}>
                              <div style={{ fontWeight: 700 }}>{label(e)}</div>
                              <div style={{ fontSize: 10, color: "#475569" }}>{cls.get(e.class_id)?.code}</div>
                            </div>
                          ))}
                        </td>
                      );
                    })
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data.version && (
        <div style={{ fontSize: 11, color: "#94a3b8", textAlign: "center", marginTop: 12 }}>
          النسخة: {data.version.title} ({data.version.status === "published" ? "معتمدة" : "مسودة"})
        </div>
      )}
    </div>
  );
}
