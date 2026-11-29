"use client";
import type { AnalysisResult } from "@/schemas/analysis";
import { Empty, Prov, Section, Table, mono } from "@/components/ui";
import { safeCss } from "@/lib/safe-css";
import { NotRun } from "./tab-overview";

export function LayoutTab({ r }: { r: AnalysisResult }) {
  const l = r.layout;
  if (!l) return <NotRun what="Layout analysis" />;
  return (
    <div>
      <Section title="Structure">
        <Table head={["Aspect", "Observed"]} rows={[
          ["Header", l.header.present ? `${l.header.heightPx}px · ${l.header.position} · ${l.header.layout}` : "none"],
          ["Footer", l.footer.present ? `${l.footer.heightPx}px${l.footer.columns ? ` · ${l.footer.columns} columns` : ""}` : "none"],
          ["Sidebar", l.sidebar.present ? `${l.sidebar.widthPx}px on the ${l.sidebar.side}` : "none"],
          ["Sticky / fixed", l.sticky.map((x) => `${x.selector} (${x.position}, z ${x.zIndex})`).join(", ") || "none"],
          ["z-index in use", l.zIndex.map((z) => z.value).join(", ") || "none"],
          ["Positioning", Object.entries(l.positioning).map(([k, v]) => `${k} ${v}`).join(", ")],
          ["Display", `flex ${l.display.flex} · grid ${l.display.grid} · block ${l.display.block}`],
        ]} />
      </Section>
      <Section title="Layout patterns" hint="Classified from DOM geometry and computed display values with deterministic rules.">
        {l.patterns.length === 0 ? <Empty title="No recognised patterns" /> : <Table head={["Pattern", "Detail", "Provenance", "Selectors"]} rows={l.patterns.map((p) => [<b key="p">{p.pattern}</b>, p.detail, <Prov key="v" value={p.provenance} />, <span key="s" className={`${mono} text-dim`}>{p.selectors.join(" ")}</span>])} />}
      </Section>
      {l.grids.length ? <Section title="CSS Grid"><Table head={["Template", "Cols", "Gap", "Uses", "Elements"]} rows={l.grids.map((g) => [<span key="t" className={mono}>{g.template}</span>, g.columns, g.gapPx, g.count, <span key="e" className={`${mono} text-dim`}>{g.elements.join(" ")}</span>])} />
        <div className="mt-4 flex gap-2" aria-hidden>{l.grids[0] ? Array.from({ length: Math.min(l.grids[0].columns, 12) }).map((_, i) => <div key={i} className="h-10 flex-1 rounded-sm bg-accent/40" />) : null}</div></Section> : null}
      {l.flex.length ? <Section title="Flexbox"><Table head={["Direction", "Wrap", "Justify", "Align", "Uses"]} rows={l.flex.map((f) => [f.direction, f.wrap, f.justify, f.align, f.count])} /></Section> : null}
    </div>
  );
}

