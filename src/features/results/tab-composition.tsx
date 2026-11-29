"use client";
import type { AnalysisResult } from "@/schemas/analysis";
import { Empty, Prov, Section, Table, mono } from "@/components/ui";
import { NotRun } from "./tab-overview";
import { safeColor } from "@/lib/safe-css";

export function CompositionTab({ id, r }: { id: string; r: AnalysisResult }) {
  const c = r.composition;
  if (!c) return <NotRun what="Page composition" />;
  const h = c.header;
  return (
    <div>
      <Section title="Composition map" hint={`Page kind: ${c.pageKind.kind} (${c.pageKind.provenance}). Section types are heuristic: they are assigned only when evidence exists, otherwise the section stays "content-section".`}>
        <div className="flex flex-wrap items-center gap-1 font-mono text-xs" aria-label="Section order">{c.sections.map((s, i) => <span key={s.id} className="flex items-center gap-1"><span className="rounded-md border border-line bg-panel px-2 py-1">{s.order}. {s.type}</span>{i < c.sections.length - 1 ? <span className="text-faint">→</span> : null}</span>)}</div>
        <div className="mt-4 flex gap-1" aria-hidden>
          <div className="flex w-24 flex-col gap-0.5">{c.sections.map((s) => <div key={s.id} title={`${s.type} ${Math.round(s.rect.height)}px`} className="flex items-center justify-center overflow-hidden rounded-sm border border-line text-[9px] text-dim" style={{ height: Math.max(14, Math.round((s.rect.height / Math.max(1, c.sections.reduce((a, x) => a + x.rect.height, 0))) * 320)), background: s.fullWidthBackground ? safeColor(s.background.css, "transparent") : "transparent" }}>{s.order}</div>)}</div>
        </div>
      </Section>
      <Section title="Header & navigation" hint="Measured without clicking anything. Mobile menu contents are never opened, so they are unknown.">
        {!h.present ? <Empty title="No header detected" /> : (
          <Table head={["Aspect", "Measured"]} rows={[
            ["Box", `${h.position}, ${h.heightPx}px tall, content container ${h.containerWidthPx}px${h.fullWidthBackground ? ", full-width background" : ""}`],
            ["Background", `${h.background?.transparent ? "transparent" : h.background?.css}${h.backdropFilter ? `, backdrop-filter ${h.backdropFilter}` : ""}${h.borderBottom ? `, bottom border ${h.borderBottom}` : ""}`],
            ["Logo", h.logo ? `${h.logo.placement}, ${h.logo.widthPx}px wide` : "not detected"],
            ["Navigation", h.navigation ? `${h.navigation.placement}, ${h.navigation.itemCount} links, ${h.navigation.itemGapPx}px apart, ${h.navigation.fontSizePx}px / ${h.navigation.fontWeight}` : "no link row detected"],
            ["Action button", h.cta ? `${h.cta.placement} (${h.cta.count})` : "none"],
            ["Narrow viewport", h.mobile.analysed ? `${h.mobile.navLinksVisible ?? "?"} nav link(s) visible, menu button ${h.mobile.menuButtonVisible ? "present" : "not detected"}, menu contents unknown` : "not analysed (Quick Scan)"],
          ]} />
        )}
      </Section>
      <Section title="Sections">
        <div className="space-y-3">
          {c.sections.map((s) => (
            <div key={s.id} className="grid gap-4 rounded-ui border border-line bg-panel p-4 md:grid-cols-[220px_1fr]">
              <div className="overflow-hidden rounded-md border border-line bg-raised">{s.screenshot ? <img src={`/api/analyses/${id}/screenshots/${s.screenshot}`} alt={`Crop of section ${s.order}: ${s.type}`} className="w-full" /> : <div className="flex h-24 items-center justify-center text-xs text-faint">no crop</div>}</div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2"><b className="text-sm">{s.order}. {s.type}</b><Prov value={s.provenance} confidence={s.confidence} /></div>
                <p className="mt-1 text-xs text-faint">Evidence: {s.evidence.join("; ")}</p>
                <dl className={`${mono} mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-dim`}>
                  <dt>box</dt><dd className="text-fg">{Math.round(s.rect.width)}×{Math.round(s.rect.height)}px @ y {Math.round(s.rect.y)}</dd>
                  <dt>container</dt><dd className="text-fg">{s.contentMaxWidthPx ? `${Math.round(s.contentMaxWidthPx)}px, ${s.align.content}` : "n/a"}{s.fullWidthBackground ? " · full-width background" : ""}</dd>
                  <dt>padding</dt><dd className="text-fg">{Math.round(s.paddingTopPx)} top / {Math.round(s.paddingBottomPx)} bottom / {Math.round(s.paddingXPx)} side</dd>
                  <dt>background</dt><dd className="text-fg">{s.background.css} ({s.background.kind})</dd>
                  <dt>grid</dt><dd className="text-fg">{s.grid.kind === "stack" ? "stack" : `${s.grid.columns}-col ${s.grid.kind}${s.grid.gapPx ? `, gap ${s.grid.gapPx}px` : ""}`}</dd>
                  {s.heading ? <><dt>heading</dt><dd className="text-fg">{s.heading.tag} {s.heading.fontSizePx}px, {s.align.heading}, {Math.round(s.heading.widthPx)}px wide</dd></> : null}
                  {s.embeddedShare > 0 ? <><dt>embedded UI</dt><dd className="text-fg">{Math.round(s.embeddedShare * 100)}% of the section</dd></> : null}
                </dl>
                {s.responsive.length ? <ul className="mt-2 list-disc pl-4 text-xs text-dim">{s.responsive.slice(0, 4).map((x) => <li key={x}>{x}</li>)}</ul> : null}
              </div>
            </div>
          ))}
        </div>
      </Section>
      <Section title="Visual hierarchy">
        {c.hierarchy.rules.length ? <ul className="space-y-1.5 text-sm">{c.hierarchy.rules.map((x, i) => <li key={i}>{x.text} <Prov value={x.provenance} /></li>)}</ul> : <Empty title="No hierarchy evidence" />}
        {c.hierarchy.embeddedRegions ? <p className="mt-2 text-xs text-faint">{c.hierarchy.embeddedRegions} embedded product-UI region(s) are treated as visual anchors, not page typography or brand colour.</p> : null}
      </Section>
      <Section title="Responsive transformations" hint={r.responsive?.methodology.narrowViewport}>
        {c.transformations.length ? <Table head={["Viewport", "Scope", "Change", "Provenance"]} rows={c.transformations.slice(0, 40).map((t) => [t.viewport, t.scope, t.change, <Prov key="p" value={t.provenance} />])} /> : <p className="text-sm text-dim">None observed (Quick Scan has one viewport).</p>}
        {r.responsive?.deviceEmulation ? <div className="mt-4 rounded-ui border border-line bg-panel p-3 text-sm"><b>Mobile device emulation ({r.responsive.deviceEmulation.profile})</b> — separate from the narrow window. Layout viewport {r.responsive.deviceEmulation.layoutViewportWidthPx}px; viewport meta {r.responsive.deviceEmulation.hasViewportMeta ? "present" : "absent"}.{r.responsive.deviceEmulation.differences.length ? <ul className="mt-1 list-disc pl-4 text-dim">{r.responsive.deviceEmulation.differences.map((d) => <li key={d}>{d}</li>)}</ul> : null}<p className="mt-1 text-xs text-faint">{r.responsive.deviceEmulation.note}</p></div> : null}
      </Section>
    </div>
  );
}
