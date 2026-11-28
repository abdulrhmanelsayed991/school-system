"use client";

import React, { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function TeacherLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const supabase = createClient();
      const { error: err } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (err) {
        setError("البريد الإلكتروني أو كلمة المرور غير صحيحة.");
        return;
      }
      const res = await fetch("/api/teacher-app/schedule");
      if (!res.ok) {
        await supabase.auth.signOut();
        setError("هذا الحساب غير مفعل كمدرس.");
        return;
      }
      window.location.href = "/teacher";
    } catch {
      setError("حدث خطأ، حاول مرة أخرى.");
    } finally {
      setLoading(false);
    }
  };

  const input: React.CSSProperties = {
    width: "100%", padding: "12px 14px", borderRadius: 12, border: "1px solid #cbd5e1",
    fontSize: 16, direction: "ltr", background: "#fff", color: "#0f172a", boxSizing: "border-box",
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, background: "#1d4ed8" }}>
      <form onSubmit={submit} style={{ width: "100%", maxWidth: 380, background: "#fff", borderRadius: 20, padding: 24 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/teacher/logo.svg" alt="شعار المدرسة" style={{ width: 96, height: 96, borderRadius: 24, display: "block", margin: "0 auto 12px" }} />
        <div style={{ textAlign: "center", fontSize: 14, fontWeight: 700, color: "#1e3a8a" }}>مدرسة عزبة اليمن للتعليم الأساسي</div>
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: "8px 0 0", textAlign: "center" }}>جدولي</h1>
        <p style={{ fontSize: 13, color: "#64748b", textAlign: "center", margin: "6px 0 18px" }}>
          تسجيل دخول المدرس لمتابعة الحصص والجدول الأسبوعي
        </p>
        {error && (
          <div style={{ background: "#fef2f2", color: "#b91c1c", padding: 10, borderRadius: 10, fontSize: 13, marginBottom: 12 }}>
            {error}
          </div>
        )}
        <label style={{ fontSize: 13, fontWeight: 600 }}>البريد الإلكتروني</label>
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@school.com" style={{ ...input, margin: "6px 0 14px" }} />
        <label style={{ fontSize: 13, fontWeight: 600 }}>كلمة المرور</label>
        <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} style={{ ...input, margin: "6px 0 18px" }} />
        <button type="submit" disabled={loading} style={{ width: "100%", padding: 14, borderRadius: 12, border: 0, background: "#1d4ed8", color: "#fff", fontSize: 16, fontWeight: 700 }}>
          {loading ? "جاري الدخول..." : "تسجيل الدخول"}
        </button>
      </form>
    </div>
  );
}
