"use client";
import { ArrowRight, ChevronDown, Layers3, Link2, Loader2, Sparkles, Zap } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, cx } from "@/components/ui";
import { api } from "@/lib/client";
import type { AppSettings } from "@/lib/settings";
import type { AnalysisRow } from "@/database/analyses";

const SCOPES = [
  { id: "quick", label: "Quick Scan", desc: "Desktop · colors, typography, spacing, variables, tokens, DESIGN.md, Tailwind v4", icon: Zap },
  { id: "deep", label: "Deep Scan", desc: "4 viewports · + layout, components, interaction states, motion, responsive, effects, full package", icon: Layers3 },
] as const;

const inp = "h-9 w-full rounded-xl border border-line-strong bg-white/5 px-2 text-sm outline-none backdrop-blur focus:border-accent";
function Field({ label, children }: { label: string; children: React.ReactNode }) { return <label className="grid gap-1 text-xs text-dim">{label}{children}</label>; }

export function Home() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [recent, setRecent] = useState<AnalysisRow[] | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ settings: AppSettings }>("/api/settings").then((d) => setSettings(d.settings)).catch(() => undefined);
    api<{ analyses: AnalysisRow[] }>("/api/analyses").then((d) => setRecent(d.analyses.slice(0, 4))).catch(() => setRecent([]));
  }, []);

  const set = <K extends keyof AppSettings>(k: K, v: AppSettings[K]) => setSettings((s) => (s ? { ...s, [k]: v } : s));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setBusy(true); setError(null);
    try {
      const analysisSettings: Partial<AppSettings> = { ...settings };
      delete analysisSettings.theme;
      const { id } = await api<{ id: string }>("/api/analyses", { method: "POST", body: JSON.stringify({ url, settings: analysisSettings }) });
      router.push(`/analysis/${id}`);
    } catch (err) { setError((err as Error).message); setBusy(false); }
  }

  return (
    <main className="page-enter mx-auto max-w-5xl px-6 pb-24 pt-16 sm:pt-24">
      <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/8 px-4 py-2 text-sm text-dim backdrop-blur"><Sparkles size={15} className="chrome-text" /> Local, deterministic design intelligence</div>
      <h1 className="chrome-text max-w-4xl font-serif text-5xl font-medium leading-[.98] tracking-[-.055em] sm:text-7xl">Read the DNA of any<br className="hidden sm:block" /> interface.</h1>
      <p className="mt-6 max-w-2xl text-base leading-7 text-dim sm:text-lg">Paste a URL. DesignDNA renders it locally, measures real CSS, then distils its visual genome into tokens, a Tailwind v4 theme and a DESIGN.md your coding tools can follow.</p>

      <form onSubmit={submit} className="mt-10" aria-label="Analyze a website">
        <label htmlFor="url" className="sr-only">Website URL</label>
        <div className={cx("liquid-panel liquid-input flex flex-col gap-2 p-2 sm:flex-row", url && "url-filled")}>
          <div className="relative z-10 flex min-w-0 flex-1 items-center"><Link2 size={21} className="ml-4 shrink-0 text-dim" /><input id="url" name="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="" autoFocus autoComplete="off" spellCheck={false} inputMode="url"
            className="h-16 min-w-0 flex-1 bg-transparent px-4 font-mono text-base outline-none" /><span aria-hidden className="type-placeholder">https://example.com</span></div>
          <Button type="submit" disabled={busy || !url.trim() || !settings} className="chrome-button relative z-10 h-16 px-8 text-base">
            {busy ? <Loader2 className="animate-spin" size={18} /> : null}Analyze Website{!busy ? <ArrowRight size={18} /> : null}
          </Button>
        </div>
        {error ? <p role="alert" className="mt-3 rounded-ui border border-danger/40 px-3 py-2 text-sm text-danger">{error}</p> : null}

        <div className="mt-5 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Analysis scope">
          {SCOPES.map((s) => (
            <button key={s.id} type="button" role="radio" aria-checked={settings?.mode === s.id} onClick={() => set("mode", s.id)}
            className={cx("liquid-panel min-h-32 border p-5 text-left", settings?.mode === s.id ? "border-white/80 bg-white/15" : "") }>
              <div className="relative z-10 flex items-start gap-4"><span className="grid size-12 shrink-0 place-items-center rounded-2xl border border-white/15 bg-white/10 text-fg shadow-inner"><s.icon size={23} /></span><span><span className="block text-xl font-semibold tracking-tight">{s.label}</span><span className="mt-1 block text-sm leading-5 text-dim">{s.desc}</span></span></div>
            </button>
          ))}
        </div>

        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="mt-5 flex items-center gap-2 text-sm text-dim transition-colors hover:text-fg">
          <ChevronDown size={14} className={cx("transition-transform", open && "rotate-180")} />Analysis settings
        </button>
        {open && settings ? (
          <div className="glass mt-3 grid gap-3 rounded-2xl p-4 sm:grid-cols-2">
            <Field label="Default viewport"><select value={settings.defaultViewport} onChange={(e) => set("defaultViewport", e.target.value as AppSettings["defaultViewport"])} className={inp}>{["desktop", "laptop", "tablet", "mobile"].map((v) => <option key={v}>{v}</option>)}</select></Field>
            <Field label="Browser timeout (s)"><input type="number" min={5} max={180} value={settings.timeoutMs / 1000} onChange={(e) => set("timeoutMs", Math.min(180000, Math.max(5000, Number(e.target.value) * 1000)))} className={inp} /></Field>
            <Field label="Max analyzed elements"><input type="number" min={100} max={20000} step={100} value={settings.maxElements} onChange={(e) => set("maxElements", Math.min(20000, Math.max(100, Number(e.target.value))))} className={inp} /></Field>
            <Field label="Screenshots"><select value={settings.screenshots} onChange={(e) => set("screenshots", e.target.value as AppSettings["screenshots"])} className={inp}><option value="viewport">Viewport</option><option value="fullpage">Full page</option><option value="none">None</option></select></Field>
            <Field label="Export language"><select value={settings.exportLanguage} onChange={(e) => set("exportLanguage", e.target.value as "en" | "tr")} className={inp}><option value="en">English</option><option value="tr">Türkçe</option></select></Field>
            <p className="self-end text-xs text-faint">Quick Scan uses the default viewport; Deep Scan samples all four.</p>
          </div>
        ) : null}
      </form>

      <section className="mt-16" aria-label="Recent analyses">
        <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-medium text-dim">Recent</h2>{recent && recent.length ? <Link href="/library" className="text-sm text-dim hover:text-fg">Library →</Link> : null}</div>
        {recent === null ? null : recent.length === 0 ? (
          <div className="rounded-ui border border-dashed border-line-strong px-4 py-6 text-sm text-dim">Nothing analyzed yet. Your analyses are saved on this machine and will appear here.</div>
        ) : (
          <ul className="glass divide-y divide-line overflow-hidden rounded-2xl">
            {recent.map((r) => (
              <li key={r.id}><Link href={`/analysis/${r.id}`} className="flex items-center gap-4 px-4 py-3 hover:bg-raised">
                <div className="flex gap-0.5">{r.palette.slice(0, 5).map((c) => <span key={c} className="size-3.5 rounded-sm border border-line-strong" style={{ background: c }} />)}{r.palette.length === 0 ? <span className="size-3.5 rounded-sm border border-dashed border-line-strong" /> : null}</div>
                <span className="min-w-0 flex-1 truncate font-mono text-[13px]">{r.finalUrl ?? r.url}</span>
                <span className="text-xs text-dim">{r.status}</span>
              </Link></li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