export function ComponentsTab({ id, r }: { id: string; r: AnalysisResult }) {
  const c = r.components;
  if (!c) return <NotRun what="Component detection" />;
  return (
    <div>
      {r.recipes ? <RecipeList r={r} /> : null}
      <p className="text-sm text-dim">Detected by HTML semantics, ARIA roles and measured geometry. Similar instances are grouped into one style group. Not detected: {c.notDetected.join(", ") || "none"}.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {c.groups.map((g) => (
          <div key={g.id} className="flex flex-col overflow-hidden rounded-ui border border-line bg-panel">
            <div className="flex h-32 items-center justify-center overflow-hidden bg-raised p-3">
              {r.componentCrops[g.id] ? <img src={`/api/analyses/${id}/screenshots/${r.componentCrops[g.id]}`} alt={`Crop of the ${g.type}`} className="max-h-full max-w-full object-contain" /> : <span className="text-xs text-faint">{g.visible ? "no crop captured" : "not visible on load"}</span>}
            </div>
            <div className="space-y-2 p-3">
              <div className="flex items-center justify-between gap-2"><b className="text-sm">{g.type}</b><span className="text-xs text-dim tabular">×{g.count}</span></div>
              <Prov value={g.provenance} confidence={g.confidence} />
              <dl className={`${mono} grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-dim`}>
                <dt>size</dt><dd className="text-fg">{Math.round(g.dimensions.widthPx)}×{Math.round(g.dimensions.heightPx)}</dd>
                <dt>bg</dt><dd className="flex items-center gap-1 text-fg"><i className="inline-block size-3 rounded-sm border border-line-strong" style={{ background: safeCss(g.style.background, "transparent") }} />{g.style.background}</dd>
                <dt>text</dt><dd className="text-fg">{g.style.color}</dd>
                <dt>padding</dt><dd className="text-fg">{g.style.padding}</dd>
                <dt>radius</dt><dd className="text-fg">{g.style.borderRadius}</dd>
                <dt>border</dt><dd className="truncate text-fg" title={g.style.border}>{g.style.border}</dd>
                <dt>font</dt><dd className="text-fg">{g.style.fontWeight} {g.style.fontSize}</dd>
              </dl>
              <p className="text-xs text-faint">{g.signals.join(" · ")}</p>
            </div>
          </div>
        ))}
      </div>
      {r.interactions ? (
        <Section title="Interaction states" hint="Hover and focus are observed live (safe mouse move / programmatic focus). :active comes from CSS text only — it is never exercised.">
          <Table head={["Component", "hover", "focus-visible", "active (CSS)"]} rows={r.interactions.results.map((x) => {
            const fmt = (s: typeof x.hover) => (s === null ? <span key="n" className="text-faint">not observed</span> : Object.keys(s.changes).length === 0 ? <span key="n" className="text-faint">no change</span> : <ul key="u" className={`${mono} space-y-0.5`}>{Object.entries(s.changes).slice(0, 4).map(([k, v]) => <li key={k}><span className="text-dim">{k}:</span> {v.from} → {v.to}</li>)}</ul>);
            return [<b key="c">{x.type}</b>, fmt(x.hover), fmt(x.focusVisible), fmt(x.active)];
          })} />
        </Section>
      ) : null}
    </div>
  );
}

export function EffectsTab({ r }: { r: AnalysisResult }) {
  const e = r.effects;
  if (!e) return <NotRun what="Effects analysis" />;
  return (
    <div>
      <Section title="Shadows" hint="Ordered by elevation (|y| + blur/2). Preview uses the exact measured value.">
        {e.shadows.length === 0 ? <Empty title="No box-shadows observed" /> : (
          <div className="grid gap-6 rounded-ui bg-raised p-6 sm:grid-cols-2 lg:grid-cols-3">
            {e.shadows.map((s) => (
              <div key={s.id}><div className="h-24 rounded-ui bg-panel" style={{ boxShadow: safeCss(s.css, "none") }} /><p className="mt-3 text-sm font-medium">{s.id} <span className="font-normal text-dim">· {s.kind} · {s.count}×</span></p><p className={`${mono} break-all text-faint`}>{s.css}</p></div>
            ))}
          </div>
        )}
      </Section>
      <Section title="Gradients">
        {r.colors.gradients.length === 0 ? <Empty title="No gradients observed" /> : <div className="grid gap-4 sm:grid-cols-2">{r.colors.gradients.map((g) => <div key={g.id}><div className="h-24 rounded-ui border border-line" style={{ background: safeCss(g.css, "transparent") }} /><p className={`${mono} mt-1 break-all text-faint`}>{g.css}</p></div>)}</div>}
      </Section>
      <Section title="Filters, blur and blend">
        {e.filters.length + e.blendModes.length + e.masks.length + e.clipPaths.length + e.textShadows.length === 0 ? <Empty title="No filters, masks or blend modes observed" /> : (
          <ul className="space-y-2 text-sm">
            {e.filters.map((f) => <li key={f.property + f.value}><code>{f.property}: {f.value}</code> <span className="text-dim">×{f.count} on {f.components.join(", ")}</span></li>)}
            {e.textShadows.map((t) => <li key={t.css}><code>text-shadow: {t.css}</code> <span className="text-dim">×{t.count}</span></li>)}
            {e.blendModes.map((b) => <li key={b.value}><code>mix-blend-mode: {b.value}</code> ×{b.count}</li>)}
            {e.masks.map((m) => <li key={m.value}><code>mask-image: {m.value}</code></li>)}
            {e.clipPaths.map((m) => <li key={m.value}><code>clip-path: {m.value}</code></li>)}
          </ul>
        )}
      </Section>
    </div>
  );
}

