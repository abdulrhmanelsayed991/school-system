"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BellRing, History, Send } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { AuditLog, Teacher } from "@/types/database";

export default function AuditAndNotificationsPage() {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [notifs, setNotifs] = useState<
    { id: string; title: string; type: string; status: string; created_at: string }[]
  >([]);

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [targetTeacherId, setTargetTeacherId] = useState("");
  const [logSearch, setLogSearch] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const supabase = createClient();
    const [{ data: tc }, { data: lg }, { data: nf }] = await Promise.all([
      supabase.from("teachers").select("*").eq("is_active", true).order("full_name"),
      supabase.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(80),
      supabase
        .from("notifications")
        .select("id, title, type, status, created_at")
        .order("created_at", { ascending: false })
        .limit(40),
    ]);
    setTeachers(tc ?? []);
    setLogs((lg as AuditLog[]) ?? []);
    setNotifs(nf ?? []);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    const res = await fetch("/api/notifications/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        body,
        target_teacher_ids: targetTeacherId ? [targetTeacherId] : [],
      }),
    });
    const data = await res.json();
    if (!res.ok) setErr(data.error);
    else {
      setTitle("");
      setBody("");
      setMsg(`تمت جدولة وإرسال الإشعار إلى ${data.queued} مدرسًا`);
      loadAll();
    }
  };

  const filteredLogs = logs.filter(
    (l) =>
      !logSearch.trim() ||
      l.summary_ar.includes(logSearch.trim()) ||
      l.action.includes(logSearch.trim())
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold">الإشعارات وسجل التعديلات (Audit Log)</h2>
        <p className="text-sm text-[var(--text-secondary)]">
          إرسال إشعارات فورية للمدرسين، متابعة حالات التوصيل، والبحث في سجل التعديلات.
        </p>
      </div>

      {msg && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{msg}</div>}
      {err && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{err}</div>}

      <form
        onSubmit={handleSendNotification}
        className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 space-y-3"
      >
        <h3 className="flex items-center gap-2 font-bold">
          <BellRing className="h-4 w-4 text-blue-600" />
          إرسال إشعار إداري
        </h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="عنوان الإشعار"
            className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
          />
          <select
            value={targetTeacherId}
            onChange={(e) => setTargetTeacherId(e.target.value)}
            className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
          >
            <option value="">جميع المدرسين النشطين</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>{t.full_name}</option>
            ))}
          </select>
        </div>
        <textarea
          required
          rows={2}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="نص الإشعار..."
          className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm"
        />
        <button className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white">
          <Send className="h-4 w-4" />
          إرسال الإشعار
        </button>
      </form>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-bold">
              <History className="h-4 w-4 text-blue-600" />
              سجل التعديلات ({filteredLogs.length})
            </h3>
            <input
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder="بحث في السجل..."
              className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-1.5 text-xs"
            />
          </div>
          <div className="max-h-96 overflow-y-auto space-y-2 text-xs">
            {filteredLogs.map((l) => (
              <div key={l.id} className="rounded-xl border border-[var(--border-color)] p-3">
                <p className="font-semibold">{l.summary_ar}</p>
                <p className="mt-1 text-[var(--text-secondary)]">
                  {l.action} • {new Date(l.created_at).toLocaleString("ar-EG")}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 space-y-3">
          <h3 className="font-bold">حالة الإشعارات الأخيرة ({notifs.length})</h3>
          <div className="max-h-96 overflow-y-auto space-y-2 text-xs">
            {notifs.map((n) => (
              <div key={n.id} className="flex items-center justify-between rounded-xl border border-[var(--border-color)] p-3">
                <div>
                  <p className="font-semibold">{n.title}</p>
                  <p className="text-[var(--text-secondary)]">
                    {n.type} • {new Date(n.created_at).toLocaleString("ar-EG")}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 font-semibold ${
                    n.status === "sent"
                      ? "bg-emerald-100 text-emerald-700"
                      : n.status === "failed"
                      ? "bg-red-100 text-red-700"
                      : n.status === "cancelled"
                      ? "bg-slate-200 text-slate-700"
                      : "bg-orange-100 text-orange-700"
                  }`}
                >
                  {n.status}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
