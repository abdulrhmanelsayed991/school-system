"""
Smart Timetable Engine using Google OR-Tools CP-SAT.
Solves single-school timetabling with hard constraints, soft optimization objectives,
locked entries support, partial generation, and detailed Arabic failure diagnostics.
"""

from __future__ import annotations

from collections import defaultdict
from typing import Any
from ortools.sat.python import cp_model
from pydantic import BaseModel, Field


class DayInput(BaseModel):
    id: str
    name_ar: str
    sort_order: int


class PeriodInput(BaseModel):
    id: str
    period_number: int
    name_ar: str
    is_break: bool = False
    sort_order: int


class ClassInput(BaseModel):
    id: str
    code: str
    full_name: str


class SubjectInput(BaseModel):
    id: str
    name_ar: str
    is_core: bool = True


class TeacherInput(BaseModel):
    id: str
    full_name: str
    weekly_quota: int
    max_daily_periods: int = 6
    qualified_subject_ids: list[str] = Field(default_factory=list)


class AssignmentRequirement(BaseModel):
    class_id: str
    subject_id: str
    teacher_id: str
    weekly_periods: int


class LockedEntryInput(BaseModel):
    class_id: str
    subject_id: str
    teacher_id: str
    school_day_id: str
    period_id: str


class AvailabilitySlot(BaseModel):
    teacher_id: str
    school_day_id: str
    period_id: str
    is_available: bool


class SolverPreferences(BaseModel):
    prevent_same_subject_twice_daily: bool = True
    balance_core_subjects: bool = True
    minimize_teacher_gaps: bool = True
    avoid_first_and_last_overload: bool = True
    allow_partial_solution: bool = True
    max_time_seconds: float = 15.0


class SolveRequest(BaseModel):
    days: list[DayInput]
    periods: list[PeriodInput]
    classes: list[ClassInput]
    subjects: list[SubjectInput]
    teachers: list[TeacherInput]
    requirements: list[AssignmentRequirement]
    locked_entries: list[LockedEntryInput] = Field(default_factory=list)
    availability: list[AvailabilitySlot] = Field(default_factory=list)
    preferences: SolverPreferences = Field(default_factory=SolverPreferences)


class ScheduledEntryOut(BaseModel):
    class_id: str
    subject_id: str
    teacher_id: str
    school_day_id: str
    period_id: str
    is_locked: bool = False


class DiagnosticIssue(BaseModel):
    severity: str  # "error" | "warning"
    class_id: str | None = None
    subject_id: str | None = None
    teacher_id: str | None = None
    unplaced_count: int = 0
    reason_ar: str
    suggestions_ar: list[str]


class SolveResponse(BaseModel):
    status: str  # "optimal" | "feasible" | "partial" | "infeasible"
    entries: list[ScheduledEntryOut]
    total_required_periods: int
    total_placed_periods: int
    unplaced_periods: int
    diagnostics: list[DiagnosticIssue]
    metrics: dict[str, Any]


