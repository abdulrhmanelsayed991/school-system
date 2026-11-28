import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "جدولي - المدرس",
  manifest: "/teacher/manifest.webmanifest",
  appleWebApp: { capable: true, title: "جدولي", statusBarStyle: "default" },
  icons: { icon: "/teacher/logo.svg", apple: "/teacher/icon-192.png" },
};

export const viewport: Viewport = {
  themeColor: "#1d4ed8",
  width: "device-width",
  initialScale: 1,
};

export default function TeacherLayout({ children }: { children: React.ReactNode }) {
  return <div dir="rtl" style={{ minHeight: "100vh", background: "#f1f5f9", color: "#0f172a" }}>{children}</div>;
}
