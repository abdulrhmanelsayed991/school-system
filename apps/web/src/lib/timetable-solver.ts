export interface SolverDay {
  id: string;
  name_ar: string;
  sort_order: number;
}

export interface SolverPeriod {
  id: string;
  period_number: number;
  name_ar: string;
  is_break: boolean;
  sort_order: number;
}

export interface SolverClass {
  id: string;
  code: string;
  full_name: string;
}

export interface SolverSubject {
  id: string;
  name_ar: string;
  is_core: boolean;
}

export interface SolverTeacher {
  id: string;
  full_name: string;
  weekly_quota: number;
  max_daily_periods: number;
  qualified_subject_ids: string[];
}

export interface SolverRequirement {
  class_id: string;
  subject_id: string;
  teacher_id: string;
  weekly_periods: number;
}

export interface SolverLockedEntry {
  class_id: string;
  subject_id: string;
  teacher_id: string;
  school_day_id: string;
  period_id: string;
}

export interface SolverAvailabilitySlot {
  teacher_id: string;
  school_day_id: string;
  period_id: string;
  is_available: boolean;
}

export interface SolverPreferences {
  prevent_same_subject_twice_daily: boolean;
  balance_core_subjects: boolean;
  minimize_teacher_gaps: boolean;
  avoid_first_and_last_overload: boolean;
  allow_partial_solution: boolean;
  candidates_count?: number;
}

export interface SolveRequest {
  days: SolverDay[];
  periods: SolverPeriod[];
  classes: SolverClass[];
  subjects: SolverSubject[];
  teachers: SolverTeacher[];
  requirements: SolverRequirement[];
  locked_entries: SolverLockedEntry[];
  availability: SolverAvailabilitySlot[];
  preferences: SolverPreferences;
}

export interface ScheduledEntryOut {
  class_id: string;
  subject_id: string;
  teacher_id: string;
  school_day_id: string;
  period_id: string;
  is_locked: boolean;
}

export interface DiagnosticIssue {
  severity: "error" | "warning";
  class_id?: string | null;
  subject_id?: string | null;
  teacher_id?: string | null;
  unplaced_count: number;
  reason_ar: string;
  suggestions_ar: string[];
}

export interface SolveResponse {
  status: "optimal" | "feasible" | "partial" | "infeasible";
  entries: ScheduledEntryOut[];
  total_required_periods: number;
  total_placed_periods: number;
  unplaced_periods: number;
  diagnostics: DiagnosticIssue[];
  metrics: Record<string, unknown>;
}

/**
 * Tries Python OR-Tools CP-SAT microservice via Vercel service binding (SOLVER_URL)
 * or fallback SOLVER_SERVICE_URL; otherwise runs built-in TypeScript CSP + Local Search Optimizer.
 */
export async function solveTimetableWithFallback(
  req: SolveRequest
): Promise<SolveResponse> {
  const serviceUrl = (
    process.env.SOLVER_URL || process.env.SOLVER_SERVICE_URL
  )?.trim();
  if (serviceUrl) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 16000);
      const base = serviceUrl.endsWith("/") ? serviceUrl : `${serviceUrl}/`;
      const targetUrl = new URL("solve", base).toString();
      const res = await fetch(targetUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(process.env.SOLVER_API_SECRET
            ? { "x-solver-secret": process.env.SOLVER_API_SECRET }
            : {}),
        },
        body: JSON.stringify(req),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (res.ok) {
        return (await res.json()) as SolveResponse;
      }
    } catch {
      // Fallback transparently to TypeScript CSP engine
    }
  }
  return solveTimetableTS(req);
}

interface LessonTask {
  reqIndex: number;
  class_id: string;
  subject_id: string;
  teacher_id: string;
  is_core: boolean;
}

