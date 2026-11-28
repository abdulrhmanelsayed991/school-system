"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Building2,
  BookOpen,
  Users,
  CalendarDays,
  CalendarRange,
  UserCheck,
  FileSpreadsheet,
  Bell,
  Settings,
  Sparkles,
  Search,
  Moon,
  Sun,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const NAV_ITEMS = [
  { href: "/", label: "لوحة القيادة والحصص المباشرة", icon: LayoutDashboard },
  { href: "/structure", label: "المراحل والصفوف والفصول", icon: Building2 },
  { href: "/subjects", label: "المواد الدراسية", icon: BookOpen },
  { href: "/teachers", label: "المدرسين واستيراد Excel", icon: Users },
  { href: "/timetable", label: "الجدول الذكي والمحرر", icon: CalendarRange },
  { href: "/absences", label: "الغياب والبدلاء والإجازات", icon: UserCheck },
  { href: "/calendar", label: "التقويم المدرسي", icon: CalendarDays },
  { href: "/reports", label: "التقارير والطباعة وPDF", icon: FileSpreadsheet },
  { href: "/audit", label: "الإشعارات وسجل التعديلات", icon: Bell },
  { href: "/assistant", label: "المساعد الذكي", icon: Sparkles },
  { href: "/settings", label: "إعدادات المدرسة والمواعيد", icon: Settings },
];

interface SearchResult {
  type: string;
  label: string;
  href: string;
}

export default function AdminShell({
  schoolName = "المدرسة الذكية النموذجية",
  adminName = "مدير المدرسة",
  children,
}: {
  schoolName?: string;
  adminName?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [darkMode, setDarkMode] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);

  useEffect(() => {
    const saved = localStorage.getItem("school_dark_mode") === "1";
    setDarkMode(saved);
    document.documentElement.classList.toggle("dark", saved);
  }, []);

  const toggleDarkMode = () => {
    const next = !darkMode;
    setDarkMode(next);
    localStorage.setItem("school_dark_mode", next ? "1" : "0");
    document.documentElement.classList.toggle("dark", next);
  };

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const supabase = createClient();
        const [{ data: teachers }, { data: classes }, { data: subjects }, { data: grades }] =
          await Promise.all([
            supabase
              .from("teachers")
              .select("id, full_name")
              .ilike("full_name", `%${q}%`)
              .limit(4),
            supabase
              .from("classes")
              .select("id, full_name, code")
              .or(`code.ilike.%${q}%,full_name.ilike.%${q}%`)
              .limit(4),
            supabase
              .from("subjects")
              .select("id, name_ar")
              .ilike("name_ar", `%${q}%`)
              .limit(4),
            supabase
              .from("grades")
              .select("id, name_ar")
              .ilike("name_ar", `%${q}%`)
              .limit(3),
          ]);

        const out: SearchResult[] = [
          ...(teachers ?? []).map((t) => ({
            type: "مدرس",
            label: t.full_name,
            href: `/teachers?q=${encodeURIComponent(t.full_name)}`,
          })),
          ...(classes ?? []).map((c) => ({
            type: "فصل",
            label: c.full_name,
            href: `/structure?q=${encodeURIComponent(c.code)}`,
          })),
          ...(subjects ?? []).map((s) => ({
            type: "مادة",
            label: s.name_ar,
            href: `/subjects?q=${encodeURIComponent(s.name_ar)}`,
          })),
          ...(grades ?? []).map((g) => ({
            type: "صف",
            label: g.name_ar,
            href: `/structure`,
          })),
        ];
        setSearchResults(out);
      } catch {
        setSearchResults([]);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleLogout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  };

  return (
    <div className="flex min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      {/* Mobile drawer backdrop */}
      {mobileOpen && (
        <button
          aria-label="إغلاق القائمة"
          onClick={() => setMobileOpen(false)}
          className="no-print fixed inset-0 z-30 bg-black/50 lg:hidden"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`no-print fixed inset-y-0 right-0 z-40 flex w-72 transform flex-col bg-[#0F172A] text-white transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <h1 className="text-base font-bold text-white">{schoolName}</h1>
            <p className="text-xs text-blue-300">نظام الإدارة والجدول الذكي</p>
          </div>
          <button
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1 text-slate-300 hover:bg-slate-800 lg:hidden"
            aria-label="إغلاق القائمة"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                  active
                    ? "bg-blue-600 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto border-t border-slate-800 p-4">
          <div className="mb-3 flex items-center justify-between text-xs text-slate-300">
            <span>مرحبًا، {adminName}</span>
            <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-emerald-300">
              مدير
            </span>
          </div>
          <button
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-800 px-3 py-2 text-sm text-red-300 transition hover:bg-red-950/60"
          >
            <LogOut className="h-4 w-4" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar */}
        <header className="no-print sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[var(--border-color)] bg-[var(--bg-card)] px-4 py-3 shadow-xs lg:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="shrink-0 rounded-lg border border-[var(--border-color)] p-2 lg:hidden"
              aria-label="فتح القائمة"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="relative min-w-0 flex-1 sm:w-80 sm:flex-none">
              <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث شامل (مدرس، فصل، مادة، صف)..."
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] py-2 pr-9 pl-3 text-sm outline-none focus:border-blue-500"
              />
              {searchResults.length > 0 && (
                <div className="absolute right-0 left-0 top-11 z-50 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-2 shadow-lg">
                  {searchResults.map((r, idx) => (
                    <Link
                      key={idx}
                      href={r.href}
                      onClick={() => {
                        setSearchQuery("");
                        setSearchResults([]);
                      }}
                      className="flex items-center justify-between rounded-lg px-3 py-2 text-sm hover:bg-[var(--primary-soft)]"
                    >
                      <span>{r.label}</span>
                      <span className="rounded bg-blue-100 px-2 py-0.5 text-xs text-blue-700">
                        {r.type}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={toggleDarkMode}
              title={darkMode ? "الوضع النهاري" : "الوضع الليلي"}
              className="flex items-center gap-1.5 rounded-xl border border-[var(--border-color)] px-3 py-2 text-xs font-medium hover:bg-[var(--primary-soft)]"
            >
              {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
              <span className="hidden sm:inline">{darkMode ? "نهاري" : "ليلي"}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
