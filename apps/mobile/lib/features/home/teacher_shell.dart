import 'dart:async';
import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../../core/local_cache.dart';
import '../../core/models.dart';
import '../../core/push_service.dart';
import '../../core/teacher_repository.dart';
import '../../core/theme.dart';
import '../auth/login_screen.dart';

class TeacherShell extends StatefulWidget {
  const TeacherShell({super.key});

  @override
  State<TeacherShell> createState() => _TeacherShellState();
}

class _TeacherShellState extends State<TeacherShell> {
  final TeacherRepository _repo = TeacherRepository();
  int _tabIndex = 0;
  TeacherBundle? _bundle;
  bool _loading = true;
  bool _offline = false;
  String? _error;
  Timer? _clockTimer;
  StreamSubscription<List<ConnectivityResult>>? _connSub;
  DateTime _now = DateTime.now();

  @override
  void initState() {
    super.initState();
    _loadData();
    _clockTimer = Timer.periodic(const Duration(seconds: 30), (_) {
      if (mounted) setState(() => _now = DateTime.now());
    });
    _connSub = Connectivity().onConnectivityChanged.listen((results) {
      final isOff = results.every((r) => r == ConnectivityResult.none);
      if (mounted) {
        setState(() => _offline = isOff);
        if (!isOff) _loadData();
      }
    });
  }

  @override
  void dispose() {
    _clockTimer?.cancel();
    _connSub?.cancel();
    super.dispose();
  }

