import type { Metadata } from "next";
import { Cairo, IBM_Plex_Sans_Arabic } from "next/font/google";
import "./globals.css";

const cairo = Cairo({
  subsets: ["arabic", "latin"],
  variable: "--font-cairo",
  weight: ["400", "500", "600", "700", "800"],
});

const ibmArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  variable: "--font-ibm-arabic",
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "منصة إدارة المدرسة والجدول الذكي",
  description: "نظام متكامل لإدارة المدرسة والجداول الذكية والغياب والإشعارات",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ar" dir="rtl" className={`${cairo.variable} ${ibmArabic.variable}`}>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