def solve_timetable(req: SolveRequest) -> SolveResponse:
    active_days = sorted(req.days, key=lambda d: d.sort_order)
    teachable_periods = sorted(
        [p for p in req.periods if not p.is_break],
        key=lambda p: p.sort_order,
    )

    day_map = {d.id: d for d in active_days}
    period_map = {p.id: p for p in teachable_periods}
    class_map = {c.id: c for c in req.classes}
    subject_map = {s.id: s for s in req.subjects}
    teacher_map = {t.id: t for t in req.teachers}

    # Build availability lookup (default True unless explicitly marked false)
    unavail: set[tuple[str, str, str]] = set()
    for av in req.availability:
        if not av.is_available:
            unavail.add((av.teacher_id, av.school_day_id, av.period_id))

    def is_teacher_avail(tid: str, did: str, pid: str) -> bool:
        return (tid, did, pid) not in unavail

    diagnostics: list[DiagnosticIssue] = []

    # Validate locked entries first
    locked_class_slots: set[tuple[str, str, str]] = set()
    locked_teacher_slots: set[tuple[str, str, str]] = set()
    locked_counts: dict[tuple[str, str], int] = defaultdict(int)
    teacher_locked_total: dict[str, int] = defaultdict(int)
    valid_locked: list[LockedEntryInput] = []

    for le in req.locked_entries:
        if le.school_day_id not in day_map or le.period_id not in period_map:
            diagnostics.append(
                DiagnosticIssue(
                    severity="error",
                    class_id=le.class_id,
                    subject_id=le.subject_id,
                    teacher_id=le.teacher_id,
                    unplaced_count=1,
                    reason_ar="حصة مثبتة موضوعة في يوم إجازة أو وقت استراحة.",
                    suggestions_ar=["انقل الحصة المثبتة إلى حصة دراسية فعالة."],
                )
            )
            continue
        c_slot = (le.class_id, le.school_day_id, le.period_id)
        t_slot = (le.teacher_id, le.school_day_id, le.period_id)
        if c_slot in locked_class_slots or t_slot in locked_teacher_slots:
            diagnostics.append(
                DiagnosticIssue(
                    severity="error",
                    class_id=le.class_id,
                    subject_id=le.subject_id,
                    teacher_id=le.teacher_id,
                    unplaced_count=1,
                    reason_ar="تعارض مباشر بين الحصص المثبتة مسبقًا في نفس اليوم والحصة.",
                    suggestions_ar=["فك تثبيت إحدى الحصتين أو غير توقيتها."],
                )
            )
            continue
        locked_class_slots.add(c_slot)
        locked_teacher_slots.add(t_slot)
        locked_counts[(le.class_id, le.subject_id)] += 1
        teacher_locked_total[le.teacher_id] += 1
        valid_locked.append(le)

    # Pre-flight feasibility checks
    total_slots_per_week = len(active_days) * len(teachable_periods)
    class_required_sum: dict[str, int] = defaultdict(int)
    teacher_required_sum: dict[str, int] = defaultdict(int)

    for r in req.requirements:
        class_required_sum[r.class_id] += r.weekly_periods
        teacher_required_sum[r.teacher_id] += r.weekly_periods

        t = teacher_map.get(r.teacher_id)
        c = class_map.get(r.class_id)
        s = subject_map.get(r.subject_id)
        if t and t.qualified_subject_ids and r.subject_id not in t.qualified_subject_ids:
            diagnostics.append(
                DiagnosticIssue(
                    severity="error",
                    class_id=r.class_id,
                    subject_id=r.subject_id,
                    teacher_id=r.teacher_id,
                    unplaced_count=r.weekly_periods,
                    reason_ar=f"المدرس {t.full_name} غير مؤهل لتدريس مادة {s.name_ar if s else r.subject_id}.",
                    suggestions_ar=["أضف المادة إلى مؤهلات المدرس أو اختر مدرسًا مؤهلًا آخر."],
                )
            )

        if t:
            avail_count = sum(
                1
                for d in active_days
                for p in teachable_periods
                if is_teacher_avail(t.id, d.id, p.id)
                and (t.id, d.id, p.id) not in locked_teacher_slots
            )
            needed = max(0, r.weekly_periods - locked_counts.get((r.class_id, r.subject_id), 0))
            if avail_count < needed:
                diagnostics.append(
                    DiagnosticIssue(
                        severity="error",
                        class_id=r.class_id,
                        subject_id=r.subject_id,
                        teacher_id=r.teacher_id,
                        unplaced_count=needed - avail_count,
                        reason_ar=(
                            f"تعذر توزيع {needed - avail_count} حصة لمادة "
                            f"{s.name_ar if s else ''} في فصل {c.code if c else ''} "
                            f"بسبب عدم كفاية أوقات توافر المدرس {t.full_name}."
                        ),
                        suggestions_ar=[
                            "زيادة الأوقات المتاحة للمدرس.",
                            "اختيار مدرس مؤهل آخر للمادة.",
                            "تقليل عدد الحصص أو إعادة توزيعها.",
                        ],
                    )
                )

    for cid, total_req in class_required_sum.items():
        if total_req > total_slots_per_week:
            c = class_map.get(cid)
            diagnostics.append(
                DiagnosticIssue(
                    severity="error",
                    class_id=cid,
                    unplaced_count=total_req - total_slots_per_week,
                    reason_ar=f"إجمالي الحصص المطلوبة للفصل {c.code if c else cid} ({total_req}) يتجاوز الحصص الأسبوعية المتاحة ({total_slots_per_week}).",
                    suggestions_ar=["زيادة عدد الحصص اليومية أو أيام الدراسة أو تقليل نصاب المواد."],
                )
            )

    for tid, total_req in teacher_required_sum.items():
        t = teacher_map.get(tid)
        if t and total_req > t.weekly_quota:
            diagnostics.append(
                DiagnosticIssue(
                    severity="error",
                    teacher_id=tid,
                    unplaced_count=total_req - t.weekly_quota,
                    reason_ar=f"إجمالي الحصص المسندة للمدرس {t.full_name} ({total_req}) يتجاوز نصابه الأسبوعي ({t.weekly_quota}).",
                    suggestions_ar=["رفع النصاب الأسبوعي للمدرس أو إسناد بعض الفصول لمدرس آخر."],
                )
            )

    # Build CP-SAT model
    model = cp_model.CpModel()

    # Decision variables: x[req_idx, d_idx, p_idx] in {0, 1}
    x: dict[tuple[int, int, int], cp_model.IntVar] = {}
    remaining_reqs: list[tuple[int, AssignmentRequirement, int]] = []
    total_required_periods = 0

    for idx, r in enumerate(req.requirements):
        total_required_periods += r.weekly_periods
        already_locked = locked_counts.get((r.class_id, r.subject_id), 0)
        rem = max(0, r.weekly_periods - already_locked)
        if rem > 0:
            remaining_reqs.append((idx, r, rem))

    for req_idx, r, _ in remaining_reqs:
        t = teacher_map.get(r.teacher_id)
        if t and t.qualified_subject_ids and r.subject_id not in t.qualified_subject_ids:
            continue
        for d_idx, d in enumerate(active_days):
            for p_idx, p in enumerate(teachable_periods):
                if (r.class_id, d.id, p.id) in locked_class_slots:
                    continue
                if (r.teacher_id, d.id, p.id) in locked_teacher_slots:
                    continue
                if not is_teacher_avail(r.teacher_id, d.id, p.id):
                    continue
                x[(req_idx, d_idx, p_idx)] = model.NewBoolVar(f"x_{req_idx}_{d_idx}_{p_idx}")

    # Hard Constraint 1: Class cannot have > 1 lesson per slot
    for c in req.classes:
        for d_idx, d in enumerate(active_days):
            for p_idx, p in enumerate(teachable_periods):
                vars_in_slot = [
                    x[(req_idx, d_idx, p_idx)]
                    for req_idx, r, _ in remaining_reqs
                    if r.class_id == c.id and (req_idx, d_idx, p_idx) in x
                ]
                if vars_in_slot:
                    model.Add(sum(vars_in_slot) <= 1)

    # Hard Constraint 2: Teacher cannot teach > 1 lesson per slot
    for t in req.teachers:
        for d_idx, d in enumerate(active_days):
            for p_idx, p in enumerate(teachable_periods):
                vars_in_slot = [
                    x[(req_idx, d_idx, p_idx)]
                    for req_idx, r, _ in remaining_reqs
                    if r.teacher_id == t.id and (req_idx, d_idx, p_idx) in x
                ]
                if vars_in_slot:
                    model.Add(sum(vars_in_slot) <= 1)

    # Hard Constraint 3: Teacher weekly quota and max daily periods
    for t in req.teachers:
        all_t_vars = [
            x[(req_idx, d_idx, p_idx)]
            for req_idx, r, _ in remaining_reqs
            if r.teacher_id == t.id
            for d_idx in range(len(active_days))
            for p_idx in range(len(teachable_periods))
            if (req_idx, d_idx, p_idx) in x
        ]
        avail_quota = max(0, t.weekly_quota - teacher_locked_total.get(t.id, 0))
        if all_t_vars:
            model.Add(sum(all_t_vars) <= avail_quota)

        for d_idx, d in enumerate(active_days):
            locked_day = sum(
                1 for le in valid_locked if le.teacher_id == t.id and le.school_day_id == d.id
            )
            day_vars = [
                x[(req_idx, d_idx, p_idx)]
                for req_idx, r, _ in remaining_reqs
                if r.teacher_id == t.id
                for p_idx in range(len(teachable_periods))
                if (req_idx, d_idx, p_idx) in x
            ]
            if day_vars:
                model.Add(sum(day_vars) <= max(0, t.max_daily_periods - locked_day))

    # Requirement fulfillment (either exact or slack-penalized for partial fallback)
    slack_vars: list[tuple[int, AssignmentRequirement, cp_model.IntVar]] = []
    for req_idx, r, rem in remaining_reqs:
        r_vars = [
            x[(req_idx, d_idx, p_idx)]
            for d_idx in range(len(active_days))
            for p_idx in range(len(teachable_periods))
            if (req_idx, d_idx, p_idx) in x
        ]
        if req.preferences.allow_partial_solution:
            slack = model.NewIntVar(0, rem, f"slack_{req_idx}")
            model.Add(sum(r_vars) + slack == rem)
            slack_vars.append((req_idx, r, slack))
        else:
            model.Add(sum(r_vars) == rem)

    # Soft Constraints & Objective
    penalties: list[cp_model.LinearExpr] = []

    # Huge weight for unplaced lessons so solver maximizes fulfillment first
    for _, _, slack in slack_vars:
        penalties.append(slack * 10000)

    # Soft 1: Avoid same subject twice on the same day for a class
    if req.preferences.prevent_same_subject_twice_daily:
        for req_idx, r, _ in remaining_reqs:
            for d_idx, d in enumerate(active_days):
                locked_same_day = sum(
                    1
                    for le in valid_locked
                    if le.class_id == r.class_id
                    and le.subject_id == r.subject_id
                    and le.school_day_id == d.id
                )
                day_vars = [
                    x[(req_idx, d_idx, p_idx)]
                    for p_idx in range(len(teachable_periods))
                    if (req_idx, d_idx, p_idx) in x
                ]
                if day_vars:
                    excess = model.NewIntVar(0, len(teachable_periods), f"dup_{req_idx}_{d_idx}")
                    model.Add(sum(day_vars) + locked_same_day - 1 <= excess)
                    penalties.append(excess * 50)

    # Soft 2: Minimize teacher daily gaps (span - active_count)
    if req.preferences.minimize_teacher_gaps and len(teachable_periods) >= 2:
        n_p = len(teachable_periods)
        for t in req.teachers:
            for d_idx, d in enumerate(active_days):
                slot_vars: list[cp_model.LinearExpr] = []
                for p_idx, p in enumerate(teachable_periods):
                    is_locked_here = 1 if (t.id, d.id, p.id) in locked_teacher_slots else 0
                    v_list = [
                        x[(req_idx, d_idx, p_idx)]
                        for req_idx, r, _ in remaining_reqs
                        if r.teacher_id == t.id and (req_idx, d_idx, p_idx) in x
                    ]
                    if is_locked_here:
                        slot_vars.append(1)
                    elif v_list:
                        b = model.NewBoolVar(f"tbusy_{t.id}_{d_idx}_{p_idx}")
                        model.Add(b == sum(v_list))
                        slot_vars.append(b)
                    else:
                        slot_vars.append(0)

                # Penalize isolated idle slots surrounded by busy slots (pattern 1-0-1)
                for p_idx in range(1, n_p - 1):
                    if isinstance(slot_vars[p_idx], int):
                        continue
                    gap_var = model.NewBoolVar(f"gap_{t.id}_{d_idx}_{p_idx}")
                    model.Add(
                        slot_vars[p_idx - 1] + (1 - slot_vars[p_idx]) + slot_vars[p_idx + 1] - 2
                        <= gap_var
                    )
                    penalties.append(gap_var * 8)

    # Soft 3: Balance core subjects toward earlier periods (gentle preference)
    if req.preferences.balance_core_subjects:
        for req_idx, r, _ in remaining_reqs:
            subj = subject_map.get(r.subject_id)
            if subj and subj.is_core:
                for d_idx in range(len(active_days)):
                    for p_idx in range(len(teachable_periods)):
                        if (req_idx, d_idx, p_idx) in x:
                            penalties.append(x[(req_idx, d_idx, p_idx)] * p_idx)

    if penalties:
        model.Minimize(sum(penalties))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = max(1.0, req.preferences.max_time_seconds)
    solver.parameters.num_search_workers = 4

    solve_status = solver.Solve(model)

    entries_out: list[ScheduledEntryOut] = [
        ScheduledEntryOut(
            class_id=le.class_id,
            subject_id=le.subject_id,
            teacher_id=le.teacher_id,
            school_day_id=le.school_day_id,
            period_id=le.period_id,
            is_locked=True,
        )
        for le in valid_locked
    ]

    if solve_status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        for (req_idx, d_idx, p_idx), var in x.items():
            if solver.Value(var) == 1:
                r = req.requirements[req_idx]
                entries_out.append(
                    ScheduledEntryOut(
                        class_id=r.class_id,
                        subject_id=r.subject_id,
                        teacher_id=r.teacher_id,
                        school_day_id=active_days[d_idx].id,
                        period_id=teachable_periods[p_idx].id,
                        is_locked=False,
                    )
                )

        unplaced_total = 0
        for _, r, slack in slack_vars:
            s_val = solver.Value(slack)
            if s_val > 0:
                unplaced_total += s_val
                c = class_map.get(r.class_id)
                s = subject_map.get(r.subject_id)
                t = teacher_map.get(r.teacher_id)
                diagnostics.append(
                    DiagnosticIssue(
                        severity="error",
                        class_id=r.class_id,
                        subject_id=r.subject_id,
                        teacher_id=r.teacher_id,
                        unplaced_count=s_val,
                        reason_ar=(
                            f"تعذر توزيع {s_val} حصة لمادة {s.name_ar if s else r.subject_id} "
                            f"في فصل {c.code if c else r.class_id} للمدرس {t.full_name if t else r.teacher_id} "
                            "نتيجة تداخل القيود أو عدم توفر فترات خالية متوافقة."
                        ),
                        suggestions_ar=[
                            "زيادة الأوقات المتاحة للمدرس.",
                            "تعيين مدرس مؤهل آخر لبعض الفصول.",
                            "مراجعة الحصص المثبتة أو تقليل عدد الحصص.",
                        ],
                    )
                )

        placed_count = len(entries_out)
        if unplaced_total > 0:
            out_status = "partial"
        elif solve_status == cp_model.OPTIMAL:
            out_status = "optimal"
        else:
            out_status = "feasible"

        return SolveResponse(
            status=out_status,
            entries=entries_out,
            total_required_periods=total_required_periods,
            total_placed_periods=placed_count,
            unplaced_periods=unplaced_total,
            diagnostics=diagnostics,
            metrics={
                "solver": "google-ortools-cp-sat",
                "wall_time_seconds": round(solver.WallTime(), 3),
                "objective_value": solver.ObjectiveValue() if penalties else 0,
                "conflicts": solver.NumConflicts(),
                "branches": solver.NumBranches(),
            },
        )

    return SolveResponse(
        status="infeasible",
        entries=entries_out,
        total_required_periods=total_required_periods,
        total_placed_periods=len(entries_out),
        unplaced_periods=max(0, total_required_periods - len(entries_out)),
        diagnostics=diagnostics
        or [
            DiagnosticIssue(
                severity="error",
                unplaced_count=total_required_periods,
                reason_ar="لم يتمكن المحرك من إيجاد حل يحقق جميع القيود الإلزامية.",
                suggestions_ar=[
                    "راجع أوقات توافر المدرسين ونصاب الحصص.",
                    "تأكد من عدم وجود تعارض في الحصص المثبتة.",
                ],
            )
        ],
        metrics={
            "solver": "google-ortools-cp-sat",
            "wall_time_seconds": round(solver.WallTime(), 3),
        },
    )