export function solveTimetableTS(req: SolveRequest): SolveResponse {
  const t0 = Date.now();
  const activeDays = [...req.days].sort((a, b) => a.sort_order - b.sort_order);
  const teachablePeriods = [...req.periods]
    .filter((p) => !p.is_break)
    .sort((a, b) => a.sort_order - b.sort_order);

  const daySet = new Set(activeDays.map((d) => d.id));
  const periodSet = new Set(teachablePeriods.map((p) => p.id));
  const classMap = new Map(req.classes.map((c) => [c.id, c]));
  const subjectMap = new Map(req.subjects.map((s) => [s.id, s]));
  const teacherMap = new Map(req.teachers.map((t) => [t.id, t]));

  const unavail = new Set<string>();
  for (const av of req.availability) {
    if (!av.is_available) {
      unavail.add(`${av.teacher_id}|${av.school_day_id}|${av.period_id}`);
    }
  }
  const isAvail = (tid: string, did: string, pid: string) =>
    !unavail.has(`${tid}|${did}|${pid}`);

  const diagnostics: DiagnosticIssue[] = [];
  const validLocked: ScheduledEntryOut[] = [];
  const baseClassSlots = new Set<string>();
  const baseTeacherSlots = new Set<string>();
  const lockedCountPerReqKey = new Map<string, number>();
  const baseTeacherTotal = new Map<string, number>();
  const baseTeacherDayTotal = new Map<string, number>();

  for (const le of req.locked_entries) {
    if (!daySet.has(le.school_day_id) || !periodSet.has(le.period_id)) {
      diagnostics.push({
        severity: "error",
        class_id: le.class_id,
        subject_id: le.subject_id,
        teacher_id: le.teacher_id,
        unplaced_count: 1,
        reason_ar: "حصة مثبتة موضوعة في يوم إجازة أو وقت استراحة.",
        suggestions_ar: ["انقل الحصة المثبتة إلى حصة دراسية فعالة."],
      });
      continue;
    }
    const cKey = `${le.class_id}|${le.school_day_id}|${le.period_id}`;
    const tKey = `${le.teacher_id}|${le.school_day_id}|${le.period_id}`;
    if (baseClassSlots.has(cKey) || baseTeacherSlots.has(tKey)) {
      diagnostics.push({
        severity: "error",
        class_id: le.class_id,
        subject_id: le.subject_id,
        teacher_id: le.teacher_id,
        unplaced_count: 1,
        reason_ar: "تعارض مباشر بين الحصص المثبتة مسبقًا في نفس التوقيت.",
        suggestions_ar: ["فك تثبيت إحدى الحصتين أو غيّر توقيتها."],
      });
      continue;
    }
    baseClassSlots.add(cKey);
    baseTeacherSlots.add(tKey);
    validLocked.push({ ...le, is_locked: true });
    const reqKey = `${le.class_id}|${le.subject_id}`;
    lockedCountPerReqKey.set(reqKey, (lockedCountPerReqKey.get(reqKey) ?? 0) + 1);
    baseTeacherTotal.set(le.teacher_id, (baseTeacherTotal.get(le.teacher_id) ?? 0) + 1);
    const tdKey = `${le.teacher_id}|${le.school_day_id}`;
    baseTeacherDayTotal.set(tdKey, (baseTeacherDayTotal.get(tdKey) ?? 0) + 1);
  }

  // Pre-flight checks
  const totalSlotsPerWeek = activeDays.length * teachablePeriods.length;
  const classReqTotals = new Map<string, number>();
  const teacherReqTotals = new Map<string, number>();
  let totalRequiredPeriods = 0;

  for (const r of req.requirements) {
    totalRequiredPeriods += r.weekly_periods;
    classReqTotals.set(r.class_id, (classReqTotals.get(r.class_id) ?? 0) + r.weekly_periods);
    teacherReqTotals.set(
      r.teacher_id,
      (teacherReqTotals.get(r.teacher_id) ?? 0) + r.weekly_periods
    );

    const t = teacherMap.get(r.teacher_id);
    const c = classMap.get(r.class_id);
    const s = subjectMap.get(r.subject_id);

    if (t && t.qualified_subject_ids.length > 0 && !t.qualified_subject_ids.includes(r.subject_id)) {
      diagnostics.push({
        severity: "error",
        class_id: r.class_id,
        subject_id: r.subject_id,
        teacher_id: r.teacher_id,
        unplaced_count: r.weekly_periods,
        reason_ar: `المدرس ${t.full_name} غير مؤهل لتدريس مادة ${s?.name_ar ?? r.subject_id}.`,
        suggestions_ar: ["أضف المادة إلى مؤهلات المدرس أو اختر مدرسًا مؤهلًا آخر."],
      });
    }

    if (t) {
      let availSlots = 0;
      for (const d of activeDays) {
        for (const p of teachablePeriods) {
          if (isAvail(t.id, d.id, p.id) && !baseTeacherSlots.has(`${t.id}|${d.id}|${p.id}`)) {
            availSlots++;
          }
        }
      }
      const needed = Math.max(
        0,
        r.weekly_periods - (lockedCountPerReqKey.get(`${r.class_id}|${r.subject_id}`) ?? 0)
      );
      if (availSlots < needed) {
        diagnostics.push({
          severity: "error",
          class_id: r.class_id,
          subject_id: r.subject_id,
          teacher_id: r.teacher_id,
          unplaced_count: needed - availSlots,
          reason_ar: `تعذر توزيع ${needed - availSlots} حصة لمادة ${s?.name_ar ?? ""} في فصل ${c?.code ?? ""} بسبب عدم كفاية أوقات توافر المدرس ${t.full_name}.`,
          suggestions_ar: [
            "زيادة الأوقات المتاحة للمدرس.",
            "اختيار مدرس مؤهل آخر للمادة.",
            "تقليل عدد الحصص أو إعادة توزيعها.",
          ],
        });
      }
    }
  }

  for (const [cid, total] of classReqTotals.entries()) {
    if (total > totalSlotsPerWeek) {
      const c = classMap.get(cid);
      diagnostics.push({
        severity: "error",
        class_id: cid,
        unplaced_count: total - totalSlotsPerWeek,
        reason_ar: `إجمالي الحصص المطلوبة للفصل ${c?.code ?? cid} (${total}) يتجاوز عدد الحصص الأسبوعية المتاحة (${totalSlotsPerWeek}).`,
        suggestions_ar: ["زيادة عدد الحصص اليومية أو أيام الدراسة أو تقليل عدد حصص المواد."],
      });
    }
  }

  for (const [tid, total] of teacherReqTotals.entries()) {
    const t = teacherMap.get(tid);
    if (t && total > t.weekly_quota) {
      diagnostics.push({
        severity: "error",
        teacher_id: tid,
        unplaced_count: total - t.weekly_quota,
        reason_ar: `إجمالي الحصص المسندة للمدرس ${t.full_name} (${total}) يتجاوز عدد حصصه الأسبوعي (${t.weekly_quota}).`,
        suggestions_ar: ["زيادة عدد حصص المدرس الأسبوعي أو إسناد بعض الفصول لمدرس آخر."],
      });
    }
  }

  // Build lesson tasks remaining after locked entries
  const baseTasks: LessonTask[] = [];
  req.requirements.forEach((r, idx) => {
    const t = teacherMap.get(r.teacher_id);
    if (t && t.qualified_subject_ids.length > 0 && !t.qualified_subject_ids.includes(r.subject_id)) {
      return;
    }
    const lockedCount = lockedCountPerReqKey.get(`${r.class_id}|${r.subject_id}`) ?? 0;
    const rem = Math.max(0, r.weekly_periods - lockedCount);
    const subj = subjectMap.get(r.subject_id);
    for (let k = 0; k < rem; k++) {
      baseTasks.push({
        reqIndex: idx,
        class_id: r.class_id,
        subject_id: r.subject_id,
        teacher_id: r.teacher_id,
        is_core: subj?.is_core ?? true,
      });
    }
  });

  const numCandidates = Math.max(1, Math.min(5, req.preferences.candidates_count ?? 3));
  let bestEntries: ScheduledEntryOut[] = [...validLocked];
  let bestUnplaced: LessonTask[] = [...baseTasks];
  let bestScore = Number.POSITIVE_INFINITY;

  for (let attempt = 0; attempt < numCandidates; attempt++) {
    const res = runSingleAttempt(
      baseTasks,
      attempt,
      activeDays,
      teachablePeriods,
      teacherMap,
      validLocked,
      baseClassSlots,
      baseTeacherSlots,
      baseTeacherTotal,
      baseTeacherDayTotal,
      isAvail,
      req.preferences
    );

    const score = res.unplaced.length * 100000 + res.penalty;
    if (score < bestScore) {
      bestScore = score;
      bestEntries = res.entries;
      bestUnplaced = res.unplaced;
      if (res.unplaced.length === 0 && res.penalty === 0) break;
    }
  }

  // Group unplaced lessons into clean diagnostics
  const unplacedByReq = new Map<string, { task: LessonTask; count: number }>();
  for (const ut of bestUnplaced) {
    const k = `${ut.class_id}|${ut.subject_id}|${ut.teacher_id}`;
    const cur = unplacedByReq.get(k);
    if (cur) cur.count++;
    else unplacedByReq.set(k, { task: ut, count: 1 });
  }

  for (const { task, count } of unplacedByReq.values()) {
    const alreadyExplained = diagnostics.some(
      (d) => d.class_id === task.class_id && d.subject_id === task.subject_id
    );
    if (!alreadyExplained) {
      const c = classMap.get(task.class_id);
      const s = subjectMap.get(task.subject_id);
      const t = teacherMap.get(task.teacher_id);
      diagnostics.push({
        severity: "error",
        class_id: task.class_id,
        subject_id: task.subject_id,
        teacher_id: task.teacher_id,
        unplaced_count: count,
        reason_ar: `تعذر توزيع ${count} حصة لمادة ${s?.name_ar ?? ""} في فصل ${c?.code ?? ""} للمدرس ${t?.full_name ?? ""} بسبب تعارض القيود أو تشبع الحصص اليومية.`,
        suggestions_ar: [
          "زيادة الأوقات المتاحة للمدرس.",
          "اختيار مدرس مؤهل آخر لبعض الفصول.",
          "تقليل الحد الأقصى للحصص أو تعديل الحصص المثبتة.",
        ],
      });
    }
  }

  const unplacedCount = bestUnplaced.length;
  let status: SolveResponse["status"] = "optimal";
  if (unplacedCount > 0 && bestEntries.length === validLocked.length) {
    status = "infeasible";
  } else if (unplacedCount > 0) {
    status = req.preferences.allow_partial_solution ? "partial" : "infeasible";
  } else if (bestScore > 0) {
    status = "feasible";
  }

  return {
    status,
    entries: status === "infeasible" && !req.preferences.allow_partial_solution ? validLocked : bestEntries,
    total_required_periods: totalRequiredPeriods,
    total_placed_periods: bestEntries.length,
    unplaced_periods: unplacedCount,
    diagnostics,
    metrics: {
      solver: "ts-csp-optimizer",
      candidates_evaluated: numCandidates,
      wall_time_seconds: Number(((Date.now() - t0) / 1000).toFixed(3)),
      soft_penalty: bestScore % 100000,
    },
  };
}

