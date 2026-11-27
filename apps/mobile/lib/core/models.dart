enum LessonStatus { upcoming, ongoing, completed, cancelled }

class TeacherLesson {
  final String entryId;
  final int dayOfWeek;
  final String dayName;
  final int periodNumber;
  final String periodName;
  final String startTime; // HH:MM:SS
  final String endTime; // HH:MM:SS
  final String subjectName;
  final String stageName;
  final String gradeName;
  final String classCode;
  final bool isCancelled;
  final bool isSubstitute;
  final String? assignmentDate; // for substitute overrides

  const TeacherLesson({
    required this.entryId,
    required this.dayOfWeek,
    required this.dayName,
    required this.periodNumber,
    required this.periodName,
    required this.startTime,
    required this.endTime,
    required this.subjectName,
    required this.stageName,
    required this.gradeName,
    required this.classCode,
    this.isCancelled = false,
    this.isSubstitute = false,
    this.assignmentDate,
  });

  factory TeacherLesson.fromJson(Map<String, dynamic> json) => TeacherLesson(
        entryId: json['entryId'] as String,
        dayOfWeek: json['dayOfWeek'] as int,
        dayName: json['dayName'] as String,
        periodNumber: json['periodNumber'] as int,
        periodName: json['periodName'] as String,
        startTime: json['startTime'] as String,
        endTime: json['endTime'] as String,
        subjectName: json['subjectName'] as String,
        stageName: json['stageName'] as String,
        gradeName: json['gradeName'] as String,
        classCode: json['classCode'] as String,
        isCancelled: json['isCancelled'] as bool? ?? false,
        isSubstitute: json['isSubstitute'] as bool? ?? false,
        assignmentDate: json['assignmentDate'] as String?,
      );

  Map<String, dynamic> toJson() => {
        'entryId': entryId,
        'dayOfWeek': dayOfWeek,
        'dayName': dayName,
        'periodNumber': periodNumber,
        'periodName': periodName,
        'startTime': startTime,
        'endTime': endTime,
        'subjectName': subjectName,
        'stageName': stageName,
        'gradeName': gradeName,
        'classCode': classCode,
        'isCancelled': isCancelled,
        'isSubstitute': isSubstitute,
        'assignmentDate': assignmentDate,
      };
}

int parseSecondsSinceMidnight(String hhmmss) {
  final parts = hhmmss.split(':');
  final h = parts.isNotEmpty ? int.tryParse(parts[0]) ?? 0 : 0;
  final m = parts.length > 1 ? int.tryParse(parts[1]) ?? 0 : 0;
  final s = parts.length > 2 ? int.tryParse(parts[2]) ?? 0 : 0;
  return h * 3600 + m * 60 + s;
}

LessonStatus computeLessonStatus(TeacherLesson lesson, DateTime now) {
  if (lesson.isCancelled) return LessonStatus.cancelled;
  final nowSec = now.hour * 3600 + now.minute * 60 + now.second;
  final startSec = parseSecondsSinceMidnight(lesson.startTime);
  final endSec = parseSecondsSinceMidnight(lesson.endTime);

  if (nowSec >= startSec && nowSec < endSec) return LessonStatus.ongoing;
  if (nowSec >= endSec) return LessonStatus.completed;
  return LessonStatus.upcoming;
}

String formatTimeShort(String hhmmss) {
  final parts = hhmmss.split(':');
  if (parts.length < 2) return hhmmss;
  final h = int.tryParse(parts[0]) ?? 0;
  final m = parts[1].padLeft(2, '0');
  final suffix = h >= 12 ? 'م' : 'ص';
  final h12 = h == 0 ? 12 : (h > 12 ? h - 12 : h);
  return '${h12.toString().padLeft(2, '0')}:$m $suffix';
}

String formatRemainingDurationAr(int seconds) {
  if (seconds <= 0) return 'الآن';
  final mins = seconds ~/ 60;
  final hrs = mins ~/ 60;
  final remMins = mins % 60;
  if (hrs > 0) return '$hrs ساعة و $remMins دقيقة';
  if (mins > 0) return '$mins دقيقة';
  return '$seconds ثانية';
}

