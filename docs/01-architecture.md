# المعمارية الهندسية للنظام — School Management & Smart Timetable System

## 1. نظرة عامة على البنية (System Architecture)

النظام مصمم لمدرسة واحدة كمنصة متكاملة (**Single-School Multi-Surface Platform**) تعتمد على قاعدة بيانات مركزية مشتركة في **PostgreSQL / Supabase** وتخدم واجهتين رئيسيتين:
1. **لوحة تحكم الإدارة (Admin Web App)**: Next.js 15+ (App Router), React, TypeScript, Tailwind CSS (RTL Arabic), مستضافة على Vercel.
2. **تطبيق المدرسين (Teacher Mobile App)**: Flutter / Dart (Android أساسي + iOS جاهز), RTL بالكامل، مع تخزين محلي (Offline Cache) وتكامل FCM.
3. **محرك الجداول الذكي (Smart Timetable Engine)**:
   - محرك **Constraint Programming (CP-SAT / CSP)** مبني بنموذجين متكاملين:
     - خدمة Python (`ortools` CP-SAT) للاستدعاء عبر API أو كـ Vercel Python Serverless Function / Solver Worker.
     - محرك TypeScript Constraint Solver (Backtracking + MRV + Forward Checking + Tabu/Simulated Annealing Local Search) مدمج داخل Next.js API Routes ليعمل فورياً بدون اعتماديات خارجية عند غياب خادم Python.
4. **نظام الإشعارات المجدولة (Notification & Reminder Pipeline)**:
   - **Supabase Edge Functions + pg_cron / Scheduler** + **Firebase Cloud Messaging (FCM v1 HTTP API)**.
   - يعتمد توقيت المدرسة الرسمي (`Africa/Cairo`) مع مراعاة التوقيت الصيفي تلقائيًا عبر IANA Timezone.

```mermaid
flowchart TB
    subgraph Clients["الواجهات (Clients)"]
        Web["موقع الإدارة (Next.js / Vercel)\nAdmin Dashboard + Timetable Studio + Reports + AI Assistant"]
        Mobile["تطبيق المدرسين (Flutter Android / iOS)\nTimeline + Weekly + Notifications + Offline Cache"]
    end

    subgraph Backend["الخدمات الخلفية وقاعدة البيانات (Supabase + Serverless)"]
        Auth["Supabase Auth (JWT + Role Claims)"]
        DB["PostgreSQL + RLS + Triggers + Audit Logs"]
        Realtime["Supabase Realtime (Live Classes + Schedule Sync)"]
        Storage["Supabase Storage (Exports / School Logo)"]
        Edge["Supabase Edge Functions\n(Reminder Dispatcher + Schedule Sync + AI Query)"]
        Cron["pg_cron / Scheduled Trigger (Every 1 min)"]
    end

    subgraph Engines["المحركات والتكاملات الخارجية"]
        Solver["Smart Timetable Engine\n(OR-Tools CP-SAT / TS CSP Optimizer)"]
        FCM["Firebase Cloud Messaging (FCM v1)"]
    end

    Web -->|HTTPS / SSR + Server Actions| Auth
    Web -->|Supabase Client + RLS| DB
    Web -->|Realtime Subscriptions| Realtime
    Web -->|Solve Request| Solver
    Mobile -->|HTTPS + JWT| Auth
    Mobile -->|RLS Read/Write| DB
    Mobile -->|Realtime Updates| Realtime
    Mobile -->|Register Token| DB
    Cron -->|Trigger Every Minute| Edge
    Edge -->|Query Pending Reminders| DB
    Edge -->|Send Push| FCM
    FCM -->|Push Notification (Background/Terminated)| Mobile
```

---

## 2. هيكل المستودع (Monorepo Structure)

