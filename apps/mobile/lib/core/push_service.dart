import 'dart:io';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  try {
    await Firebase.initializeApp();
  } catch (_) {}
}

class PushService {
  static final FlutterLocalNotificationsPlugin _localNotifications =
      FlutterLocalNotificationsPlugin();
  static bool _firebaseReady = false;

  static Future<void> initialize() async {
    const androidInit = AndroidInitializationSettings('@mipmap/ic_launcher');
    const iosInit = DarwinInitializationSettings();
    await _localNotifications.initialize(
      const InitializationSettings(android: androidInit, iOS: iosInit),
    );

    const channel = AndroidNotificationChannel(
      'school_timetable_high',
      'تنبيهات الحصص والجدول',
      description: 'تذكيرات الحصص وتعديلات الجدول المدرسي',
      importance: Importance.max,
    );

    final androidPlugin = _localNotifications
        .resolvePlatformSpecificImplementation<
            AndroidFlutterLocalNotificationsPlugin>();
    await androidPlugin?.createNotificationChannel(channel);
    await androidPlugin?.requestNotificationsPermission();

    try {
      await Firebase.initializeApp();
      _firebaseReady = true;
      FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);

      final messaging = FirebaseMessaging.instance;
      await messaging.requestPermission(
        alert: true,
        badge: true,
        sound: true,
      );

      FirebaseMessaging.onMessage.listen((RemoteMessage message) {
        final notif = message.notification;
        if (notif != null) {
          _localNotifications.show(
            notif.hashCode,
            notif.title ?? 'إشعار مدرسي',
            notif.body ?? '',
            const NotificationDetails(
              android: AndroidNotificationDetails(
                'school_timetable_high',
                'تنبيهات الحصص والجدول',
                importance: Importance.max,
                priority: Priority.high,
              ),
              iOS: DarwinNotificationDetails(),
            ),
          );
        }
      });
    } catch (e) {
      // Gracefully skipped until google-services.json / GoogleService-Info.plist is configured
      debugPrint('Firebase Messaging initialization skipped: $e');
    }
  }

  static Future<void> registerDeviceToken(String profileId) async {
    if (!_firebaseReady) return;
    try {
      final token = await FirebaseMessaging.instance.getToken();
      if (token == null || token.isEmpty) return;

      final platform = Platform.isIOS
          ? 'ios'
          : (Platform.isAndroid ? 'android' : 'web');

      await Supabase.instance.client.from('notification_devices').upsert({
        'profile_id': profileId,
        'fcm_token': token,
        'platform': platform,
        'is_active': true,
        'last_seen_at': DateTime.now().toIso8601String(),
      }, onConflict: 'fcm_token');

      FirebaseMessaging.instance.onTokenRefresh.listen((newToken) async {
        await Supabase.instance.client.from('notification_devices').upsert({
          'profile_id': profileId,
          'fcm_token': newToken,
          'platform': platform,
          'is_active': true,
          'last_seen_at': DateTime.now().toIso8601String(),
        }, onConflict: 'fcm_token');
      });
    } catch (e) {
      debugPrint('Failed to register FCM token: $e');
    }
  }
}
