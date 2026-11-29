import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { DnaMark } from "@/components/dna-mark";
import { ThemeToggle } from "@/components/theme-toggle";
import "./globals.css";

export const metadata: Metadata = { title: "DesignDNA — turn any website into a design system", description: "Local, deterministic design-system extraction. No AI, no accounts." };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = (await cookies()).get("dd-theme")?.value === "light" ? "light" : "dark";
  return (
    <html lang="en" data-theme={theme} suppressHydrationWarning>
      <body className="min-h-screen">
        <div aria-hidden className="ambient ambient-one" />
        <div aria-hidden className="ambient ambient-two" />
        <header className="sticky top-0 z-30 border-b border-white/10 bg-canvas/70 backdrop-blur-xl">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
            <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
              <DnaMark /> <span>Design<span className="text-accent">DNA</span></span>
            </Link>
            <nav className="flex items-center gap-1 text-sm text-dim" aria-label="Primary">
              <Link className="rounded-md px-3 py-1.5 hover:bg-raised hover:text-fg" href="/">Extract</Link>
              <Link className="rounded-md px-3 py-1.5 hover:bg-raised hover:text-fg" href="/library">Library</Link>
              <Link className="rounded-md px-3 py-1.5 hover:bg-raised hover:text-fg" href="/settings">Settings</Link>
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
