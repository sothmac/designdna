"use client";
import { useMemo, useState } from "react";
import type { AnalysisResult } from "@/schemas/analysis";
import { Prov, Section, mono } from "@/components/ui";
import { safeColor, safeCss } from "@/lib/safe-css";

export function TokenPreview({ t }: { t: AnalysisResult["tokens"]["tokens"][number] }) {
  if (t.type === "color") return <span className="inline-block size-6 rounded-md border border-line-strong" style={{ background: safeColor(t.css) }} />;
  if (t.type === "gradient") return <span className="inline-block h-6 w-12 rounded-md border border-line-strong" style={{ background: safeCss(t.css, "transparent") }} />;
  if (t.type === "shadow") return <span className="inline-block h-6 w-12 rounded-md bg-panel" style={{ boxShadow: safeCss(t.css, "none") }} />;
  if (t.path.startsWith("radius.")) return <span className="inline-block size-6 border-2 border-accent" style={{ borderRadius: safeCss(t.css, "0") }} />;
  if (t.type === "typography") { const v = t.value as { fontSize: string; fontWeight: number }; return <span style={{ fontWeight: v.fontWeight }}>Aa</span>; }
  if (t.type === "dimension" && /^spacing\./.test(t.path)) return <span className="inline-block h-2 rounded-sm bg-accent" style={{ width: Math.min(120, parseFloat(t.css) * (/rem$/.test(t.css) ? 16 : 1)) }} />;
  return null;
}

export function TokensTab({ r }: { r: AnalysisResult }) {
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("all");
  const groups = useMemo(() => ["all", ...new Set(r.tokens.tokens.map((t) => t.path.split(".")[0]!))], [r]);
  const rows = r.tokens.tokens.filter((t) => (group === "all" || t.path.startsWith(group + ".")) && (!q || t.path.includes(q.toLowerCase()) || t.css.toLowerCase().includes(q.toLowerCase())));
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter tokens…" aria-label="Filter tokens" className="h-9 w-64 rounded-md border border-line-strong bg-panel px-3 text-sm outline-none focus:border-accent" />
        {groups.map((g) => <button key={g} onClick={() => setGroup(g)} className={`rounded-full border px-3 py-1 text-xs ${group === g ? "border-accent text-fg" : "border-line text-dim hover:text-fg"}`}>{g}</button>)}
      </div>
      <div className="mt-4 divide-y divide-line rounded-ui border border-line">
        {rows.map((t) => (
          <details key={t.path} className="group">
            <summary className="flex cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-raised">
              <span className="flex w-14 justify-center"><TokenPreview t={t} /></span>
              <code className="min-w-0 flex-1 truncate text-[13px]">{t.path}</code>
              <span className={`${mono} hidden max-w-[40%] truncate text-dim md:block`}>{t.css}</span>
              <Prov value={t.provenance} confidence={t.confidence} />
            </summary>
            <div className="space-y-2 bg-panel px-4 py-3 text-sm">
              <p className="text-dim">{t.description}</p>
              <p className={mono}>css: {t.css}</p>
              <p className="text-xs text-faint">Source: engine <b>{t.source.engine}</b> · ref <code>{t.source.ref}</code> · measured {t.source.measured.slice(0, 4).join("; ")}</p>
              {t.modes ? <p className="text-xs">Modes: {Object.entries(t.modes).map(([m, v]) => `${m}: ${v.css} (${v.source})`).join("; ")}</p> : null}
            </div>
          </details>
        ))}
        {rows.length === 0 ? <p className="p-4 text-sm text-dim">No tokens match.</p> : null}
      </div>
      <Section title="Not determined" hint="These were deliberately left empty because the analysis could not establish them reliably.">
        {r.tokens.unresolved.length === 0 ? <p className="text-sm text-dim">Everything requested was determined.</p> : (
          <ul className="space-y-1.5 text-sm">{r.tokens.unresolved.map((u) => <li key={u.path}><code className="text-fg">{u.path}</code> <span className="text-dim">— {u.reason}</span></li>)}</ul>
        )}
      </Section>
      <p className="mt-4 text-xs text-faint">Confidence values are heuristic scores between 0 and 1, not calibrated probabilities.</p>
    </div>
  );
}