function runSingleAttempt(
  baseTasks: LessonTask[],
  seedOffset: number,
  activeDays: SolverDay[],
  teachablePeriods: SolverPeriod[],
  teacherMap: Map<string, SolverTeacher>,
  validLocked: ScheduledEntryOut[],
  baseClassSlots: Set<string>,
  baseTeacherSlots: Set<string>,
  baseTeacherTotal: Map<string, number>,
  baseTeacherDayTotal: Map<string, number>,
  isAvail: (tid: string, did: string, pid: string) => boolean,
  prefs: SolverPreferences
): { entries: ScheduledEntryOut[]; unplaced: LessonTask[]; penalty: number } {
  const entries: ScheduledEntryOut[] = [...validLocked];
  const classSlots = new Set(baseClassSlots);
  const teacherSlots = new Set(baseTeacherSlots);
  const teacherTotal = new Map(baseTeacherTotal);
  const teacherDayTotal = new Map(baseTeacherDayTotal);
  const classSubjectDayCount = new Map<string, number>();

  for (const le of validLocked) {
    const k = `${le.class_id}|${le.subject_id}|${le.school_day_id}`;
    classSubjectDayCount.set(k, (classSubjectDayCount.get(k) ?? 0) + 1);
  }

  // Deterministic pseudo-random helper for candidate diversification
  let rngState = 1337 + seedOffset * 7919;
  const nextRand = () => {
    rngState = (rngState * 1664525 + 1013904223) % 4294967296;
    return rngState / 4294967296;
  };

  // MRV ordering: teachers with fewest available slots / highest quota go first
  const availCountByTeacher = new Map<string, number>();
  for (const t of teacherMap.values()) {
    let cnt = 0;
    for (const d of activeDays) {
      for (const p of teachablePeriods) {
        if (isAvail(t.id, d.id, p.id)) cnt++;
      }
    }
    availCountByTeacher.set(t.id, cnt);
  }

  const tasks = [...baseTasks].sort((a, b) => {
    const avA = availCountByTeacher.get(a.teacher_id) ?? 99;
    const avB = availCountByTeacher.get(b.teacher_id) ?? 99;
    if (avA !== avB) return avA - avB;
    if (seedOffset > 0) return nextRand() - 0.5;
    return 0;
  });

  const canPlace = (task: LessonTask, did: string, pid: string): boolean => {
    if (!isAvail(task.teacher_id, did, pid)) return false;
    if (classSlots.has(`${task.class_id}|${did}|${pid}`)) return false;
    if (teacherSlots.has(`${task.teacher_id}|${did}|${pid}`)) return false;
    const t = teacherMap.get(task.teacher_id);
    if (t) {
      if ((teacherTotal.get(task.teacher_id) ?? 0) >= t.weekly_quota) return false;
      if ((teacherDayTotal.get(`${task.teacher_id}|${did}`) ?? 0) >= t.max_daily_periods) {
        return false;
      }
    }
    return true;
  };

  const scoreSlot = (task: LessonTask, dIdx: number, pIdx: number): number => {
    const d = activeDays[dIdx];
    const p = teachablePeriods[pIdx];
    let cost = 0;

    if (prefs.prevent_same_subject_twice_daily) {
      const sameDay = classSubjectDayCount.get(`${task.class_id}|${task.subject_id}|${d.id}`) ?? 0;
      cost += sameDay * 500;
    }

    if (prefs.balance_core_subjects && task.is_core) {
      cost += pIdx * 4;
    }

    if (prefs.avoid_first_and_last_overload && (pIdx === 0 || pIdx === teachablePeriods.length - 1)) {
      cost += 6;
    }

    if (prefs.minimize_teacher_gaps) {
      // Reward placing adjacent to another class of the same teacher on the same day
      const prevBusy =
        pIdx > 0 && teacherSlots.has(`${task.teacher_id}|${d.id}|${teachablePeriods[pIdx - 1].id}`);
      const nextBusy =
        pIdx < teachablePeriods.length - 1 &&
        teacherSlots.has(`${task.teacher_id}|${d.id}|${teachablePeriods[pIdx + 1].id}`);
      if (prevBusy || nextBusy) cost -= 12;
      else if ((teacherDayTotal.get(`${task.teacher_id}|${d.id}`) ?? 0) > 0) cost += 10;
    }

    // Encourage spreading teacher load across days
    cost += (teacherDayTotal.get(`${task.teacher_id}|${d.id}`) ?? 0) * 5;
    if (seedOffset > 0) cost += nextRand() * 3;
    return cost;
  };

  const placeTask = (task: LessonTask, did: string, pid: string) => {
    entries.push({
      class_id: task.class_id,
      subject_id: task.subject_id,
      teacher_id: task.teacher_id,
      school_day_id: did,
      period_id: pid,
      is_locked: false,
    });
    classSlots.add(`${task.class_id}|${did}|${pid}`);
    teacherSlots.add(`${task.teacher_id}|${did}|${pid}`);
    teacherTotal.set(task.teacher_id, (teacherTotal.get(task.teacher_id) ?? 0) + 1);
    teacherDayTotal.set(
      `${task.teacher_id}|${did}`,
      (teacherDayTotal.get(`${task.teacher_id}|${did}`) ?? 0) + 1
    );
    const k = `${task.class_id}|${task.subject_id}|${did}`;
    classSubjectDayCount.set(k, (classSubjectDayCount.get(k) ?? 0) + 1);
  };

  const unplaced: LessonTask[] = [];

  for (const task of tasks) {
    let bestDay: SolverDay | null = null;
    let bestPeriod: SolverPeriod | null = null;
    let minCost = Number.POSITIVE_INFINITY;

    for (let dIdx = 0; dIdx < activeDays.length; dIdx++) {
      for (let pIdx = 0; pIdx < teachablePeriods.length; pIdx++) {
        const d = activeDays[dIdx];
        const p = teachablePeriods[pIdx];
        if (!canPlace(task, d.id, p.id)) continue;
        const cost = scoreSlot(task, dIdx, pIdx);
        if (cost < minCost) {
          minCost = cost;
          bestDay = d;
          bestPeriod = p;
        }
      }
    }

    if (bestDay && bestPeriod) {
      placeTask(task, bestDay.id, bestPeriod.id);
    } else {
      // Try 1-step ejection / swap repair before declaring unplaced!
      const repaired = trySwapRepair(
        task,
        activeDays,
        teachablePeriods,
        entries,
        classSlots,
        teacherSlots,
        teacherTotal,
        teacherDayTotal,
        classSubjectDayCount,
        teacherMap,
        isAvail,
        canPlace,
        placeTask
      );
      if (!repaired) {
        unplaced.push(task);
      }
    }
  }

  // Calculate final soft penalty
  let penalty = 0;
  for (const [k, cnt] of classSubjectDayCount.entries()) {
    void k;
    if (prefs.prevent_same_subject_twice_daily && cnt > 1) {
      penalty += (cnt - 1) * 50;
    }
  }
  if (prefs.minimize_teacher_gaps) {
    for (const t of teacherMap.values()) {
      for (const d of activeDays) {
        const busyIndices: number[] = [];
        for (let pIdx = 0; pIdx < teachablePeriods.length; pIdx++) {
          if (teacherSlots.has(`${t.id}|${d.id}|${teachablePeriods[pIdx].id}`)) {
            busyIndices.push(pIdx);
          }
        }
        if (busyIndices.length >= 2) {
          const span = busyIndices[busyIndices.length - 1] - busyIndices[0] + 1;
          penalty += (span - busyIndices.length) * 8;
        }
      }
    }
  }

  return { entries, unplaced, penalty };
}

