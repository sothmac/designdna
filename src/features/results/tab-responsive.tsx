"use client";
import type { AnalysisResult } from "@/schemas/analysis";
import { Section, Table, mono } from "@/components/ui";
import { NotRun } from "./tab-overview";

export function ResponsiveTab({ id, r }: { id: string; r: AnalysisResult }) {
  const x = r.responsive;
  if (!x) return <NotRun what="Responsive comparison" />;
  const names = x.viewports.map((v) => v.name);
  return (
    <div>
      <Section title="Method" hint="Two different things are measured and kept separate.">
        <ul className="space-y-2 text-sm"><li><b>Narrow viewport</b> — {x.methodology.narrowViewport}</li><li><b>Mobile device emulation</b> — {x.deviceEmulation ? `${x.methodology.deviceEmulation}. Layout viewport ${x.deviceEmulation.layoutViewportWidthPx}px; viewport meta ${x.deviceEmulation.hasViewportMeta ? "present" : "absent"}. ${x.deviceEmulation.equivalentToNarrowViewport ? "Same measured layout as the narrow window for this page." : x.deviceEmulation.differences.join("; ")}` : "not run in this analysis"}</li></ul>
      </Section>
      <Section title="Viewports">
        <div className="grid gap-3 sm:grid-cols-4">
          {x.viewports.map((v) => {
            const s = r.screenshots.find((s) => s.viewport === v.name);
            return <figure key={v.name} className="overflow-hidden rounded-ui border border-line bg-panel"><div className="flex h-44 items-start justify-center overflow-hidden bg-raised">{s ? <img src={`/api/analyses/${id}/screenshots/${s.file}`} alt={`${v.name} viewport`} className="w-full object-cover object-top" /> : null}</div><figcaption className="p-2 text-xs"><b>{v.name}</b> <span className="text-dim">{v.width}×{v.height} · doc {v.documentHeight}px</span></figcaption></figure>;
          })}
        </div>
      </Section>
      {x.fontSizes.length ? <Section title="Font sizes"><Table head={["Role", ...names]} rows={x.fontSizes.map((f) => [<b key="r">{f.role}</b>, ...names.map((n) => <span key={n} className={f.changed ? "text-accent" : ""}>{f.values[n] != null ? `${f.values[n]}px` : "—"}</span>)])} /></Section> : null}
      {x.gridColumns.length ? <Section title="Grid columns"><Table head={["Element", ...names]} rows={x.gridColumns.map((g) => [<span key="e" className={mono}>{g.selector}</span>, ...names.map((n) => g.columns[n] ?? "—")])} /></Section> : null}
      {x.flexDirection.length ? <Section title="Flex direction"><Table head={["Element", ...names]} rows={x.flexDirection.map((g) => [<span key="e" className={mono}>{g.selector}</span>, ...names.map((n) => g.values[n] ?? "—")])} /></Section> : null}
      {x.containers.length ? <Section title="Container widths"><Table head={["Element", ...names]} rows={x.containers.map((g) => [<span key="e" className={mono}>{g.selector}</span>, ...names.map((n) => (g.widths[n] == null ? "hidden" : `${g.widths[n]}px`))])} /></Section> : null}
      <Section title="Navigation & visibility"><p className="text-sm">{x.navigation.summary}</p>
        {x.visibility.length ? <div className="mt-3"><Table head={["Element", ...names]} rows={x.visibility.map((v) => [<span key="e" className={mono}>{v.selector}</span>, ...names.map((n) => (v.visible[n] ? "✔" : "✘"))])} /></div> : null}
        <p className="mt-3 text-sm text-dim">Section order {x.sectionOrder.changed ? "changes" : "is unchanged"} across viewports.</p></Section>
      <Section title="Breakpoints" hint="Source breakpoints are read from @media/@container text. Observed behaviour can only bracket a breakpoint between the sampled viewports.">
        <h3 className="mb-2 text-sm font-medium">Declared in stylesheets</h3>
        {x.breakpoints.source.length ? <Table head={["Condition", "Kind", "px"]} rows={x.breakpoints.source.map((b) => [<span key="c" className={mono}>{b.condition}</span>, b.kind, b.valuePx ?? "—"])} /> : <p className="text-sm text-dim">No @media/@container rules found in readable stylesheets.</p>}
        <h3 className="mb-2 mt-5 text-sm font-medium">Observed between viewports</h3>
        {x.breakpoints.observed.length ? <ul className="space-y-2 text-sm">{x.breakpoints.observed.map((o) => <li key={o.between.join()}><b>{o.between[0]} → {o.between[1]}</b><ul className="ml-4 list-disc text-dim">{o.changes.map((c) => <li key={c}>{c}</li>)}</ul></li>)}</ul> : <p className="text-sm text-dim">No differences observed.</p>}
      </Section>
    </div>
  );
}