class SchoolDayModel {
  final int dayOfWeek;
  final String nameAr;
  final int sortOrder;

  const SchoolDayModel({
    required this.dayOfWeek,
    required this.nameAr,
    required this.sortOrder,
  });

  factory SchoolDayModel.fromJson(Map<String, dynamic> json) => SchoolDayModel(
        dayOfWeek: json['dayOfWeek'] as int,
        nameAr: json['nameAr'] as String,
        sortOrder: json['sortOrder'] as int,
      );

  Map<String, dynamic> toJson() => {
        'dayOfWeek': dayOfWeek,
        'nameAr': nameAr,
        'sortOrder': sortOrder,
      };
}

class TeacherNotificationItem {
  final String id;
  final String type;
  final String title;
  final String body;
  final String? readAt;
  final String createdAt;

  const TeacherNotificationItem({
    required this.id,
    required this.type,
    required this.title,
    required this.body,
    required this.readAt,
    required this.createdAt,
  });

  bool get isRead => readAt != null && readAt!.isNotEmpty;

  factory TeacherNotificationItem.fromJson(Map<String, dynamic> json) =>
      TeacherNotificationItem(
        id: json['id'] as String,
        type: json['type'] as String,
        title: json['title'] as String,
        body: json['body'] as String,
        readAt: json['read_at'] as String?,
        createdAt: json['created_at'] as String,
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'type': type,
        'title': title,
        'body': body,
        'read_at': readAt,
        'created_at': createdAt,
      };
}

class LeaveRequestItem {
  final String id;
  final String category;
  final String leaveType;
  final String startDate;
  final String endDate;
  final String? notes;
  final String status;
  final String? rejectionReason;

  const LeaveRequestItem({
    required this.id,
    required this.category,
    required this.leaveType,
    required this.startDate,
    required this.endDate,
    required this.notes,
    required this.status,
    required this.rejectionReason,
  });

  factory LeaveRequestItem.fromJson(Map<String, dynamic> json) =>
      LeaveRequestItem(
        id: json['id'] as String,
        category: json['request_category'] as String? ?? 'leave',
        leaveType: json['leave_type'] as String? ?? 'عارضة',
        startDate: json['start_date'] as String,
        endDate: json['end_date'] as String,
        notes: json['notes'] as String?,
        status: json['status'] as String? ?? 'pending',
        rejectionReason: json['rejection_reason'] as String?,
      );
}

class NotificationPrefs {
  final bool remind10Min;
  final bool remind5Min;
  final bool scheduleChanges;
  final bool substituteAlerts;

  const NotificationPrefs({
    this.remind10Min = true,
    this.remind5Min = false,
    this.scheduleChanges = true,
    this.substituteAlerts = true,
  });
}

class TeacherProfileData {
  final String teacherId;
  final String profileId;
  final String fullName;
  final String email;
  final String? phone;
  final int weeklyQuota;
  final String schoolName;

  const TeacherProfileData({
    required this.teacherId,
    required this.profileId,
    required this.fullName,
    required this.email,
    required this.phone,
    required this.weeklyQuota,
    required this.schoolName,
  });

  factory TeacherProfileData.fromJson(Map<String, dynamic> json) =>
      TeacherProfileData(
        teacherId: json['teacherId'] as String,
        profileId: json['profileId'] as String,
        fullName: json['fullName'] as String,
        email: json['email'] as String,
        phone: json['phone'] as String?,
        weeklyQuota: json['weeklyQuota'] as int? ?? 18,
        schoolName: json['schoolName'] as String? ?? 'المدرسة الذكية النموذجية',
      );

  Map<String, dynamic> toJson() => {
        'teacherId': teacherId,
        'profileId': profileId,
        'fullName': fullName,
        'email': email,
        'phone': phone,
        'weeklyQuota': weeklyQuota,
        'schoolName': schoolName,
      };
}
