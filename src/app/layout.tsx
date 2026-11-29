import type { Metadata } from "next";
import { cookies } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";
import { copyFor, type Locale } from "@/lib/locales";
import "./globals.css";

export const metadata: Metadata = { title: "DesignDNA — turn any website into a design system", description: "Local, deterministic design-system extraction. No AI, no accounts." };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = (await cookies()).get("dd-theme")?.value === "light" ? "light" : "dark";
  const locale = ((await cookies()).get("dd-locale")?.value ?? "en") as Locale;
  const t = copyFor(locale);
  return (
    <html lang={locale} data-theme={theme} suppressHydrationWarning>
      <body className="min-h-screen">
        <div aria-hidden className="ambient ambient-one" />
        <div aria-hidden className="ambient ambient-two" />
        <div aria-hidden className="chrome-ribbon ribbon-top" />
        <div aria-hidden className="chrome-ribbon ribbon-bottom" />
        <header className="sticky top-0 z-30 px-4 pt-4">
          <div className="liquid-panel mx-auto flex h-15 max-w-6xl items-center justify-between px-5 sm:px-7">
            <Link href="/" className="relative z-10 flex items-center" aria-label="DesignDNA home">
              <Image src="/brand/designdna-chrome-helix-v2.png" alt="DesignDNA" width={180} height={60} priority className="h-10 w-auto object-contain" />
            </Link>
            <nav className="flex items-center gap-1 text-sm text-dim" aria-label="Primary">
              <Link className="rounded-xl px-3 py-1.5 transition-all hover:bg-white/10 hover:text-fg" href="/">{t.extract}</Link>
              <Link className="rounded-xl px-3 py-1.5 transition-all hover:bg-white/10 hover:text-fg" href="/library">{t.library}</Link>
              <Link className="rounded-xl px-3 py-1.5 transition-all hover:bg-white/10 hover:text-fg" href="/settings">{t.settings}</Link>
              <ThemeToggle initial={theme} />
            </nav>
          </div>
        </header>
        {children}
        <footer className="border-t border-white/10 bg-canvas/50 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-5 text-xs text-faint">
            <span>DesignDNA runs locally. Your analysis data stays on your machine.</span>
            <span className="shrink-0 tracking-[0.18em] text-dim">A SOTHMAC PROJECT</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