function trySwapRepair(
  task: LessonTask,
  activeDays: SolverDay[],
  teachablePeriods: SolverPeriod[],
  entries: ScheduledEntryOut[],
  classSlots: Set<string>,
  teacherSlots: Set<string>,
  teacherTotal: Map<string, number>,
  teacherDayTotal: Map<string, number>,
  classSubjectDayCount: Map<string, number>,
  teacherMap: Map<string, SolverTeacher>,
  isAvail: (tid: string, did: string, pid: string) => boolean,
  canPlace: (t: LessonTask, did: string, pid: string) => boolean,
  placeTask: (t: LessonTask, did: string, pid: string) => void
): boolean {
  const t = teacherMap.get(task.teacher_id);
  if (t && (teacherTotal.get(task.teacher_id) ?? 0) >= t.weekly_quota) {
    return false;
  }

  // Look for a slot where task's teacher is available, class has another unlocked entry E,
  // and E can move to an empty slot!
  for (const d of activeDays) {
    if (t && (teacherDayTotal.get(`${task.teacher_id}|${d.id}`) ?? 0) >= t.max_daily_periods) {
      continue;
    }
    for (const p of teachablePeriods) {
      if (!isAvail(task.teacher_id, d.id, p.id)) continue;
      if (teacherSlots.has(`${task.teacher_id}|${d.id}|${p.id}`)) continue;

      const blockerIdx = entries.findIndex(
        (e) =>
          !e.is_locked &&
          e.class_id === task.class_id &&
          e.school_day_id === d.id &&
          e.period_id === p.id
      );
      if (blockerIdx === -1) continue;

      const blocker = entries[blockerIdx];
      // Temporarily remove blocker and test if blocker fits elsewhere
      for (const d2 of activeDays) {
        for (const p2 of teachablePeriods) {
          if (d2.id === d.id && p2.id === p.id) continue;
          const blockerAsTask: LessonTask = {
            reqIndex: -1,
            class_id: blocker.class_id,
            subject_id: blocker.subject_id,
            teacher_id: blocker.teacher_id,
            is_core: false,
          };
          // Blocker's teacher stays within same weekly quota if moved
          const bTeacher = teacherMap.get(blocker.teacher_id);
          const sameDayMove = d2.id === blocker.school_day_id;
          const dayLoadOk =
            sameDayMove ||
            !bTeacher ||
            (teacherDayTotal.get(`${blocker.teacher_id}|${d2.id}`) ?? 0) <
              bTeacher.max_daily_periods;

          if (
            dayLoadOk &&
            isAvail(blocker.teacher_id, d2.id, p2.id) &&
            !classSlots.has(`${blocker.class_id}|${d2.id}|${p2.id}`) &&
            !teacherSlots.has(`${blocker.teacher_id}|${d2.id}|${p2.id}`)
          ) {
            // Execute swap
            classSlots.delete(`${blocker.class_id}|${blocker.school_day_id}|${blocker.period_id}`);
            teacherSlots.delete(`${blocker.teacher_id}|${blocker.school_day_id}|${blocker.period_id}`);
            teacherDayTotal.set(
              `${blocker.teacher_id}|${blocker.school_day_id}`,
              Math.max(0, (teacherDayTotal.get(`${blocker.teacher_id}|${blocker.school_day_id}`) ?? 1) - 1)
            );
            const oldK = `${blocker.class_id}|${blocker.subject_id}|${blocker.school_day_id}`;
            classSubjectDayCount.set(oldK, Math.max(0, (classSubjectDayCount.get(oldK) ?? 1) - 1));

            blocker.school_day_id = d2.id;
            blocker.period_id = p2.id;
            classSlots.add(`${blocker.class_id}|${d2.id}|${p2.id}`);
            teacherSlots.add(`${blocker.teacher_id}|${d2.id}|${p2.id}`);
            teacherDayTotal.set(
              `${blocker.teacher_id}|${d2.id}`,
              (teacherDayTotal.get(`${blocker.teacher_id}|${d2.id}`) ?? 0) + 1
            );
            const newK = `${blocker.class_id}|${blocker.subject_id}|${d2.id}`;
            classSubjectDayCount.set(newK, (classSubjectDayCount.get(newK) ?? 0) + 1);

            if (canPlace(task, d.id, p.id)) {
              placeTask(task, d.id, p.id);
              return true;
            }
            void blockerAsTask;
          }
        }
      }
    }
  }
  return false;
}
