import * as XLSX from "xlsx";

export interface TeacherImportRow {
  rowNumber: number;
  full_name: string;
  email: string;
  phone: string;
  weekly_quota: number;
  max_daily_periods: number;
  subjects_raw: string;
  errors: string[];
}

export function parseTeachersExcel(
  buffer: ArrayBuffer,
  existingEmails: Set<string>
): TeacherImportRow[] {
  const wb = XLSX.read(buffer, { type: "array" });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return [];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheetName], {
    defval: "",
  });

  const seenEmails = new Set<string>();
  return rows.map((raw, idx) => {
    const fullName = String(
      raw["الاسم الكامل"] ?? raw["الاسم"] ?? raw["full_name"] ?? raw["name"] ?? ""
    ).trim();
    const email = String(
      raw["البريد الإلكتروني"] ?? raw["البريد"] ?? raw["email"] ?? ""
    )
      .trim()
      .toLowerCase();
    const phone = String(raw["رقم الهاتف"] ?? raw["الهاتف"] ?? raw["phone"] ?? "").trim();
    const quotaRaw = Number(
      raw["عدد الحصص الأسبوعي"] ?? raw["النصاب الأسبوعي"] ?? raw["النصاب"] ?? raw["weekly_quota"] ?? 18
    );
    const maxDailyRaw = Number(
      raw["الحد اليومي"] ?? raw["max_daily_periods"] ?? 6
    );
    const subjectsRaw = String(raw["المواد"] ?? raw["subjects"] ?? "").trim();

    const errors: string[] = [];
    if (fullName.length < 2) errors.push("الاسم الكامل مفقود أو قصير جدًا");
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.push("البريد الإلكتروني غير صالح");
    } else {
      if (existingEmails.has(email)) errors.push("البريد مسجل بالفعل في النظام");
      if (seenEmails.has(email)) errors.push("البريد مكرر داخل ملف Excel");
      seenEmails.add(email);
    }
    if (Number.isNaN(quotaRaw) || quotaRaw < 0 || quotaRaw > 48) {
      errors.push("عدد الحصص الأسبوعي يجب أن يكون بين 0 و 48");
    }

    return {
      rowNumber: idx + 2,
      full_name: fullName,
      email,
      phone,
      weekly_quota: Number.isNaN(quotaRaw) ? 18 : quotaRaw,
      max_daily_periods: Number.isNaN(maxDailyRaw) ? 6 : maxDailyRaw,
      subjects_raw: subjectsRaw,
      errors,
    };
  });
}

export function exportRowsToExcel(
  filename: string,
  sheetName: string,
  rows: Record<string, string | number | boolean | null>[]
) {
  const ws = XLSX.utils.json_to_sheet(rows);
  if (!ws["!views"]) ws["!views"] = [{ rightToLeft: true }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
}