```text
D:\school\
├── apps\
│   ├── web\                      # Next.js (App Router, TypeScript, Tailwind CSS)
│   │   ├── src\app\              # الصفحات والـ API Routes
│   │   ├── src\components\       # مكونات Design System ولوحة الإدارة ومحرر الجداول
│   │   ├── src\lib\              # Supabase clients, Timetable Engine, Excel/PDF, AI Assistant
│   │   └── tests\                # اختبارات Vitest + Playwright/Integration
│   └── mobile\                   # Flutter App (Android + iOS ready)
│       ├── lib\
│       │   ├── core\             # Theme (RTL), Supabase config, Local cache, FCM service
│       │   ├── features\         # Splash, Auth, Today Timeline, Weekly, Notifications, Leave, Profile
│       │   └── main.dart
│       └── test\                 # Flutter unit & widget tests
├── services\
│   └── solver\                   # Python Google OR-Tools CP-SAT microservice + tests
├── supabase\
│   ├── migrations\               # SQL Migrations (Schema, Constraints, Triggers, Functions, RLS)
│   ├── seed.sql                  # بيانات أولية اختيارية للاختبار
│   └── functions\                # Edge Functions (send-reminders, notify-schedule-change)
├── docs\                         # التوثيق الهندسي، ERD، التشغيل، الاختبارات، النسخ الاحتياطي
└── README.md
```

---

## 3. معمارية الأمان والصلاحيات (Security Architecture)

1. **التحقق من الهوية (Authentication)**:
   - Supabase Auth بالبريد الإلكتروني وكلمة المرور (أو اسم المستخدم المحوّل داخليًا إلى صيغة بريد موثقة للمدرسة).
   - **لا يُخزّن أي سر (Service Role Key / FCM Private Key)** في Frontend أو في تطبيق Flutter نهائيًا.
2. **التفويض (Authorization / RBAC + RLS)**:
   - الأدوار محفوظة في جدول `profiles` (`admin`, `teacher`) ولا يمكن للمستخدم العادي تعديل عمود `role` أو `is_active` (محمي عبر RLS + Trigger `prevent_role_escalation`).
   - **Row Level Security (RLS)** مفعّلة على **جميع** الجداول الـ 23+:
     - المدير (`is_admin()`): صلاحية كاملة على بيانات المدرسة عبر سياسات دقيقة.
     - المدرس (`is_active_teacher()`): يقرأ حصصه **المنشورة فقط** (`publication_status = 'published'`), وإشعاراته الخاصة، وطلبات إجازته الخاصة، وتفضيلات إشعاراته، وأجهزة الإشعارات الخاصة به.
     - يمنع المدرس تمامًا من قراءة جداول أو بيانات مدرس آخر أو مسودات الجداول أو سجل التعديلات.
3. **إنشاء الحسابات (Admin Provisioning)**:
   - يتم إنشاء حساب المدرس عبر Next.js Server API Route يستخدم `SUPABASE_SERVICE_ROLE_KEY` بعد التحقق من جلسة المدير من الخادم (`getUser()` + فحص `profiles.role === 'admin'`).
4. **Rate Limiting & Audit Logging**:
   - تسجيل تلقائي في `audit_logs` عند كل تعديل على الجداول، البدلاء، الإجازات، الإعدادات، أو الحسابات.
   - حماية نقاط النهاية الحساسة (تسجيل الدخول، إنشاء الجداول، استدعاء المساعد الذكي، استيراد Excel) بحد معدل طلبات (Rate Limiter).

---

## 4. معمارية محرك الجداول الذكي (Smart Timetable Engine)

