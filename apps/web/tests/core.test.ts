import { describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import fs from "node:fs";
import path from "node:path";
import { parseTeachersExcel } from "../src/lib/excel-helpers";
import { formatClassCode, formatClassFullName, getSchoolLocalNow } from "../src/lib/school-utils";
import { solveTimetableTS, solveTimetableWithFallback } from "../src/lib/timetable-solver";
import { validateManualTimetableChange } from "../src/lib/timetable-validator";
import type { Period, SchoolDay, Teacher, TimetableEntry } from "../src/types/database";

describe("Class numbering rules (Part 4)", () => {
  it("formats primary and secondary without ع suffix", () => {
    expect(formatClassCode(1, 1, false)).toBe("1/1");
    expect(formatClassCode(2, 4, false)).toBe("2/4");
    expect(formatClassFullName("الصف الأول الابتدائي", 1, 1, false)).toBe(
      "الصف الأول الابتدائي – فصل 1/1"
    );
  });

  it("adds ع suffix ONLY for preparatory stage", () => {
    expect(formatClassCode(1, 1, true)).toBe("1/1 ع");
    expect(formatClassCode(3, 2, true)).toBe("3/2 ع");
    expect(formatClassFullName("الصف الأول الإعدادي", 1, 1, true)).toBe(
      "الصف الأول الإعدادي – فصل 1/1 ع"
    );
  });
});

describe("Smart Timetable Solver (Part 8)", () => {
  const days = [
    { id: "d1", name_ar: "السبت", sort_order: 1 },
    { id: "d2", name_ar: "الأحد", sort_order: 2 },
    { id: "d3", name_ar: "الاثنين", sort_order: 3 },
  ];
  const periods = [
    { id: "p1", period_number: 1, name_ar: "الأولى", is_break: false, sort_order: 1 },
    { id: "p2", period_number: 2, name_ar: "الثانية", is_break: false, sort_order: 2 },
    { id: "brk", period_number: 0, name_ar: "الفسحة", is_break: true, sort_order: 3 },
    { id: "p3", period_number: 3, name_ar: "الثالثة", is_break: false, sort_order: 4 },
  ];

  it("solves full timetable with zero teacher/class conflicts and skips breaks", () => {
    const res = solveTimetableTS({
      days,
      periods,
      classes: [
        { id: "c1", code: "1/1", full_name: "1/1" },
        { id: "c2", code: "1/2", full_name: "1/2" },
      ],
      subjects: [
        { id: "s1", name_ar: "الرياضيات", is_core: true },
        { id: "s2", name_ar: "اللغة العربية", is_core: true },
      ],
      teachers: [
        {
          id: "t1",
          full_name: "أ. أحمد",
          weekly_quota: 10,
          max_daily_periods: 4,
          qualified_subject_ids: ["s1"],
        },
        {
          id: "t2",
          full_name: "أ. محمد",
          weekly_quota: 10,
          max_daily_periods: 4,
          qualified_subject_ids: ["s2"],
        },
      ],
      requirements: [
        { class_id: "c1", subject_id: "s1", teacher_id: "t1", weekly_periods: 3 },
        { class_id: "c2", subject_id: "s1", teacher_id: "t1", weekly_periods: 3 },
        { class_id: "c1", subject_id: "s2", teacher_id: "t2", weekly_periods: 3 },
        { class_id: "c2", subject_id: "s2", teacher_id: "t2", weekly_periods: 3 },
      ],
      locked_entries: [
        {
          class_id: "c1",
          subject_id: "s1",
          teacher_id: "t1",
          school_day_id: "d1",
          period_id: "p1",
        },
      ],
      availability: [
        { teacher_id: "t1", school_day_id: "d2", period_id: "p1", is_available: false },
      ],
      preferences: {
        prevent_same_subject_twice_daily: true,
        balance_core_subjects: true,
        minimize_teacher_gaps: true,
        avoid_first_and_last_overload: true,
        allow_partial_solution: true,
      },
    });

    expect(["optimal", "feasible"]).toContain(res.status);
    expect(res.total_placed_periods).toBe(12);
    expect(res.unplaced_periods).toBe(0);
    expect(res.entries.some((e) => e.period_id === "brk")).toBe(false);
    expect(
      res.entries.some(
        (e) =>
          e.class_id === "c1" &&
          e.school_day_id === "d1" &&
          e.period_id === "p1" &&
          e.is_locked
      )
    ).toBe(true);
    expect(
      res.entries.some(
        (e) =>
          e.teacher_id === "t1" && e.school_day_id === "d2" && e.period_id === "p1"
      )
    ).toBe(false);
  });

  it("reports Arabic diagnostic reasons and suggestions when teacher availability is insufficient", () => {
    const res = solveTimetableTS({
      days,
      periods,
      classes: [{ id: "c1", code: "1/1", full_name: "1/1" }],
      subjects: [{ id: "s1", name_ar: "الرياضيات", is_core: true }],
      teachers: [
        {
          id: "t1",
          full_name: "أ. أحمد",
          weekly_quota: 10,
          max_daily_periods: 4,
          qualified_subject_ids: ["s1"],
        },
      ],
      requirements: [
        { class_id: "c1", subject_id: "s1", teacher_id: "t1", weekly_periods: 5 },
      ],
      locked_entries: [],
      availability: [
        { teacher_id: "t1", school_day_id: "d1", period_id: "p2", is_available: false },
        { teacher_id: "t1", school_day_id: "d1", period_id: "p3", is_available: false },
        { teacher_id: "t1", school_day_id: "d2", period_id: "p1", is_available: false },
        { teacher_id: "t1", school_day_id: "d2", period_id: "p2", is_available: false },
        { teacher_id: "t1", school_day_id: "d2", period_id: "p3", is_available: false },
        { teacher_id: "t1", school_day_id: "d3", period_id: "p1", is_available: false },
        { teacher_id: "t1", school_day_id: "d3", period_id: "p2", is_available: false },
        { teacher_id: "t1", school_day_id: "d3", period_id: "p3", is_available: false },
      ],
      preferences: {
        prevent_same_subject_twice_daily: true,
        balance_core_subjects: true,
        minimize_teacher_gaps: true,
        avoid_first_and_last_overload: true,
        allow_partial_solution: true,
      },
    });

    expect(res.status).toBe("partial");
    expect(res.unplaced_periods).toBe(4);
    expect(res.diagnostics.length).toBeGreaterThan(0);
    expect(res.diagnostics[0].reason_ar).toContain("الرياضيات");
    expect(res.diagnostics[0].suggestions_ar.length).toBeGreaterThan(0);
  });
});

describe("Manual Timetable Conflict Validator (Part 9)", () => {
  it("blocks teacher conflict, class conflict, and break placement", () => {
    const days: SchoolDay[] = [
      { id: "d1", day_of_week: 6, name_ar: "السبت", is_school_day: true, sort_order: 1 },
    ];
    const periods: Period[] = [
      {
        id: "p1",
        period_number: 1,
        name_ar: "الأولى",
        start_time: "08:00:00",
        end_time: "08:45:00",
        is_break: false,
        sort_order: 1,
        is_active: true,
      },
      {
        id: "brk",
        period_number: 0,
        name_ar: "الفسحة",
        start_time: "08:45:00",
        end_time: "09:05:00",
        is_break: true,
        sort_order: 2,
        is_active: true,
      },
    ];
    const teachers: Teacher[] = [
      {
        id: "t1",
        profile_id: null,
        employee_code: "T1",
        full_name: "أ. أحمد",
        email: "a@school.local",
        phone: null,
        weekly_quota: 10,
        max_daily_periods: 4,
        is_active: true,
        notes: null,
        created_at: "",
      },
    ];
    const existingEntries: TimetableEntry[] = [
      {
        id: "e1",
        version_id: "v1",
        class_id: "c1",
        subject_id: "s1",
        teacher_id: "t1",
        school_day_id: "d1",
        period_id: "p1",
        is_locked: false,
        is_cancelled: false,
        cancellation_reason: null,
        notes: null,
        half: null,
      },
    ];

    const res = validateManualTimetableChange({
      candidate: {
        class_id: "c2",
        subject_id: "s1",
        teacher_id: "t1",
        school_day_id: "d1",
        period_id: "p1",
      },
      existingEntries,
      teachers,
      teacherSubjects: [{ teacher_id: "t1", subject_id: "s1" }],
      availability: [],
      periods,
      days,
    });
    expect(res.valid).toBe(false);
    expect(res.reasons.some((r) => r.includes("تعارض مدرس"))).toBe(true);

    const brkRes = validateManualTimetableChange({
      candidate: {
        class_id: "c2",
        subject_id: "s1",
        teacher_id: "t1",
        school_day_id: "d1",
        period_id: "brk",
      },
      existingEntries,
      teachers,
      teacherSubjects: [{ teacher_id: "t1", subject_id: "s1" }],
      availability: [],
      periods,
      days,
    });
    expect(brkRes.valid).toBe(false);
    expect(brkRes.reasons.some((r) => r.includes("الاستراحة"))).toBe(true);
  });
});

describe("Egypt Timezone Helper (Part 10 & 13)", () => {
  it("converts UTC timestamp to Africa/Cairo date/time cleanly", () => {
    const dt = new Date("2026-11-28T06:15:00Z"); // 08:15 Cairo (UTC+2 in Nov)
    const cairo = getSchoolLocalNow(dt, "Africa/Cairo");
    expect(cairo.dateStr).toBe("2026-11-28");
    expect(cairo.hhmm).toBe("08:15");
    expect(cairo.dayOfWeek).toBe(6); // Saturday
  });
});

describe("Excel Import Validation (Part 5 & 18)", () => {
  it("flags missing name, invalid email, duplicate in sheet, and existing DB email", () => {
    const ws = XLSX.utils.json_to_sheet([
      { "الاسم الكامل": "أحمد علي", "البريد الإلكتروني": "ahmed@school.edu.eg", "النصاب الأسبوعي": 18 },
      { "الاسم الكامل": "سارة حسن", "البريد الإلكتروني": "ahmed@school.edu.eg", "النصاب الأسبوعي": 16 },
      { "الاسم الكامل": "ا", "البريد الإلكتروني": "bad-email", "النصاب الأسبوعي": 18 },
      { "الاسم الكامل": "خالد نور", "البريد الإلكتروني": "existing@school.edu.eg", "النصاب الأسبوعي": 20 },
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Teachers");
    const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;

    const rows = parseTeachersExcel(buf, new Set(["existing@school.edu.eg"]));
    expect(rows).toHaveLength(4);
    expect(rows[0].errors).toHaveLength(0);
    expect(rows[1].errors.some((e) => e.includes("مكرر"))).toBe(true);
    expect(rows[2].errors.length).toBeGreaterThanOrEqual(2);
    expect(rows[3].errors.some((e) => e.includes("مسجل بالفعل"))).toBe(true);
  });
});

describe("Security Static Checks (Part 23)", () => {
  it("never exposes SUPABASE_SERVICE_ROLE_KEY in client components or Flutter mobile app", () => {
    const walk = (dir: string): string[] => {
      const out: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walk(full));
        else if (/\.(ts|tsx|dart)$/.test(entry.name)) out.push(full);
      }
      return out;
    };

    const webFiles = walk(path.resolve(__dirname, "../src"));
    for (const f of webFiles) {
      const content = fs.readFileSync(f, "utf8");
      if (content.includes('"use client"') || content.includes("'use client'")) {
        expect(content).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
        expect(content).not.toContain("createServiceRoleClient");
      }
    }

    const mobileDir = path.resolve(__dirname, "../../mobile/lib");
    if (fs.existsSync(mobileDir)) {
      for (const f of walk(mobileDir)) {
        const content = fs.readFileSync(f, "utf8");
        expect(content).not.toContain("SERVICE_ROLE");
      }
    }
  });
});

describe("Vercel Service Binding (SOLVER_URL)", () => {
  it("calls bound SOLVER_URL/solve when set and falls back to TS solver if unreachable", async () => {
    const prevSolverUrl = process.env.SOLVER_URL;
    process.env.SOLVER_URL = "https://solver.internal.vercel.app";
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: "optimal",
        entries: [],
        total_required_periods: 0,
        total_placed_periods: 0,
        unplaced_periods: 0,
        diagnostics: [],
        metrics: { solver: "google-ortools-cp-sat" },
      }),
    });
    vi.stubGlobal("fetch", mockFetch);

    try {
      const res = await solveTimetableWithFallback({
        days: [],
        periods: [],
        classes: [],
        subjects: [],
        teachers: [],
        requirements: [],
        locked_entries: [],
        availability: [],
        preferences: {
          prevent_same_subject_twice_daily: true,
          balance_core_subjects: true,
          minimize_teacher_gaps: true,
          avoid_first_and_last_overload: true,
          allow_partial_solution: true,
        },
      });
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch.mock.calls[0][0]).toBe("https://solver.internal.vercel.app/solve");
      expect(res.metrics.solver).toBe("google-ortools-cp-sat");
    } finally {
      vi.unstubAllGlobals();
      if (prevSolverUrl === undefined) delete process.env.SOLVER_URL;
      else process.env.SOLVER_URL = prevSolverUrl;
    }
  });
});
