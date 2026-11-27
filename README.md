# نظام إدارة المدرسة والجدول الذكي
## School Management & Smart Timetable System

منصة متكاملة لإدارة مدرسة واحدة تتكون من:
- **لوحة تحكم الإدارة (`apps/web`)**: Next.js + React + TypeScript + Tailwind CSS (RTL Arabic)
- **تطبيق المدرسين (`apps/mobile`)**: Flutter / Dart (Android + iOS) مع دعم العمل دون اتصال (Offline Cache) وإشعارات FCM
- **محرك الجداول الذكي (`services/solver` + محرك TypeScript المدمج)**: Google OR-Tools CP-SAT + TS CSP Optimizer
- **قاعدة البيانات والخدمات الخلفية (`supabase`)**: PostgreSQL (25 جدولًا) + RLS + Triggers + Transactional RPCs + Edge Functions

## التوثيق الكامل
1. [المعمارية الهندسية](docs/01-architecture.md)
2. [مخطط قاعدة البيانات والعلاقات (ERD)](docs/02-database-erd.md)
3. [تدفق المستخدمين والصلاحيات ونظام التصميم](docs/03-user-flows-and-permissions.md)
4. [دليل التشغيل والإعداد والنشر](docs/04-setup-and-deployment-guide.md)
5. [سياسة النسخ الاحتياطي واستعادة البيانات](docs/05-backup-and-recovery.md)
6. [تقرير الاختبارات والتحقق](docs/06-testing-report.md)