- **المدخلات**: الأيام الدراسية الفعالة، الفترات الزمنية (باستثناء الاستراحات)، الفصول، المواد المطلوبة لكل فصل (`class_subject_requirements` / `grade_subjects`)، المدرسين المؤهلين والمسندين، نصاب كل مدرس، أوقات التوافر، الحصص المثبتة (`is_locked = true`)، والإجازات/الأيام المستثناة.
- **القيود الصلبة (Hard Constraints)**:
  1. منع تعارض المدرس: $\sum \text{teacher at }(d, p) \le 1$.
  2. منع تعارض الفصل: $\sum \text{class at }(d, p) \le 1$.
  3. توافق الإسناد: لا يدرّس المدرس إلا مادة مؤهل لها وفي فصل مسند إليه.
  4. توافر المدرس: لا يُوزع المدرس في يوم أو حصة غير متاح بها.
  5. النصاب الأسبوعي: إجمالي حصص المدرس $\le \text{weekly\_quota}$.
  6. الحصص المثبتة: تُحجز أولًا ولا تُعدّل أثناء إعادة التوليد الجزئي.
  7. عدم التوزيع في الاستراحات أو العطلات الرسمية.
- **دالة التحسين المرنة (Soft Constraints / Objectives)**:
  - توازن توزيع حصص المادة على مدار الأسبوع.
  - تقليل تكرار المادة الواحدة في نفس اليوم للفصل (قابل للتفعيل/التعطيل من إعدادات المدرسة).
  - تقليل الفجوات (Gaps) بين حصص المدرس اليومية.
  - توزيع عادل للحصة الأولى والأخيرة.
- **تقارير الفشل الذكية (Diagnostics)**:
  - قبل وأثناء الحل، يفحص المحرك الجدوى الرياضية (Feasibility Pre-Check): نقص ساعات التوافر مقابل النصاب، مادة بلا مدرس مسند، عدد الحصص المطلوبة > عدد الفترات المتاحة للفصل، أو تعارض حصة مثبتة.
  - عند العجز، يرجع قائمة تفصيلية بالحصة المتعذرة والسبب الدقيق واقتراحات عملية قابلة للتنفيذ.

---

## 5. معمارية الإشعارات والتوقيت (FCM + Egypt Timezone)

- المنطقة الزمنية الافتراضية في `school_settings.timezone`: `Africa/Cairo`.
- كل حصة منشورة ينتج عنها سجل تذكير في `notifications` أو `scheduled_reminders` بمفتاح عدم تكرار فريد `idempotency_key` مثل:
  `reminder:{entry_id}:{occurrence_date}:{offset_minutes}` (مع قيمة `10` أو `5` دقائق).
- عند تعديل موعد حصة أو إلغائها أو تعيين بديل:
  - تُلغى التذكيرات `pending` المرتبطة بالحصة القديمة (`status = 'cancelled'`).
  - تُنشأ تذكيرات جديدة للحصة المعدلة أو البديل.
  - يُرسل إشعار فوري (`schedule_updated` / `class_cancelled` / `substitute_assigned`) عبر FCM إلى أجهزة المدرس المتأثر فقط.
- يعمل مجدول الإشعارات كل دقيقة (Edge Function `dispatch-notifications`) لقراءة الإشعارات التي حان وقتها (`scheduled_for <= now()` و `status = 'pending'`) وإرسالها عبر FCM v1 مع إعادة المحاولة عند الفشل المؤقت وتسجيل النتيجة (`sent` / `failed`).

---

## 6. النسخ الاحتياطي واستعادة البيانات (Backup & Recovery)

| الميزة | خطة Supabase Free | خطة Supabase Pro ($25/شهريًا) |
|---|---|---|
| النسخ الاحتياطي التلقائي اليومي | غير مفعّل تلقائيًا (يتطلب تصديرًا دوريًا عبر `pg_dump` / GitHub Actions) | متاح تلقائيًا (Daily Backups لمدة 7 أيام) |
| Point-in-Time Recovery (PITR) | غير متاح | متاح كإضافة (Add-on) |
| نسخ الجداول التاريخية داخل التطبيق | مفعّل مجانًا بالكامل عبر `timetable_versions` و `audit_logs` | مفعّل مجانًا بالكامل |
| تصدير JSON/SQL/Excel احتياطي | مفعّل من لوحة الإدارة + سكريبت CLI | مفعّل |
