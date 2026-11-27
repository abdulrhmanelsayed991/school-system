"use client";

import React, { useState } from "react";
import { Send, Sparkles } from "lucide-react";

const SAMPLE_PROMPTS = [
  "اعرض المدرسين المتاحين يوم الأحد الحصة الرابعة",
  "ما الفصول التي لم يكتمل جدولها؟",
  "اعرض المدرسين الذين لديهم أقل عدد حصص",
  "ما الحصص التي تبدأ خلال عشر دقائق؟",
  "اعرض جميع التغييرات التي تمت اليوم",
  "اقترح حلًا لتعارض الجدول",
];

interface ChatTurn {
  role: "admin" | "assistant";
  text: string;
  rows?: Record<string, string | number>[];
  requiresConfirmation?: boolean;
}

export default function AssistantPage() {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      role: "assistant",
      text: "مرحبًا سيادة المدير. اسألني بالعربية عن أي بيانات فعلية في المدرسة (الجداول، المدرسين المتاحين، الفصول غير المكتملة، أو تعديلات اليوم).",
    },
  ]);

  const ask = async (q: string) => {
    const clean = q.trim();
    if (!clean || loading) return;
    setTurns((prev) => [...prev, { role: "admin", text: clean }]);
    setQuestion("");
    setLoading(true);
    try {
      const res = await fetch("/api/ai-assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: clean }),
      });
      const data = await res.json();
      setTurns((prev) => [
        ...prev,
        {
          role: "assistant",
          text: data.answer ?? data.error ?? "تعذر تنفيذ الاستعلام",
          rows: data.rows ?? [],
          requiresConfirmation: data.requires_confirmation,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="flex items-center gap-2 text-2xl font-bold">
          <Sparkles className="h-6 w-6 text-blue-600" />
          المساعد الذكي للمدير
        </h2>
        <p className="text-sm text-[var(--text-secondary)]">
          جميع الإجابات مستخرجة مباشرة من قاعدة البيانات الفعلية، ولا تُنفذ أي تعديلات دون تأكيدك.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {SAMPLE_PROMPTS.map((p) => (
          <button
            key={p}
            onClick={() => ask(p)}
            className="rounded-full border border-[var(--border-color)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium hover:border-blue-500 hover:text-blue-600"
          >
            {p}
          </button>
        ))}
      </div>

      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 space-y-4">
        <div className="max-h-[460px] space-y-4 overflow-y-auto">
          {turns.map((t, idx) => (
            <div
              key={idx}
              className={`rounded-2xl p-4 text-sm ${
                t.role === "admin"
                  ? "mr-auto max-w-xl bg-blue-600 text-white"
                  : "ml-auto max-w-3xl border border-[var(--border-color)] bg-[var(--bg-page)]"
              }`}
            >
              <p className="font-medium">{t.text}</p>
              {t.rows && t.rows.length > 0 && (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-color)]">
                        {Object.keys(t.rows[0]).map((col) => (
                          <th key={col} className="p-2">{col}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {t.rows.map((row, ri) => (
                        <tr key={ri} className="border-b border-[var(--border-color)]">
                          {Object.values(row).map((val, vi) => (
                            <td key={vi} className="p-2">{String(val)}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {t.requiresConfirmation && (
                <p className="mt-2 text-xs text-orange-600 font-semibold">
                  ملاحظة أمنية: هذا اقتراح فقط ولن يُطبّق تلقائيًا قبل مراجعتك وتأكيدك من صفحة الجدول.
                </p>
              )}
            </div>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(question);
          }}
          className="flex gap-2 border-t border-[var(--border-color)] pt-3"
        >
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="اكتب سؤالك بالعربية هنا..."
            className="flex-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-4 py-2.5 text-sm outline-none focus:border-blue-600"
          />
          <button
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            {loading ? "جاري البحث..." : "إرسال"}
          </button>
        </form>
      </div>
    </div>
  );
}
