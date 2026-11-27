import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:school_teacher_app/core/models.dart';
import 'package:school_teacher_app/features/auth/login_screen.dart';

void main() {
  test('computeLessonStatus classifies upcoming, ongoing, completed, and cancelled', () {
    const lesson = TeacherLesson(
      entryId: 'e1',
      dayOfWeek: 0,
      dayName: 'الأحد',
      periodNumber: 1,
      periodName: 'الحصة الأولى',
      startTime: '08:00:00',
      endTime: '08:45:00',
      subjectName: 'الرياضيات',
      stageName: 'الابتدائية',
      gradeName: 'الصف الأول الابتدائي',
      classCode: '1/1',
    );

    expect(
      computeLessonStatus(lesson, DateTime(2026, 11, 29, 7, 30)),
      LessonStatus.upcoming,
    );
    expect(
      computeLessonStatus(lesson, DateTime(2026, 11, 29, 8, 15)),
      LessonStatus.ongoing,
    );
    expect(
      computeLessonStatus(lesson, DateTime(2026, 11, 29, 9, 0)),
      LessonStatus.completed,
    );

    const cancelled = TeacherLesson(
      entryId: 'e2',
      dayOfWeek: 0,
      dayName: 'الأحد',
      periodNumber: 2,
      periodName: 'الحصة الثانية',
      startTime: '08:45:00',
      endTime: '09:30:00',
      subjectName: 'العلوم',
      stageName: 'الابتدائية',
      gradeName: 'الصف الأول الابتدائي',
      classCode: '1/1',
      isCancelled: true,
    );
    expect(
      computeLessonStatus(cancelled, DateTime(2026, 11, 29, 9, 0)),
      LessonStatus.cancelled,
    );
  });

  testWidgets('LoginScreen renders Arabic RTL credentials inputs', (tester) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: LoginScreen(),
        ),
      ),
    );
    expect(find.text('تسجيل دخول المدرس'), findsOneWidget);
    expect(find.text('البريد الإلكتروني'), findsOneWidget);
    expect(find.text('كلمة المرور'), findsOneWidget);
  });
}
