"use client";
import type { AnalysisResult } from "@/schemas/analysis";
import { Empty, Prov, Section, Table, mono } from "@/components/ui";
import { safeColor, safeCss } from "@/lib/safe-css";

export function Swatch({ color, size = 40, className = "" }: { color: string; size?: number; className?: string }) {
  return <span className={`inline-block shrink-0 rounded-md border border-line-strong ${className}`} style={{ width: size, height: size, background: `repeating-conic-gradient(#8883 0% 25%, transparent 0% 50%) 50% / 10px 10px, ${safeColor(color)}`, backgroundBlendMode: "normal" }}><span className="block size-full rounded-md" style={{ background: safeColor(color) }} /></span>;
}

const SEM_GROUPS: [string, string, string][] = [["brand", "Brand", "Identity colours — not necessarily the main button"], ["action", "Action", "Buttons and call-to-actions"], ["surface", "Surface", "Page and container backgrounds"], ["text", "Text", "Text hierarchy"], ["status", "Status", "Only with explicit evidence (class, variable, role) — never from hue alone"], ["border", "Border & focus", "Borders, dividers, focus ring, selection"]];

function SemanticGroups({ r }: { r: AnalysisResult }) {
  const s = r.semanticColors;
  if (!s) return <Empty title="Semantic colors V2 not available">This analysis predates Phase 9. Re-analyze to get brand / action / surface / text / status groups.</Empty>;
  return (
    <div className="space-y-6">
      {s.brandMode === "monochrome" ? <p className="rounded-ui border border-line bg-panel p-3 text-sm">Monochrome brand: the identity is carried by neutral colours; no saturated brand colour is invented.</p> : null}
      {s.excluded.embeddedRegions ? <p className="text-xs text-faint">{s.excluded.embeddedRegions} embedded product-UI region(s) ({s.excluded.embeddedColorUsages} colour uses) were excluded from brand and role scoring.</p> : null}
      {SEM_GROUPS.map(([g, title, hint]) => {
        const rows = s.roles.filter((x) => g === "border" ? /^(border|divider|focus|selection)/.test(x.path) : x.path.startsWith(g + "."));
        const miss = s.unresolved.filter((x) => g === "border" ? /^(border|divider|focus|selection)/.test(x.path) : x.path.startsWith(g + "."));
        return (
          <div key={g}><h3 className="text-sm font-medium">{title} <span className="font-normal text-dim">— {hint}</span></h3>
            <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {rows.map((x) => <div key={x.path} className="flex gap-3 rounded-ui border border-line bg-panel p-2.5"><Swatch color={x.value} size={36} /><div className="min-w-0"><div className="flex items-center gap-2 text-xs"><code className="truncate">{x.path}</code><Prov value={x.provenance} confidence={x.confidence} /></div><div className={`${mono} text-dim`}>{x.value}</div><p className="line-clamp-1 text-[11px] text-faint" title={x.evidence.join("; ") || x.reason}>{x.evidence.join("; ") || x.reason}</p></div></div>)}
              {miss.map((x) => <div key={x.path} className="flex gap-3 rounded-ui border border-dashed border-line-strong p-2.5 text-xs"><span className="size-9 shrink-0 rounded-md border border-dashed border-line-strong" /><div className="min-w-0"><code>{x.path}</code><p className="line-clamp-2 text-[11px] text-faint" title={x.reason}>not determined — {x.reason}</p></div></div>)}
            </div></div>
        );
      })}
      {s.ctaCandidates.length ? <details className="text-sm"><summary className="cursor-pointer text-dim">Call-to-action candidates (prominence scoring)</summary><Table head={["Group", "Background", "Text", "Score", "Signals"]} rows={s.ctaCandidates.map((c) => [c.id, <span key="b" className={mono}>{c.background}</span>, <span key="f" className={mono}>{c.foreground}</span>, c.score, <span key="s" className="text-xs text-dim">{c.signals.join(", ")}</span>])} className="mt-2" /></details> : null}
    </div>
  );
}

export function ColorsTab({ r }: { r: AnalysisResult }) {
  const by = new Map(r.colors.palette.map((c) => [c.id, c] as const));
  const roles = r.colors.roles;
  return (
    <div>
      <Section title="Semantic colors (V2)" hint="Brand identity and interface semantics are separate: a white button on a dark site is a valid primary action without being the brand colour."><SemanticGroups r={r} /></Section>
      <Section title="Legacy role list (kept for compatibility)" hint="Roles are inferred from context (button fills, links, text weight, surfaces) — not from frequency alone. Unresolved roles are shown as such.">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {roles.map((x) => {
            const c = x.colorId ? by.get(x.colorId) : null;
            return (
              <div key={x.role} className="flex gap-3 rounded-ui border border-line bg-panel p-3">
                {c ? <Swatch color={c.rgb} size={48} /> : <span className="size-12 shrink-0 rounded-md border border-dashed border-line-strong" aria-label="not determined" />}
                <div className="min-w-0"><div className="flex items-center gap-2 text-sm font-medium">{x.role}<Prov value={x.provenance} confidence={x.confidence} /></div>
                  <div className={`${mono} text-dim`}>{c ? c.hex : "not determined"}</div><p className="mt-1 line-clamp-2 text-xs text-faint" title={x.reason}>{x.reason}</p></div>
              </div>
            );
          })}
        </div>
      </Section>
      <Section title="Full palette" hint={`${r.colors.stats.rawDistinct} authored values merged into ${r.colors.stats.clusters} by perceptual distance (ΔE_OK < 0.012). Colours that differ in alpha stay separate. Hidden elements were excluded.`}>
        {r.colors.palette.length === 0 ? <Empty title="No colors found" /> : (
          <Table head={["", "HEX", "OKLCH", "Uses", "Properties", "Elements", "Roles", "Original(s)"]} rows={r.colors.palette.map((c) => [
            <Swatch key="s" color={c.rgb} size={28} />, <span key="h" className={mono}>{c.hex}</span>, <span key="o" className={mono}>{c.oklch}</span>, c.count,
            <span key="p" className="text-xs text-dim">{Object.entries(c.properties).map(([k, v]) => `${k}×${v}`).join(", ")}</span>,
            <span key="e" className={`${mono} text-dim`}>{c.elements.slice(0, 2).join(" ")}</span>, <span key="r" className="text-xs">{c.roles.join(", ") || "—"}</span>,
            <span key="x" className={`${mono} text-faint`}>{c.originals.slice(0, 2).map((o) => o.value).join(" · ")}</span>,
          ])} />
        )}
      </Section>
      <Section title="Gradients">
        {r.colors.gradients.length === 0 ? <Empty title="No gradients observed" /> : (
          <div className="grid gap-3 sm:grid-cols-2">
            {r.colors.gradients.map((g) => (
              <div key={g.id} className="rounded-ui border border-line p-3">
                <div className="h-20 rounded-md border border-line-strong" style={{ background: safeCss(g.css, "transparent") }} />
                <p className={`${mono} mt-2 break-all text-dim`}>{g.css}</p><p className="text-xs text-faint">used {g.count}× on {g.elements.join(", ")}</p>
              </div>
            ))}
          </div>
        )}
      </Section>
      <Section title="Theme"><p className="text-sm text-dim">Detected <b className="text-fg">{r.colors.theme.detected}</b> — {r.colors.theme.basis}. {r.colors.theme.declaresDarkVariant ? "The site also declares a dark variant in its CSS." : "No dark variant was found in the site's CSS variables."}</p></Section>
    </div>
  );
}
