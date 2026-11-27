import 'dart:convert';
import 'package:shared_preferences/shared_preferences.dart';
import 'models.dart';

class LocalCache {
  static const _kSchedule = 'cached_schedule_v1';
  static const _kDays = 'cached_days_v1';
  static const _kProfile = 'cached_profile_v1';
  static const _kNotifications = 'cached_notifs_v1';
  static const _kLastSync = 'cached_last_sync_v1';

  Future<void> saveBundle({
    required TeacherProfileData profile,
    required List<SchoolDayModel> days,
    required List<TeacherLesson> lessons,
    required List<TeacherNotificationItem> notifications,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kProfile, jsonEncode(profile.toJson()));
    await prefs.setString(
      _kDays,
      jsonEncode(days.map((d) => d.toJson()).toList()),
    );
    await prefs.setString(
      _kSchedule,
      jsonEncode(lessons.map((l) => l.toJson()).toList()),
    );
    await prefs.setString(
      _kNotifications,
      jsonEncode(notifications.map((n) => n.toJson()).toList()),
    );
    await prefs.setString(_kLastSync, DateTime.now().toIso8601String());
  }

  Future<TeacherProfileData?> loadProfile() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_kProfile);
    if (raw == null) return null;
    return TeacherProfileData.fromJson(jsonDecode(raw) as Map<String, dynamic>);
  }

  Future<List<SchoolDayModel>> loadDays() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_kDays);
    if (raw == null) return [];
    final list = jsonDecode(raw) as List<dynamic>;
    return list
        .map((e) => SchoolDayModel.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<List<TeacherLesson>> loadLessons() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_kSchedule);
    if (raw == null) return [];
    final list = jsonDecode(raw) as List<dynamic>;
    return list
        .map((e) => TeacherLesson.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<List<TeacherNotificationItem>> loadNotifications() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_kNotifications);
    if (raw == null) return [];
    final list = jsonDecode(raw) as List<dynamic>;
    return list
        .map((e) => TeacherNotificationItem.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<String?> loadLastSyncIso() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_kLastSync);
  }

  Future<void> clearAll() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_kProfile);
    await prefs.remove(_kDays);
    await prefs.remove(_kSchedule);
    await prefs.remove(_kNotifications);
    await prefs.remove(_kLastSync);
  }
}