function RecipeList({ r }: { r: AnalysisResult }) {
  const set = r.recipes!;
  return (
    <Section title="Component recipes" hint={`Implementable specs: anatomy, layout, size, spacing, colours, typography, states, responsive behaviour, tokens and CSS. ${set.excluded.thirdParty} third-party widget element(s) and ${set.excluded.embedded} component(s) inside embedded product UI were ignored.`}>
      <div className="space-y-2">
        {set.recipes.map((x) => (
          <details key={x.id} className="rounded-ui border border-line bg-panel">
            <summary className="flex cursor-pointer flex-wrap items-center gap-3 px-4 py-2.5 hover:bg-raised"><b className="text-sm">{x.type}{x.variant !== "default" ? ` (${x.variant})` : ""}</b><span className="text-xs text-dim">×{x.instances} · {x.size.widthPx}×{x.size.heightPx}px</span><Prov value={x.provenance} confidence={x.confidence} /></summary>
            <div className="grid gap-4 border-t border-line p-4 lg:grid-cols-2">
              <dl className={`${mono} grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-dim`}>
                <dt>anatomy</dt><dd className="text-fg">{x.anatomy.join(" → ")}</dd>
                <dt>layout</dt><dd className="text-fg">{x.layout.display}{x.layout.direction ? ` ${x.layout.direction}` : ""}{x.layout.gapPx ? `, gap ${x.layout.gapPx}px` : ""}; parent {x.layout.parent}</dd>
                <dt>padding</dt><dd className="text-fg">{x.padding}</dd>
                <dt>colours</dt><dd className="text-fg">bg {x.background} · text {x.foreground}</dd>
                <dt>border</dt><dd className="text-fg">{x.border} · radius {x.radius}</dd>
                <dt>shadow</dt><dd className="truncate text-fg" title={x.shadow}>{x.shadow}</dd>
                {x.typography ? <><dt>type</dt><dd className="text-fg">{x.typography.weight} {x.typography.sizePx}px / {x.typography.lineHeight}</dd></> : null}
                {x.icon ? <><dt>icon</dt><dd className="text-fg">{x.icon.sizePx}px, {x.icon.position}</dd></> : null}
                <dt>hover</dt><dd className="text-fg">{x.states.hover ? Object.entries(x.states.hover.changes).slice(0, 3).map(([k, v]) => `${k} → ${v.to}`).join("; ") + ` (${x.states.hover.source})` : "not observed"}</dd>
                <dt>focus</dt><dd className="text-fg">{x.states.focus ? Object.entries(x.states.focus.changes).slice(0, 3).map(([k, v]) => `${k} → ${v.to}`).join("; ") : "not observed"}</dd>
                {x.responsive.length ? <><dt>responsive</dt><dd className="text-fg">{x.responsive.join("; ")}</dd></> : null}
                {Object.keys(x.tokens).length ? <><dt>tokens</dt><dd className="text-fg">{Object.entries(x.tokens).map(([k, v]) => `${k}: ${v}`).join(", ")}</dd></> : null}
              </dl>
              <pre className="max-h-72 overflow-auto rounded-md border border-line bg-canvas p-3 text-[11px] leading-relaxed">{x.css}</pre>
            </div>
          </details>
        ))}
        {set.recipes.length === 0 ? <Empty title="No recipe-worthy components detected" /> : null}
      </div>
    </Section>
  );
}