  Future<void> _loadData() async {
    try {
      final bundle = await _repo.loadTeacherBundle();
      if (!mounted) return;
      setState(() {
        _bundle = bundle;
        _offline = bundle.isFromOfflineCache;
        _loading = false;
        _error = null;
      });
      await PushService.registerDeviceToken(bundle.profile.profileId);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = e.toString();
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final unreadCount =
        _bundle?.notifications.where((n) => !n.isRead).length ?? 0;

    return Scaffold(
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null && _bundle == null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.error_outline,
                            size: 48, color: AppColors.cancelledRed),
                        const SizedBox(height: 12),
                        Text(_error!, textAlign: TextAlign.center),
                        const SizedBox(height: 12),
                        ElevatedButton(
                          onPressed: _loadData,
                          child: const Text('إعادة المحاولة'),
                        ),
                      ],
                    ),
                  ),
                )
              : Column(
                  children: [
                    if (_offline)
                      MaterialBanner(
                        backgroundColor: Colors.orange.shade100,
                        content: const Text(
                          'أنت غير متصل بالإنترنت — البيانات المعروضة مخزنة محليًا وقد لا تكون أحدث نسخة.',
                          style: TextStyle(fontSize: 12),
                        ),
                        actions: [
                          TextButton(
                            onPressed: _loadData,
                            child: const Text('تحديث'),
                          ),
                        ],
                      ),
                    Expanded(
                      child: IndexedStack(
                        index: _tabIndex,
                        children: [
                          _TodayDashboardTab(
                            bundle: _bundle!,
                            now: _now,
                            onRefresh: _loadData,
                          ),
                          _WeeklyScheduleTab(
                            bundle: _bundle!,
                            onRefresh: _loadData,
                          ),
                          _NotificationsTab(
                            bundle: _bundle!,
                            onRefresh: _loadData,
                          ),
                          _ProfileTab(
                            bundle: _bundle!,
                            offline: _offline,
                            onRefresh: _loadData,
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tabIndex,
        onDestinationSelected: (i) => setState(() => _tabIndex = i),
        destinations: [
          const NavigationDestination(
            icon: Icon(Icons.dashboard_outlined),
            selectedIcon: Icon(Icons.dashboard),
            label: 'الرئيسية',
          ),
          const NavigationDestination(
            icon: Icon(Icons.calendar_view_week_outlined),
            selectedIcon: Icon(Icons.calendar_view_week),
            label: 'جدول الأسبوع',
          ),
          NavigationDestination(
            icon: Badge(
              isLabelVisible: unreadCount > 0,
              label: Text('$unreadCount'),
              child: const Icon(Icons.notifications_outlined),
            ),
            selectedIcon: const Icon(Icons.notifications),
            label: 'الإشعارات',
          ),
          const NavigationDestination(
            icon: Icon(Icons.person_outline),
            selectedIcon: Icon(Icons.person),
            label: 'حسابي',
          ),
        ],
      ),
    );
  }
}

// ============================================================================
// TAB 1: الرئيسية — Professional Teacher Dashboard + Vertical Timeline
// ============================================================================
class _TodayDashboardTab extends StatelessWidget {
  final TeacherBundle bundle;
  final DateTime now;
  final Future<void> Function() onRefresh;

  const _TodayDashboardTab({
    required this.bundle,
    required this.now,
    required this.onRefresh,
  });

  @override
  Widget build(BuildContext context) {
    // Dart DateTime.weekday: Mon=1..Sun=7 -> convert to PostgreSQL DOW (0=Sun..6=Sat)
    final pgDow = now.weekday % 7;
    final todayLessons = bundle.lessons
        .where((l) => l.dayOfWeek == pgDow)
        .toList()
      ..sort((a, b) => a.startTime.compareTo(b.startTime));

    final nowSec = now.hour * 3600 + now.minute * 60 + now.second;
    TeacherLesson? ongoing;
    TeacherLesson? nextLesson;
    for (final l in todayLessons) {
      final st = computeLessonStatus(l, now);
      if (st == LessonStatus.ongoing) ongoing = l;
      if (st == LessonStatus.upcoming && nextLesson == null) nextLesson = l;
    }

    final remainingToNext = nextLesson == null
        ? null
        : parseSecondsSinceMidnight(nextLesson.startTime) - nowSec;

    return RefreshIndicator(
      onRefresh: onRefresh,
      child: CustomScrollView(
        slivers: [
          SliverAppBar(
            expandedHeight: 165,
            pinned: true,
            backgroundColor: AppColors.navy,
            flexibleSpace: FlexibleSpaceBar(
              background: Container(
                padding: const EdgeInsets.fromLTRB(20, 48, 20, 16),
                decoration: const BoxDecoration(
                  gradient: LinearGradient(
                    colors: [AppColors.navy, Color(0xFF1E3A8A)],
                    begin: Alignment.topRight,
                    end: Alignment.bottomLeft,
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    Text(
                      bundle.profile.schoolName,
                      style: const TextStyle(color: Colors.white70, fontSize: 12),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'مرحبًا، الأستاذ ${bundle.profile.fullName}',
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 20,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        _MiniStatChip(
                          label: 'حصص اليوم: ${todayLessons.length}',
                          color: Colors.white24,
                        ),
                        const SizedBox(width: 8),
                        _MiniStatChip(
                          label: ongoing != null
                              ? 'شغالة الآن: ${ongoing.subjectName}'
                              : nextLesson != null && remainingToNext != null
                                  ? 'القادمة خلال ${formatRemainingDurationAr(remainingToNext)}'
                                  : 'لا توجد حصص قادمة اليوم',
                          color: AppColors.primaryBlue,
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
          SliverPadding(
            padding: const EdgeInsets.all(16),
            sliver: todayLessons.isEmpty
                ? SliverFillRemaining(
                    hasScrollBody: false,
                    child: Center(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: const [
                          Icon(Icons.event_available,
                              size: 56, color: AppColors.textSecondary),
                          SizedBox(height: 12),
                          Text(
                            'ليس لديك حصص اليوم',
                            style: TextStyle(
                              fontSize: 18,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ],
                      ),
                    ),
                  )
                : SliverList.builder(
                    itemCount: todayLessons.length,
                    itemBuilder: (context, idx) {
                      final lesson = todayLessons[idx];
                      final status = computeLessonStatus(lesson, now);
                      return _TimelineLessonCard(
                        lesson: lesson,
                        status: status,
                        isLast: idx == todayLessons.length - 1,
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}

class _MiniStatChip extends StatelessWidget {
  final String label;
  final Color color;
  const _MiniStatChip({required this.label, required this.color});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(
        label,
        style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w600),
      ),
    );
  }
}

class _TimelineLessonCard extends StatelessWidget {
  final TeacherLesson lesson;
  final LessonStatus status;
  final bool isLast;

  const _TimelineLessonCard({
    required this.lesson,
    required this.status,
    required this.isLast,
  });

  @override
  Widget build(BuildContext context) {
    final (badgeText, badgeColor, bgTint) = switch (status) {
      LessonStatus.ongoing => (
          'جارية الآن',
          AppColors.ongoingBlue,
          const Color(0xFFEFF6FF)
        ),
      LessonStatus.completed => (
          'انتهت',
          AppColors.completedGreen,
          Colors.white
        ),
      LessonStatus.cancelled => (
          'ملغاة',
          AppColors.cancelledRed,
          const Color(0xFFFEF2F2)
        ),
      LessonStatus.upcoming => (
          'قادمة',
          AppColors.upcomingOrange,
          Colors.white
        ),
    };

    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Vertical Timeline Track
          SizedBox(
            width: 64,
            child: Column(
              children: [
                Text(
                  formatTimeShort(lesson.startTime),
                  style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 4),
                Container(
                  width: 14,
                  height: 14,
                  decoration: BoxDecoration(
                    color: badgeColor,
                    shape: BoxShape.circle,
                  ),
                ),
                if (!isLast)
                  Expanded(
                    child: Container(
                      width: 2,
                      color: AppColors.border,
                    ),
                  ),
              ],
            ),
          ),
          // Lesson Card
          Expanded(
            child: Container(
              margin: const EdgeInsets.only(bottom: 14),
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: bgTint,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(
                  color: status == LessonStatus.ongoing
                      ? AppColors.ongoingBlue
                      : AppColors.border,
                  width: status == LessonStatus.ongoing ? 2 : 1,
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Expanded(
                        child: Text(
                          lesson.subjectName,
                          style: const TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 10, vertical: 3),
                        decoration: BoxDecoration(
                          color: badgeColor.withAlpha(30),
                          borderRadius: BorderRadius.circular(20),
                        ),
                        child: Text(
                          badgeText,
                          style: TextStyle(
                            color: badgeColor,
                            fontSize: 11,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    '${lesson.stageName} • ${lesson.gradeName} • فصل ${lesson.classCode}',
                    style: const TextStyle(
                      fontSize: 13,
                      color: AppColors.textSecondary,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        '${lesson.periodName} (${formatTimeShort(lesson.startTime)} - ${formatTimeShort(lesson.endTime)})',
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      if (lesson.isSubstitute)
                        const Text(
                          'حصة بديلة',
                          style: TextStyle(
                            fontSize: 11,
                            color: AppColors.upcomingOrange,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

// ============================================================================
// TAB 2: جدول الأسبوع — Independent Weekly Schedule Screen
// ============================================================================
class _WeeklyScheduleTab extends StatefulWidget {
  final TeacherBundle bundle;
  final Future<void> Function() onRefresh;
  const _WeeklyScheduleTab({required this.bundle, required this.onRefresh});

  @override
  State<_WeeklyScheduleTab> createState() => _WeeklyScheduleTabState();
}

class _WeeklyScheduleTabState extends State<_WeeklyScheduleTab> {
  int? _selectedDow;

  @override
  void initState() {
    super.initState();
    final todayDow = DateTime.now().weekday % 7;
    if (widget.bundle.days.any((d) => d.dayOfWeek == todayDow)) {
      _selectedDow = todayDow;
    } else if (widget.bundle.days.isNotEmpty) {
      _selectedDow = widget.bundle.days.first.dayOfWeek;
    }
  }

  @override
  Widget build(BuildContext context) {
    final days = widget.bundle.days;
    final dayLessons = widget.bundle.lessons
        .where((l) => l.dayOfWeek == _selectedDow)
        .toList()
      ..sort((a, b) => a.startTime.compareTo(b.startTime));

    return Scaffold(
      appBar: AppBar(title: const Text('جدول الأسبوع')),
      body: RefreshIndicator(
        onRefresh: widget.onRefresh,
        child: Column(
          children: [
            SizedBox(
              height: 58,
              child: ListView.separated(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                scrollDirection: Axis.horizontal,
                itemCount: days.length,
                separatorBuilder: (_, _) => const SizedBox(width: 8),
                itemBuilder: (context, i) {
                  final d = days[i];
                  final selected = d.dayOfWeek == _selectedDow;
                  return ChoiceChip(
                    label: Text(d.nameAr),
                    selected: selected,
                    selectedColor: AppColors.primaryBlue,
                    labelStyle: TextStyle(
                      color: selected ? Colors.white : AppColors.textPrimary,
                      fontWeight: FontWeight.bold,
                    ),
                    onSelected: (_) => setState(() => _selectedDow = d.dayOfWeek),
                  );
                },
              ),
            ),
            Expanded(
              child: dayLessons.isEmpty
                  ? const Center(
                      child: Text('لا توجد حصص مجدولة في هذا اليوم.'),
                    )
                  : ListView.builder(
                      padding: const EdgeInsets.all(14),
                      itemCount: dayLessons.length,
                      itemBuilder: (context, idx) {
                        final l = dayLessons[idx];
                        return Card(
                          margin: const EdgeInsets.only(bottom: 10),
                          child: ListTile(
                            leading: CircleAvatar(
                              backgroundColor: AppColors.lightBlue,
                              child: Text(
                                '${l.periodNumber}',
                                style: const TextStyle(
                                  color: AppColors.primaryBlue,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                            ),
                            title: Text(
                              '${l.subjectName} — فصل ${l.classCode}',
                              style: const TextStyle(fontWeight: FontWeight.bold),
                            ),
                            subtitle: Text(
                              '${l.stageName} | ${l.gradeName}\n${formatTimeShort(l.startTime)} - ${formatTimeShort(l.endTime)}',
                            ),
                            isThreeLine: true,
                          ),
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
    );
  }
}

// ============================================================================
// TAB 3: الإشعارات — Notifications Inbox with Read/Unread State
// ============================================================================
class _NotificationsTab extends StatelessWidget {
  final TeacherBundle bundle;
  final Future<void> Function() onRefresh;
  const _NotificationsTab({required this.bundle, required this.onRefresh});

  Future<void> _markRead(String id) async {
    await Supabase.instance.client
        .from('notifications')
        .update({'read_at': DateTime.now().toIso8601String()})
        .eq('id', id);
    await onRefresh();
  }

  @override
  Widget build(BuildContext context) {
    final list = bundle.notifications;
    return Scaffold(
      appBar: AppBar(title: const Text('الإشعارات')),
      body: RefreshIndicator(
        onRefresh: onRefresh,
        child: list.isEmpty
            ? const Center(child: Text('لا توجد إشعارات حتى الآن.'))
            : ListView.builder(
                padding: const EdgeInsets.all(14),
                itemCount: list.length,
                itemBuilder: (context, idx) {
                  final n = list[idx];
                  return Card(
                    color: n.isRead ? Colors.white : AppColors.lightBlue,
                    margin: const EdgeInsets.only(bottom: 10),
                    child: ListTile(
                      onTap: () => n.isRead ? null : _markRead(n.id),
                      leading: Icon(
                        n.isRead
                            ? Icons.notifications_none
                            : Icons.notifications_active,
                        color: n.isRead
                            ? AppColors.textSecondary
                            : AppColors.primaryBlue,
                      ),
                      title: Text(
                        n.title,
                        style: TextStyle(
                          fontWeight:
                              n.isRead ? FontWeight.w500 : FontWeight.bold,
                        ),
                      ),
                      subtitle: Text(n.body),
                    ),
                  );
                },
              ),
      ),
    );
  }
}

// ============================================================================
// TAB 4: حسابي — Profile, Leave Requests, Notification Settings, Password, Logout
// ============================================================================
class _ProfileTab extends StatefulWidget {
  final TeacherBundle bundle;
  final bool offline;
  final Future<void> Function() onRefresh;
  const _ProfileTab({
    required this.bundle,
    required this.offline,
    required this.onRefresh,
  });

  @override
  State<_ProfileTab> createState() => _ProfileTabState();
}

class _ProfileTabState extends State<_ProfileTab> {
  late bool _remind5Min;
  late bool _scheduleChanges;

  @override
  void initState() {
    super.initState();
    _remind5Min = widget.bundle.prefs.remind5Min;
    _scheduleChanges = widget.bundle.prefs.scheduleChanges;
  }

  Future<void> _updatePref(String col, bool val) async {
    if (widget.offline) return;
    await Supabase.instance.client.from('notification_preferences').upsert({
      'profile_id': widget.bundle.profile.profileId,
      col: val,
    });
    await widget.onRefresh();
  }

  Future<void> _submitLeaveDialog() async {
    if (widget.offline) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('لا يمكن تقديم طلبات دون اتصال بالإنترنت.')),
      );
      return;
    }

    String category = 'leave';
    String leaveType = 'عارضة';
    final notesCtrl = TextEditingController();
    DateTime startDate = DateTime.now();

    final submitted = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => AlertDialog(
          title: const Text('تقديم طلب إجازة / تعديل جدول'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DropdownButtonFormField<String>(
                initialValue: category,
                items: const [
                  DropdownMenuItem(value: 'leave', child: Text('طلب إجازة')),
                  DropdownMenuItem(
                      value: 'schedule_change', child: Text('طلب تعديل جدول')),
                ],
                onChanged: (v) => setS(() => category = v ?? 'leave'),
              ),
              const SizedBox(height: 10),
              if (category == 'leave')
                TextFormField(
                  initialValue: leaveType,
                  decoration: const InputDecoration(labelText: 'نوع الإجازة'),
                  onChanged: (v) => leaveType = v,
                ),
              const SizedBox(height: 10),
              TextButton.icon(
                onPressed: () async {
                  final picked = await showDatePicker(
                    context: ctx,
                    initialDate: startDate,
                    firstDate: DateTime.now(),
                    lastDate: DateTime.now().add(const Duration(days: 120)),
                  );
                  if (picked != null) setS(() => startDate = picked);
                },
                icon: const Icon(Icons.date_range),
                label: Text(
                  'التاريخ: ${startDate.toIso8601String().substring(0, 10)}',
                ),
              ),
              TextField(
                controller: notesCtrl,
                decoration: const InputDecoration(labelText: 'ملاحظات (اختياري)'),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('إلغاء'),
            ),
            ElevatedButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('إرسال الطلب'),
            ),
          ],
        ),
      ),
    );

    if (submitted == true) {
      final dateStr = startDate.toIso8601String().substring(0, 10);
      await Supabase.instance.client.from('leave_requests').insert({
        'teacher_id': widget.bundle.profile.teacherId,
        'request_category': category,
        'leave_type': leaveType,
        'start_date': dateStr,
        'end_date': dateStr,
        'notes': notesCtrl.text.trim().isEmpty ? null : notesCtrl.text.trim(),
      });
      await widget.onRefresh();
    }
  }

  Future<void> _changePasswordDialog() async {
    final ctrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('تغيير كلمة المرور'),
        content: TextField(
          controller: ctrl,
          obscureText: true,
          textDirection: TextDirection.ltr,
          decoration: const InputDecoration(labelText: 'كلمة المرور الجديدة (6+ أحرف)'),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('إلغاء'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('تحديث'),
          ),
        ],
      ),
    );
    if (ok == true && ctrl.text.length >= 6) {
      await Supabase.instance.client.auth
          .updateUser(UserAttributes(password: ctrl.text));
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تم تحديث كلمة المرور بنجاح.')),
      );
    }
  }

  Future<void> _logout() async {
    await LocalCache().clearAll();
    await Supabase.instance.client.auth.signOut();
    if (!mounted) return;
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute(builder: (_) => const LoginScreen()),
      (_) => false,
    );
  }

  @override
  Widget build(BuildContext context) {
    final p = widget.bundle.profile;
    return Scaffold(
      appBar: AppBar(title: const Text('حسابي')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: ListTile(
              leading: const CircleAvatar(
                backgroundColor: AppColors.primaryBlue,
                child: Icon(Icons.person, color: Colors.white),
              ),
              title: Text(p.fullName,
                  style: const TextStyle(fontWeight: FontWeight.bold)),
              subtitle: Text('${p.email}\n${p.phone ?? "لا يوجد رقم هاتف"}'),
              isThreeLine: true,
            ),
          ),
          const SizedBox(height: 12),
          Card(
            child: Column(
              children: [
                SwitchListTile(
                  title: const Text('تذكير إضافي قبل الحصة بـ 5 دقائق'),
                  value: _remind5Min,
                  onChanged: (v) {
                    setState(() => _remind5Min = v);
                    _updatePref('remind_5_min', v);
                  },
                ),
                SwitchListTile(
                  title: const Text('إشعارات تعديلات الجدول والبدلاء'),
                  value: _scheduleChanges,
                  onChanged: (v) {
                    setState(() => _scheduleChanges = v);
                    _updatePref('schedule_changes', v);
                  },
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          ElevatedButton.icon(
            onPressed: _submitLeaveDialog,
            icon: const Icon(Icons.event_note),
            label: const Text('تقديم طلب إجازة أو تعديل جدول'),
          ),
          if (widget.bundle.leaveRequests.isNotEmpty) ...[
            const SizedBox(height: 14),
            const Text('طلباتي السابقة',
                style: TextStyle(fontWeight: FontWeight.bold)),
            const SizedBox(height: 6),
            ...widget.bundle.leaveRequests.map((l) => Card(
                  child: ListTile(
                    title: Text('${l.leaveType} (${l.startDate})'),
                    subtitle: Text(l.notes ?? ''),
                    trailing: Text(
                      l.status == 'approved'
                          ? 'مقبول'
                          : l.status == 'rejected'
                              ? 'مرفوض'
                              : 'قيد المراجعة',
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        color: l.status == 'approved'
                            ? AppColors.completedGreen
                            : l.status == 'rejected'
                                ? AppColors.cancelledRed
                                : AppColors.upcomingOrange,
                      ),
                    ),
                  ),
                )),
          ],
          const SizedBox(height: 14),
          OutlinedButton.icon(
            onPressed: _changePasswordDialog,
            icon: const Icon(Icons.lock_reset),
            label: const Text('تغيير كلمة المرور'),
          ),
          const SizedBox(height: 10),
          OutlinedButton.icon(
            onPressed: _logout,
            style: OutlinedButton.styleFrom(foregroundColor: AppColors.cancelledRed),
            icon: const Icon(Icons.logout),
            label: const Text('تسجيل الخروج'),
          ),
        ],
      ),
    );
  }
}
