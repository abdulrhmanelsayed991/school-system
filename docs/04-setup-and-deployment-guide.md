# دليل التشغيل والإعداد والنشر — Setup, Deployment & Operations Guide

## 1. المتطلبات المسبقة والخدمات الخارجية المطلوبة

لتشغيل النظام في بيئة الإنتاج الفعلية ستحتاج إلى:
1. **مشروع Supabase** (خطة Free مجانية تكفي للبداية — انظر ملف النسخ الاحتياطي لفروق الخطط).
2. **مشروع Firebase** (خطة Spark مجانية لخدمة Push Notifications FCM).
3. **حساب Vercel** (خطة Hobby مجانية لاستضافة لوحة الإدارة Next.js).
4. **حساب GitHub** لربط المستودع بالتكامل المستمر والنشر.

---

## 2. إعداد قاعدة البيانات (Supabase Setup & Migrations)

1. أنشئ مشروعًا جديدًا في [Supabase](https://supabase.com/dashboard).
2. نفّذ ملفات الهجرة بالترتيب داخل **SQL Editor** (أو عبر Supabase CLI: `npx supabase db push`):
   - `supabase/migrations/202611270001_initial_schema.sql`
   - `supabase/migrations/202611270002_functions_and_triggers.sql`
   - `supabase/migrations/202611270003_rls_policies.sql`
   - `supabase/migrations/202611270004_seed_defaults.sql`
   - `supabase/migrations/202611270005_cron_and_helper_rpcs.sql`
3. (اختياري للتجربة) نفّذ `supabase/seed.sql` لإنشاء فصول تجريبية أولية.
4. فعّل **Realtime** على الجداول: `timetable_entries`, `timetable_versions`, `substitute_assignments`, `teacher_absences`, `leave_requests`.

---

## 3. إنشاء حساب المدير الأول بطريقة آمنة (First Admin Provisioning)

1. من لوحة Supabase افتح **Authentication -> Users -> Add User** وأنشئ حساب المدير (مثال: `admin@school.edu.eg`) واحفظ الـ `User UID`.
2. في **SQL Editor** نفّذ:
   ```sql
   INSERT INTO public.profiles (id, full_name, email, role, is_active)
   VALUES ('<USER_UID>', 'مدير المدرسة', 'admin@school.edu.eg', 'admin', true)
   ON CONFLICT (id) DO UPDATE SET role = 'admin', is_active = true;
   ```
3. لا تقم بتعيين دور `admin` من الواجهة أبدًا؛ المحفز `trg_prevent_profile_escalation` يمنع ذلك على مستوى قاعدة البيانات.

---

## 4. إعداد الإشعارات المجدولة وFirebase (FCM + Edge Functions)

1. أنشئ مشروعًا في [Firebase Console](https://console.firebase.google.com).
2. أضف تطبيق Android بالمعرف: `com.school.timetable.school_teacher_app` وحمّل ملف `google-services.json` وضعه في:
   `apps/mobile/android/app/google-services.json`
3. من **Project Settings -> Service Accounts -> Generate New Private Key** حمّل ملف JSON.
4. انشر دالتي Edge Functions على Supabase:
   ```bash
   npx supabase functions deploy generate-daily-reminders
   npx supabase functions deploy dispatch-notifications
   ```
5. أضف السر في Supabase Edge Function Secrets:
   ```bash
   npx supabase secrets set FIREBASE_SERVICE_ACCOUNT_JSON='<محتوى ملف Service Account JSON>'
   ```
6. أنشئ جدولة كل دقيقة (via `pg_cron` + `pg_net` في Supabase أو GitHub Actions / Cron خارجي) لاستدعاء:
   - `generate-daily-reminders` (كل 5 دقائق)
   - `dispatch-notifications` (كل دقيقة)

---

## 5. تشغيل ونشر الموقع (Next.js Admin Web + Vercel)

1. انسخ `apps/web/.env.example` إلى `apps/web/.env.local` واملأ:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (سري للخادم فقط)
2. التشغيل محليًا:
   ```bash
   cd apps/web
   npm install
   npm run dev
   ```
3. النشر على Vercel (Multi-Service عبر `vercel.json`):
   - اربط مستودع GitHub مباشرة في Vercel (اترك **Root Directory** على جذر المستودع `.` ليقرأ `vercel.json` تلقائيًا).
   - يدير `vercel.json` خدمتين في مشروع واحد:
     - `web` (`apps/web`, Next.js): متاح للجمهور على `/(.*)`
     - `solver` (`services/solver`, FastAPI + OR-Tools): خدمة داخلية مرتبطة بـ `web` عبر `SOLVER_URL`.
   - أضف متغيرات البيئة (Supabase + `SOLVER_API_SECRET` اختياريًا) في Vercel Project Settings (دون تعيين `SOLVER_URL` يدويًا لأن Vercel يحقنه تلقائيًا).
4. للتشغيل المحلي مع جميع الخدمات وحقن الربط تلقائيًا:
   ```bash
   vercel dev
   ```

---

## 6. بناء تطبيق الموبايل (Android APK/AAB و iOS)

1. ضع `google-services.json` في `apps/mobile/android/app/`.
2. لبناء APK للإصدار الفعلي مع حقن مفاتيح Supabase العامة فقط (بدون أي Service Role Key):
   ```bash
   cd apps/mobile
   flutter build apk --release \
     --dart-define=SUPABASE_URL=https://YOUR_PROJECT.supabase.co \
     --dart-define=SUPABASE_ANON_KEY=YOUR_ANON_KEY
   ```
3. لبناء Google Play App Bundle (AAB):
   ```bash
   flutter build appbundle --release \
     --dart-define=SUPABASE_URL=https://YOUR_PROJECT.supabase.co \
     --dart-define=SUPABASE_ANON_KEY=YOUR_ANON_KEY
   ```
4. **تجهيز iOS مستقبلًا**:
   - افتح المشروع على macOS: `cd apps/mobile/ios && pod install`.
   - ضع `GoogleService-Info.plist` داخل `apps/mobile/ios/Runner/`.
   - فعّل Push Notifications و Background Modes (Remote notifications) في Xcode Capabilities.
   - نفّذ `flutter build ipa --release --dart-define=...`.
