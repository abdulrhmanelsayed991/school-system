// Supabase Edge Function: generate-daily-reminders
// Runs periodically (e.g. every 5-15 mins or hourly) to materialize 10-min and optional 5-min
// reminders in `notifications` with unique `idempotency_key` so no reminder is ever duplicated.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

function getCairoNow(now = new Date()): { dateStr: string; dow: number; isoOffset: string } {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    timeZoneName: "longOffset",
  });
  const parts = fmt.formatToParts(now);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const dateStr = `${map.year}-${map.month}-${map.day}`;
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  // timeZoneName longOffset returns e.g. "GMT+02:00" or "GMT+03:00"
  const tzOffsetRaw = (map.timeZoneName || "GMT+02:00").replace("GMT", "");
  const isoOffset = tzOffsetRaw.includes(":") ? tzOffsetRaw : "+02:00";
  return { dateStr, dow: weekdayMap[map.weekday] ?? now.getDay(), isoOffset };
}

Deno.serve(async (req) => {
  if (req.method !== "POST" && req.method !== "GET") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const { dateStr, dow, isoOffset } = getCairoNow();

  // 1. Check school settings & holidays
  const { data: settings } = await supabase
    .from("school_settings")
    .select("timezone, reminder_10_min_enabled")
    .eq("id", 1)
    .single();

  if (settings && !settings.reminder_10_min_enabled) {
    return Response.json({ skipped: true, reason: "reminders_disabled" });
  }

  const { data: blockingHolidays } = await supabase
    .from("holidays")
    .select("id")
    .eq("blocks_classes", true)
    .lte("event_date", dateStr)
    .or(`end_date.is.null,end_date.gte.${dateStr}`);

  if (blockingHolidays && blockingHolidays.length > 0) {
    return Response.json({ skipped: true, reason: "holiday", date: dateStr });
  }

  // 2. Get published timetable version
  const { data: pubVersion } = await supabase
    .from("timetable_versions")
    .select("id")
    .eq("status", "published")
    .maybeSingle();

  if (!pubVersion) {
    return Response.json({ skipped: true, reason: "no_published_timetable" });
  }

  // 3. Get today's school_day
  const { data: schoolDay } = await supabase
    .from("school_days")
    .select("id, is_school_day")
    .eq("day_of_week", dow)
    .maybeSingle();

  if (!schoolDay || !schoolDay.is_school_day) {
    return Response.json({ skipped: true, reason: "non_school_day", dow });
  }

  // 4. Load today's entries + substitute overrides + teacher preferences
  const { data: entries, error: entriesErr } = await supabase
    .from("timetable_entries")
    .select(`
      id, is_cancelled, teacher_id,
      period:periods(id, period_number, name_ar, start_time, is_break),
      subject:subjects(name_ar),
      class:classes(code, grade:grades(name_ar, stage:educational_stages(name_ar)))
    `)
    .eq("version_id", pubVersion.id)
    .eq("school_day_id", schoolDay.id)
    .eq("is_cancelled", false);

  if (entriesErr) {
    return Response.json({ error: entriesErr.message }, { status: 500 });
  }

  const { data: subs } = await supabase
    .from("substitute_assignments")
    .select("timetable_entry_id, substitute_teacher_id")
    .eq("assignment_date", dateStr)
    .eq("status", "assigned");

  const subByEntry = new Map((subs ?? []).map((s) => [s.timetable_entry_id, s.substitute_teacher_id]));

  const { data: absences } = await supabase
    .from("teacher_absences")
    .select("teacher_id")
    .eq("status", "active")
    .lte("absence_date", dateStr)
    .gte("end_date", dateStr);

  const absentTeacherIds = new Set((absences ?? []).map((a) => a.teacher_id));

  const { data: teachers } = await supabase
    .from("teachers")
    .select("id, profile_id, is_active")
    .eq("is_active", true);

  const profileByTeacher = new Map((teachers ?? []).map((t) => [t.id, t.profile_id]));

  const { data: prefs } = await supabase
    .from("notification_preferences")
    .select("profile_id, remind_10_min, remind_5_min");

  const prefsByProfile = new Map((prefs ?? []).map((p) => [p.profile_id, p]));

  const rowsToInsert: Record<string, unknown>[] = [];
  const nowMs = Date.now();

  for (const entry of entries ?? []) {
    const period = Array.isArray(entry.period) ? entry.period[0] : entry.period;
    if (!period || period.is_break) continue;

    // Determine effective teacher (substitute if assigned; skip if original absent without sub)
    let effectiveTeacherId = subByEntry.get(entry.id) ?? entry.teacher_id;
    if (!subByEntry.has(entry.id) && absentTeacherIds.has(entry.teacher_id)) {
      continue;
    }

    const profileId = profileByTeacher.get(effectiveTeacherId);
    if (!profileId) continue;

    const pref = prefsByProfile.get(profileId) ?? { remind_10_min: true, remind_5_min: false };
    const startIso = `${dateStr}T${period.start_time}${isoOffset}`;
    const startMs = new Date(startIso).getTime();
    if (Number.isNaN(startMs)) continue;

    const subject = Array.isArray(entry.subject) ? entry.subject[0] : entry.subject;
    const cls = Array.isArray(entry.class) ? entry.class[0] : entry.class;
    const grade = cls && (Array.isArray(cls.grade) ? cls.grade[0] : cls.grade);
    const stage = grade && (Array.isArray(grade.stage) ? grade.stage[0] : grade.stage);

    const offsets: { mins: number; type: "reminder_10m" | "reminder_5m"; enabled: boolean }[] = [
      { mins: 10, type: "reminder_10m", enabled: pref.remind_10_min },
      { mins: 5, type: "reminder_5m", enabled: pref.remind_5_min },
    ];

    for (const off of offsets) {
      if (!off.enabled) continue;
      const fireMs = startMs - off.mins * 60 * 1000;
      if (fireMs < nowMs - 2 * 60 * 1000) continue; // already passed

      const startHHMM = String(period.start_time).slice(0, 5);
      rowsToInsert.push({
        recipient_profile_id: profileId,
        type: off.type,
        title: `تنبيه: موعد الحصة اقترب (بعد ${off.mins} دقائق)`,
        body: [
          `لديك حصة ${subject?.name_ar ?? ""} ستبدأ الساعة ${startHHMM}.`,
          `المرحلة: ${stage?.name_ar ?? ""} | الصف: ${grade?.name_ar ?? ""} | الفصل: ${cls?.code ?? ""}`,
          `رقم الحصة: ${period.name_ar} — برجاء الاستعداد للحصة.`,
        ].join("\n"),
        data: {
          entry_id: entry.id,
          date: dateStr,
          offset_minutes: off.mins,
          class_code: cls?.code ?? "",
          subject_name: subject?.name_ar ?? "",
        },
        idempotency_key: `reminder:${entry.id}:${dateStr}:${off.mins}:${profileId}`,
        scheduled_for: new Date(fireMs).toISOString(),
        status: "pending",
        related_entry_id: entry.id,
        related_date: dateStr,
      });
    }
  }

  if (rowsToInsert.length > 0) {
    const { error: upsertErr } = await supabase
      .from("notifications")
      .upsert(rowsToInsert, { onConflict: "idempotency_key", ignoreDuplicates: true });

    if (upsertErr) {
      return Response.json({ error: upsertErr.message }, { status: 500 });
    }
  }

  return Response.json({
    ok: true,
    date: dateStr,
    scheduled_candidates: rowsToInsert.length,
  });
});
