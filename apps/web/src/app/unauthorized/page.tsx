import Link from "next/link";
import { ShieldAlert } from "lucide-react";

export default function UnauthorizedPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0F172A] p-6 text-center text-white">
      <ShieldAlert className="mb-4 h-16 w-16 text-red-400" />
      <h1 className="text-2xl font-bold">غير مصرح لك بدخول لوحة الإدارة</h1>
      <p className="mt-2 max-w-md text-sm text-slate-300">
        هذا الحساب ليس لديه صلاحية مدير مدرسة نشط. يرجى استخدام تطبيق الموبايل للمدرسين أو التواصل مع مدير المدرسة.
      </p>
      <Link
        href="/login"
        className="mt-6 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
      >
        العودة إلى صفحة تسجيل الدخول
      </Link>
    </div>
  );
}
