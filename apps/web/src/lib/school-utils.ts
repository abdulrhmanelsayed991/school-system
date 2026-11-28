/**
 * Formats class code according to Egyptian school stage convention:
 * - Primary & Secondary: "1/1", "2/3"
 * - Prep (isPrepSuffix = true): "1/1 ع", "2/3 ع"
 */
export function formatClassCode(
  gradeNumber: number,
  sectionNumber: number,
  isPrepSuffix: boolean
): string {
  const base = `${gradeNumber}/${sectionNumber}`;
  return isPrepSuffix ? `${base} ع` : base;
}

export function formatClassFullName(
  gradeNameAr: string,
  gradeNumber: number,
  sectionNumber: number,
  isPrepSuffix: boolean
): string {
  const code = formatClassCode(gradeNumber, sectionNumber, isPrepSuffix);
  return `${gradeNameAr} – فصل ${code}`;
}

export interface CairoDateTimeParts {
  dateStr: string; // YYYY-MM-DD
  timeStr: string; // HH:MM:SS
  hhmm: string;    // HH:MM
  dayOfWeek: number; // 0=Sun..6=Sat
  secondsSinceMidnight: number;
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function getSchoolLocalNow(
  now: Date = new Date(),
  timeZone: string = "Africa/Cairo"
): CairoDateTimeParts {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    weekday: "short",
  });
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  const hour = parts.hour === "24" ? "00" : parts.hour;
  const dateStr = `${parts.year}-${parts.month}-${parts.day}`;
  const timeStr = `${hour}:${parts.minute}:${parts.second}`;
  const hhmm = `${hour}:${parts.minute}`;
  const secondsSinceMidnight =
    Number(hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second);

  return {
    dateStr,
    timeStr,
    hhmm,
    dayOfWeek: WEEKDAY_MAP[parts.weekday] ?? now.getDay(),
    secondsSinceMidnight,
  };
}

export function timeToSeconds(hhmmss: string): number {
  const [h = "0", m = "0", s = "0"] = hhmmss.split(":");
  return Number(h) * 3600 + Number(m) * 60 + Number(s);
}

export function formatRemainingArabic(remainingSeconds: number): string {
  if (remainingSeconds <= 0) return "انتهت";
  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${hrs} س ${remMins} د`;
  }
  return mins > 0 ? `${mins} دقيقة و ${secs} ث` : `${secs} ثانية`;
}

export function formatTime12Ar(hhmmss: string): string {
  const [hRaw = "0", m = "00"] = hhmmss.split(":");
  let h = Number(hRaw);
  const suffix = h >= 12 ? "م" : "ص";
  if (h === 0) h = 12;
  else if (h > 12) h -= 12;
  return `${String(h).padStart(2, "0")}:${m} ${suffix}`;
}

/** Primary classes first (by code), prep classes (code ending with ع) after them. */
export function sortClasses<T extends { code: string }>(list: T[]): T[] {
  const prep = (c: T) => (c.code.trim().endsWith("ع") ? 1 : 0);
  return [...list].sort(
    (a, b) => prep(a) - prep(b) || a.code.localeCompare(b.code, "en", { numeric: true })
  );
}
