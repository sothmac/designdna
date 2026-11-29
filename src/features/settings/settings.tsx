"use client";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui";
import { api } from "@/lib/client";
import type { AppSettings } from "@/lib/settings";

const inp = "h-9 w-full rounded-md border border-line-strong bg-panel px-2 text-sm outline-none focus:border-accent";
const fmt = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.round(b / 1e3)} KB`);

export function Settings() {
  const [s, setS] = useState<AppSettings | null>(null);
  const [usage, setUsage] = useState<{ dbBytes: number; screenshotBytes: number; count: number } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const load = useCallback(() => api<typeof usage>("/api/storage").then(setUsage).catch(() => undefined), []);
  useEffect(() => { api<{ settings: AppSettings }>("/api/settings").then((d) => setS(d.settings)); void load(); }, [load]);
  if (!s) return null;
  const set = <K extends keyof AppSettings>(k: K, v: AppSettings[K]) => setS({ ...s, [k]: v });
  return (
    <main className="mx-auto max-w-2xl px-6 pb-24 pt-10">
      <h1 className="text-3xl font-medium tracking-tight">Settings</h1>
      <form className="mt-8 grid gap-5" onSubmit={async (e) => { e.preventDefault(); await api("/api/settings", { method: "PUT", body: JSON.stringify(s) }); document.documentElement.dataset.theme = s.theme; document.cookie = `dd-theme=${s.theme}; path=/; max-age=31536000; samesite=lax`; setMsg("Saved"); setTimeout(() => setMsg(null), 1500); }}>
        <label className="grid gap-1 text-sm">Default viewport<select className={inp} value={s.defaultViewport} onChange={(e) => set("defaultViewport", e.target.value as AppSettings["defaultViewport"])}>{["desktop", "laptop", "tablet", "mobile"].map((v) => <option key={v}>{v}</option>)}</select></label>
        <label className="grid gap-1 text-sm">Analysis depth<select className={inp} value={s.mode} onChange={(e) => set("mode", e.target.value as "quick" | "deep")}><option value="quick">Quick Scan</option><option value="deep">Deep Scan</option></select></label>
        <label className="grid gap-1 text-sm">Browser timeout (seconds)<input className={inp} type="number" min={5} max={180} value={s.timeoutMs / 1000} onChange={(e) => set("timeoutMs", Math.min(180000, Math.max(5000, Number(e.target.value) * 1000)))} /></label>
        <label className="grid gap-1 text-sm">Maximum analyzed elements<input className={inp} type="number" min={100} max={20000} step={100} value={s.maxElements} onChange={(e) => set("maxElements", Math.min(20000, Math.max(100, Number(e.target.value))))} /><span className="text-xs text-faint">Larger pages are sampled and you are told when it happens.</span></label>
        <label className="grid gap-1 text-sm">Screenshots<select className={inp} value={s.screenshots} onChange={(e) => set("screenshots", e.target.value as AppSettings["screenshots"])}><option value="viewport">Viewport only</option><option value="fullpage">Full page (capped at 12,000px)</option><option value="none">None</option></select></label>
        <label className="grid gap-1 text-sm">Export language<select className={inp} value={s.exportLanguage} onChange={(e) => set("exportLanguage", e.target.value as "en" | "tr")}><option value="en">English</option><option value="tr">Türkçe</option></select></label>
        <label className="grid gap-1 text-sm">Theme<select className={inp} value={s.theme} onChange={(e) => set("theme", e.target.value as "dark" | "light")}><option value="dark">Dark</option><option value="light">Light</option></select></label>
        <div className="flex items-center gap-3"><Button type="submit">Save settings</Button>{msg ? <span role="status" className="text-sm text-ok">{msg}</span> : null}</div>
      </form>
      <section className="mt-12 border-t border-line pt-8" aria-label="Local storage">
        <h2 className="text-lg font-medium">Local storage</h2>
        <p className="mt-1 text-sm text-dim">Everything is stored in the app&apos;s <code>data/</code> folder. No account, no cloud.</p>
        {usage ? <dl className="mt-4 grid grid-cols-3 gap-3 text-sm"><div className="rounded-ui border border-line p-3"><dt className="text-xs text-dim">Analyses</dt><dd className="tabular text-lg">{usage.count}</dd></div><div className="rounded-ui border border-line p-3"><dt className="text-xs text-dim">Database</dt><dd className="tabular text-lg">{fmt(usage.dbBytes)}</dd></div><div className="rounded-ui border border-line p-3"><dt className="text-xs text-dim">Screenshots</dt><dd className="tabular text-lg">{fmt(usage.screenshotBytes)}</dd></div></dl> : null}
        <div className="mt-4">{confirm ? <div className="flex items-center gap-2"><span className="text-sm text-danger">Delete all {usage?.count} analyses and screenshots? This cannot be undone.</span><Button variant="danger" onClick={async () => { await api("/api/storage", { method: "DELETE" }); setConfirm(false); await load(); }}>Delete everything</Button><Button variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button></div> : <Button variant="outline" disabled={!usage?.count} onClick={() => setConfirm(true)}>Clear all analyses…</Button>}</div>
      </section>
      <p className="mt-12 text-xs text-faint">DesignDNA makes no AI calls and asks for no API keys. Analysis is deterministic and runs entirely on this machine.</p>
    </main>
  );
}
