"use client";
import type { AnalysisResult } from "@/schemas/analysis";
import { Empty, Section, Stat } from "@/components/ui";
import { safeColor } from "@/lib/safe-css";

export function NotRun({ what }: { what: string }) {
  return <Empty title={`${what} was not analyzed`}>This analysis used Quick Scan. Run a Deep Scan to include {what.toLowerCase()}.</Empty>;
}

export function OverviewTab({ id, r, onJump }: { id: string; r: AnalysisResult; onJump: (t: string) => void }) {
  const shot = r.screenshots[0];
  const primary = r.tokens.tokens.find((t) => t.path === "color.brand.primary");
  const warnings = [...r.meta.warnings, ...(r.meta.inaccessibleStylesheets.length ? [`${r.meta.inaccessibleStylesheets.length} stylesheet(s) were cross-origin and unreadable: their rule text is missing.`] : []), ...(r.meta.blockedRequests.length ? [`${r.meta.blockedRequests.length} request(s) were blocked by the network policy.`] : [])];
  return (
    <div>
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="overflow-hidden rounded-ui border border-line bg-panel">
          {shot ? <img src={`/api/analyses/${id}/screenshots/${shot.file}`} alt={`Screenshot of ${r.meta.finalUrl} at ${shot.width} pixels wide`} className="w-full" /> : <Empty title="No screenshot">Screenshots were turned off for this analysis.</Empty>}
        </div>
        <div className="grid grid-cols-2 content-start gap-3">
          <Stat label="Colors" value={r.colors.palette.length} sub={`${r.colors.stats.rawDistinct} raw values clustered`} />
          <Stat label="Font families" value={r.typography.families.length} sub={r.typography.families[0]?.family} />
          <Stat label="Spacing grid" value={r.spacing.grid.baseUnitPx ? `${r.spacing.grid.baseUnitPx}px` : "none"} sub={r.spacing.grid.baseUnitPx ? `${Math.round(r.spacing.grid.coverage * 100)}% coverage` : "no consistent base"} />
          <Stat label="Tokens" value={r.tokens.tokens.length} sub={`${r.tokens.unresolved.length} not determined`} />
          <Stat label="Theme" value={r.colors.theme.detected} sub={r.colors.theme.declaresDarkVariant ? "declares a dark variant" : undefined} />
          <Stat label="Components" value={r.components ? Object.values(r.components.totals).reduce((a, b) => a + b, 0) : "—"} sub={r.components ? `${r.components.groups.length} style groups` : "Deep Scan only"} />
        </div>
      </div>
      <Section title="Palette" aside={<button onClick={() => onJump("Colors")} className="text-sm text-dim hover:text-fg">Colors →</button>}>
        <div className="flex h-14 overflow-hidden rounded-ui border border-line" role="img" aria-label="Palette strip">
          {r.colors.palette.filter((c) => c.alpha >= 1).slice(0, 14).map((c) => <div key={c.id} title={`${c.hex} ×${c.count}`} className="min-w-4" style={{ background: safeColor(c.hex), flexGrow: Math.max(1, Math.log2(c.count + 1)) }} />)}
        </div>
        {primary ? <p className="mt-2 text-sm text-dim">Brand colour <code className="text-fg">{primary.css}</code> was inferred (heuristic) from {primary.description.replace("primary: ", "")}.</p> : <p className="mt-2 text-sm text-dim">No brand colour could be determined.</p>}
      </Section>
      {warnings.length ? <Section title="Notes"><ul className="space-y-1 text-sm text-warn">{warnings.map((w, i) => <li key={i}>• {w}</li>)}</ul></Section> : null}
      <Section title="What was measured" hint="Everything shown comes from the rendered page. Values the engine could not determine are listed, never invented.">
        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <div className="rounded-ui border border-line p-4"><div className="text-xs text-dim">Elements analysed</div><div className="tabular">{r.meta.sampling.analyzedElements} / {r.meta.sampling.totalElements}{r.meta.sampling.sampled ? " (sampled)" : ""}</div></div>
          <div className="rounded-ui border border-line p-4"><div className="text-xs text-dim">Stylesheets read</div><div className="tabular">{r.meta.stylesheetCount} · {r.meta.ruleCount} rules · {r.meta.inaccessibleStylesheets.length} inaccessible</div></div>
        </div>
      </Section>
    </div>
  );
}
