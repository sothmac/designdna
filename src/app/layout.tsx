import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";
import "./globals.css";

export const metadata: Metadata = { title: "DesignDNA — turn any website into a design system", description: "Local, deterministic design-system extraction. No AI, no accounts." };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = (await cookies()).get("dd-theme")?.value === "light" ? "light" : "dark";
  return (
    <html lang="en" data-theme={theme} suppressHydrationWarning>
      <body className="min-h-screen">
        <header className="sticky top-0 z-30 border-b border-line bg-canvas/85 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
            <Link href="/" className="flex items-center gap-2 font-medium tracking-tight">
              <span aria-hidden className="inline-block size-2.5 rounded-full bg-accent" />DesignDNA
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
        <footer className="border-t border-line">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-5 text-xs text-faint">
            <span>DesignDNA runs locally. Your analysis data stays on your machine.</span>
            <span className="shrink-0 tracking-wide">A Sothmac project</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
