from solver_engine import (
    AssignmentRequirement,
    AvailabilitySlot,
    ClassInput,
    DayInput,
    LockedEntryInput,
    PeriodInput,
    SolveRequest,
    SolverPreferences,
    SubjectInput,
    TeacherInput,
    solve_timetable,
)


def _base_days_periods():
    days = [
        DayInput(id="d1", name_ar="السبت", sort_order=1),
        DayInput(id="d2", name_ar="الأحد", sort_order=2),
        DayInput(id="d3", name_ar="الاثنين", sort_order=3),
    ]
    periods = [
        PeriodInput(id="p1", period_number=1, name_ar="الأولى", is_break=False, sort_order=1),
        PeriodInput(id="p2", period_number=2, name_ar="الثانية", is_break=False, sort_order=2),
        PeriodInput(id="brk", period_number=0, name_ar="الفسحة", is_break=True, sort_order=3),
        PeriodInput(id="p3", period_number=3, name_ar="الثالثة", is_break=False, sort_order=4),
    ]
    return days, periods


def test_full_timetable_no_conflicts():
    days, periods = _base_days_periods()
    classes = [
        ClassInput(id="c1", code="1/1", full_name="الصف الأول – 1/1"),
        ClassInput(id="c2", code="1/2", full_name="الصف الأول – 1/2"),
    ]
    subjects = [
        SubjectInput(id="s_math", name_ar="الرياضيات", is_core=True),
        SubjectInput(id="s_ar", name_ar="اللغة العربية", is_core=True),
    ]
    teachers = [
        TeacherInput(
            id="t1",
            full_name="أ. أحمد",
            weekly_quota=10,
            max_daily_periods=4,
            qualified_subject_ids=["s_math"],
        ),
        TeacherInput(
            id="t2",
            full_name="أ. محمد",
            weekly_quota=10,
            max_daily_periods=4,
            qualified_subject_ids=["s_ar"],
        ),
    ]
    reqs = [
        AssignmentRequirement(class_id="c1", subject_id="s_math", teacher_id="t1", weekly_periods=3),
        AssignmentRequirement(class_id="c2", subject_id="s_math", teacher_id="t1", weekly_periods=3),
        AssignmentRequirement(class_id="c1", subject_id="s_ar", teacher_id="t2", weekly_periods=3),
        AssignmentRequirement(class_id="c2", subject_id="s_ar", teacher_id="t2", weekly_periods=3),
    ]
    res = solve_timetable(
        SolveRequest(
            days=days,
            periods=periods,
            classes=classes,
            subjects=subjects,
            teachers=teachers,
            requirements=reqs,
        )
    )
    assert res.status in ("optimal", "feasible")
    assert res.total_placed_periods == 12
    assert res.unplaced_periods == 0

    # Verify zero teacher & class conflicts and zero break assignments
    teacher_slots = set()
    class_slots = set()
    for e in res.entries:
        assert e.period_id != "brk"
        assert (e.teacher_id, e.school_day_id, e.period_id) not in teacher_slots
        assert (e.class_id, e.school_day_id, e.period_id) not in class_slots
        teacher_slots.add((e.teacher_id, e.school_day_id, e.period_id))
        class_slots.add((e.class_id, e.school_day_id, e.period_id))


def test_respects_locked_entries_and_unavailability():
    days, periods = _base_days_periods()
    classes = [ClassInput(id="c1", code="1/1", full_name="1/1")]
    subjects = [SubjectInput(id="s1", name_ar="الرياضيات")]
    teachers = [
        TeacherInput(id="t1", full_name="أ. أحمد", weekly_quota=6, qualified_subject_ids=["s1"])
    ]
    locked = [
        LockedEntryInput(
            class_id="c1", subject_id="s1", teacher_id="t1", school_day_id="d1", period_id="p1"
        )
    ]
    unavail = [
        AvailabilitySlot(teacher_id="t1", school_day_id="d2", period_id="p1", is_available=False),
        AvailabilitySlot(teacher_id="t1", school_day_id="d2", period_id="p2", is_available=False),
    ]
    res = solve_timetable(
        SolveRequest(
            days=days,
            periods=periods,
            classes=classes,
            subjects=subjects,
            teachers=teachers,
            requirements=[
                AssignmentRequirement(
                    class_id="c1", subject_id="s1", teacher_id="t1", weekly_periods=4
                )
            ],
            locked_entries=locked,
            availability=unavail,
        )
    )
    assert res.status in ("optimal", "feasible")
    assert res.total_placed_periods == 4
    assert any(
        e.school_day_id == "d1" and e.period_id == "p1" and e.is_locked for e in res.entries
    )
    assert not any(
        e.school_day_id == "d2" and e.period_id in ("p1", "p2") for e in res.entries
    )


def test_infeasible_reports_arabic_diagnostics():
    days, periods = _base_days_periods()
    classes = [ClassInput(id="c1", code="1/1", full_name="1/1")]
    subjects = [SubjectInput(id="s1", name_ar="الرياضيات")]
    teachers = [
        TeacherInput(id="t1", full_name="أ. أحمد", weekly_quota=10, qualified_subject_ids=["s1"])
    ]
    # Make almost all slots unavailable so 5 periods cannot fit
    unavail = [
        AvailabilitySlot(teacher_id="t1", school_day_id=d.id, period_id=p.id, is_available=False)
        for d in days
        for p in periods
        if not p.is_break and not (d.id == "d1" and p.id == "p1")
    ]
    res = solve_timetable(
        SolveRequest(
            days=days,
            periods=periods,
            classes=classes,
            subjects=subjects,
            teachers=teachers,
            requirements=[
                AssignmentRequirement(
                    class_id="c1", subject_id="s1", teacher_id="t1", weekly_periods=5
                )
            ],
            availability=unavail,
            preferences=SolverPreferences(allow_partial_solution=True),
        )
    )
    assert res.status == "partial"
    assert res.unplaced_periods == 4
    assert len(res.diagnostics) >= 1
    assert "الرياضيات" in res.diagnostics[0].reason_ar
