import 'package:supabase_flutter/supabase_flutter.dart';
import 'local_cache.dart';
import 'models.dart';

class TeacherBundle {
  final TeacherProfileData profile;
  final List<SchoolDayModel> days;
  final List<TeacherLesson> lessons;
  final List<TeacherNotificationItem> notifications;
  final List<LeaveRequestItem> leaveRequests;
  final NotificationPrefs prefs;
  final bool isFromOfflineCache;
  final String? lastSyncIso;

  const TeacherBundle({
    required this.profile,
    required this.days,
    required this.lessons,
    required this.notifications,
    required this.leaveRequests,
    required this.prefs,
    this.isFromOfflineCache = false,
    this.lastSyncIso,
  });
}

class TeacherRepository {
  final LocalCache _cache = LocalCache();

  Future<TeacherBundle> loadTeacherBundle() async {
    final client = Supabase.instance.client;
    final user = client.auth.currentUser;
    if (user == null) {
      throw Exception('لم يتم تسجيل الدخول');
    }

    try {
      final profileRow = await client
          .from('profiles')
          .select('id, full_name, email, phone, role, is_active')
          .eq('id', user.id)
          .single();

      if (profileRow['role'] != 'teacher' || profileRow['is_active'] != true) {
        throw Exception('هذا الحساب غير مخصص لتطبيق المدرسين أو تم تعطيله.');
      }

      final teacherRow = await client
          .from('teachers')
          .select('id, full_name, email, phone, weekly_quota')
          .eq('profile_id', user.id)
          .single();

      final settingsRow = await client
          .from('school_settings')
          .select('school_name')
          .eq('id', 1)
          .maybeSingle();

      final profile = TeacherProfileData(
        teacherId: teacherRow['id'] as String,
        profileId: user.id,
        fullName: teacherRow['full_name'] as String,
        email: teacherRow['email'] as String,
        phone: teacherRow['phone'] as String?,
        weeklyQuota: teacherRow['weekly_quota'] as int? ?? 18,
        schoolName: (settingsRow?['school_name'] as String?) ?? 'المدرسة الذكية النموذجية',
      );

      final daysData = await client
          .from('school_days')
          .select('day_of_week, name_ar, sort_order')
          .eq('is_school_day', true)
          .order('sort_order');

      final days = (daysData as List<dynamic>)
          .map(
            (d) => SchoolDayModel(
              dayOfWeek: d['day_of_week'] as int,
              nameAr: d['name_ar'] as String,
              sortOrder: d['sort_order'] as int,
            ),
          )
          .toList();

      final pubVersion = await client
          .from('timetable_versions')
          .select('id')
          .eq('status', 'published')
          .maybeSingle();

      final List<TeacherLesson> lessons = [];
      if (pubVersion != null) {
        final entriesData = await client
            .from('timetable_entries')
            .select('''
              id, is_cancelled, teacher_id,
              school_day:school_days(day_of_week, name_ar),
              period:periods(period_number, name_ar, start_time, end_time, is_break),
              subject:subjects(name_ar),
              class:classes(code, grade:grades(name_ar, stage:educational_stages(name_ar)))
            ''')
            .eq('version_id', pubVersion['id']);

        final todayStr = DateTime.now().toIso8601String().substring(0, 10);
        final subsData = await client
            .from('substitute_assignments')
            .select('timetable_entry_id, substitute_teacher_id, assignment_date')
            .eq('assignment_date', todayStr)
            .eq('status', 'assigned');

        final subSet = <String>{};
        for (final s in subsData as List<dynamic>) {
          if (s['substitute_teacher_id'] == profile.teacherId) {
            subSet.add(s['timetable_entry_id'] as String);
          }
        }

        for (final row in entriesData as List<dynamic>) {
          final period = row['period'] as Map<String, dynamic>?;
          if (period == null || period['is_break'] == true) continue;
          final day = row['school_day'] as Map<String, dynamic>?;
          final subject = row['subject'] as Map<String, dynamic>?;
          final cls = row['class'] as Map<String, dynamic>?;
          final grade = cls?['grade'] as Map<String, dynamic>?;
          final stage = grade?['stage'] as Map<String, dynamic>?;

          final isSub = subSet.contains(row['id']);
          if (row['teacher_id'] != profile.teacherId && !isSub) continue;

          lessons.add(
            TeacherLesson(
              entryId: row['id'] as String,
              dayOfWeek: day?['day_of_week'] as int? ?? 0,
              dayName: day?['name_ar'] as String? ?? '',
              periodNumber: period['period_number'] as int? ?? 0,
              periodName: period['name_ar'] as String? ?? '',
              startTime: period['start_time'] as String? ?? '08:00:00',
              endTime: period['end_time'] as String? ?? '08:45:00',
              subjectName: subject?['name_ar'] as String? ?? '',
              stageName: stage?['name_ar'] as String? ?? '',
              gradeName: grade?['name_ar'] as String? ?? '',
              classCode: cls?['code'] as String? ?? '',
              isCancelled: row['is_cancelled'] as bool? ?? false,
              isSubstitute: isSub,
              assignmentDate: isSub ? todayStr : null,
            ),
          );
        }
      }

      lessons.sort((a, b) => a.startTime.compareTo(b.startTime));

      final notifRows = await client
          .from('notifications')
          .select('id, type, title, body, read_at, created_at')
          .eq('recipient_profile_id', user.id)
          .order('created_at', ascending: false)
          .limit(60);

      final notifications = (notifRows as List<dynamic>)
          .map((n) => TeacherNotificationItem.fromJson(n as Map<String, dynamic>))
          .toList();

      final leaveRows = await client
          .from('leave_requests')
          .select('*')
          .eq('teacher_id', profile.teacherId)
          .order('created_at', ascending: false)
          .limit(30);

      final leaveRequests = (leaveRows as List<dynamic>)
          .map((l) => LeaveRequestItem.fromJson(l as Map<String, dynamic>))
          .toList();

      final prefRow = await client
          .from('notification_preferences')
          .select('*')
          .eq('profile_id', user.id)
          .maybeSingle();

      final prefs = NotificationPrefs(
        remind10Min: prefRow?['remind_10_min'] as bool? ?? true,
        remind5Min: prefRow?['remind_5_min'] as bool? ?? false,
        scheduleChanges: prefRow?['schedule_changes'] as bool? ?? true,
        substituteAlerts: prefRow?['substitute_alerts'] as bool? ?? true,
      );

      await _cache.saveBundle(
        profile: profile,
        days: days,
        lessons: lessons,
        notifications: notifications,
      );

      return TeacherBundle(
        profile: profile,
        days: days,
        lessons: lessons,
        notifications: notifications,
        leaveRequests: leaveRequests,
        prefs: prefs,
        isFromOfflineCache: false,
        lastSyncIso: DateTime.now().toIso8601String(),
      );
    } catch (e) {
      // Fallback to offline cache only if we have cached schedule (and not a role/auth rejection)
      if (e.toString().contains('غير مخصص')) rethrow;
      final cachedProfile = await _cache.loadProfile();
      if (cachedProfile == null) rethrow;

      return TeacherBundle(
        profile: cachedProfile,
        days: await _cache.loadDays(),
        lessons: await _cache.loadLessons(),
        notifications: await _cache.loadNotifications(),
        leaveRequests: const [],
        prefs: const NotificationPrefs(),
        isFromOfflineCache: true,
        lastSyncIso: await _cache.loadLastSyncIso(),
      );
    }
  }
}
