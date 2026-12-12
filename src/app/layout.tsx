import type { Metadata, Viewport } from "next";
import { BRAND_CONFIG } from "@/config/brand";
import "./globals.css";

export const metadata: Metadata = {
  title: `${BRAND_CONFIG.name} — Verified College Audio & Video Hangouts`,
  description: BRAND_CONFIG.description,
};

export const viewport: Viewport = {
  themeColor: "#0B0A16",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-canvas font-sans text-slate-100 antialiased selection:bg-violet-500/30 selection:text-violet-200">
        {children}
      </body>
    </html>
  );
}
