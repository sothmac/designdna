"use client";
import type { AnalysisResult } from "@/schemas/analysis";
import { Empty, Section, Table, mono } from "@/components/ui";
import { safeColor } from "@/lib/safe-css";

export function SpacingTab({ r }: { r: AnalysisResult }) {
  const s = r.spacing;
  const max = Math.max(1, ...s.spacing.slice(0, 14).map((x) => x.px));
  const borderColor = safeColor(r.tokens.tokens.find((t) => t.path === "color.border.default")?.css, "var(--line-strong)");
  return (
    <div>
      <Section title="Grid" hint="Detected from measured padding, margin and gap values. If no base unit covers ≥85% of values, none is claimed.">
        <p className="rounded-ui border border-line bg-panel p-4 text-sm"><b>{s.grid.baseUnitPx ? `${s.grid.baseUnitPx}px base unit.` : "No consistent base unit."}</b> <span className="text-dim">{s.grid.verdict}</span></p>
        <div className="mt-3 flex flex-wrap gap-2">{s.grid.candidates.filter((c) => c.base >= 2).map((c) => <span key={c.base} className="rounded-full border border-line px-2 py-0.5 text-xs text-dim tabular">{c.base}px · {Math.round(c.coverage * 100)}%</span>)}</div>
      </Section>
      <Section title="Measured spacing" hint="Bar length = the real pixel value.">
        <div className="space-y-1.5">
          {s.spacing.slice(0, 14).map((x) => (
            <div key={x.px} className="flex items-center gap-3">
              <span className={`${mono} w-14 text-right text-dim`}>{x.px}px</span>
              <div className="h-4 rounded-sm bg-accent/70" style={{ width: x.px, maxWidth: "70%", minWidth: 2 }} aria-hidden />
              <span className="text-xs text-faint tabular">{x.count}× · {Object.keys(x.properties).join(", ")}</span>
            </div>
          ))}
          <span className="sr-only">{max}</span>
        </div>
        {s.normalizedScale.length ? (
          <div className="mt-6"><h3 className="mb-2 text-sm font-medium">Normalised scale <span className="font-normal text-dim">(derived; kept separate from measurements)</span></h3>
            <Table head={["Name", "px", "Folds in measured", "Provenance"]} rows={s.normalizedScale.map((n) => [n.name, n.px, n.measuredPx.join(", "), n.provenance])} /></div>
        ) : null}
      </Section>
      <Section title="Radius">
        {s.radius.length === 0 ? <Empty title="No border radius observed" /> : (
          <div className="flex flex-wrap gap-4">
            {s.radius.map((x) => (
              <div key={x.value} className="text-center">
                <div className="size-20 border-2 bg-raised" style={{ borderRadius: x.kind === "px" ? x.px ?? 0 : 9999, borderColor: "var(--accent)" }} />
                <div className={`${mono} mt-1`}>{x.kind === "px" ? x.value : x.kind}</div><div className="text-xs text-faint">{x.count}×</div>
              </div>
            ))}
          </div>
        )}
      </Section>
      <Section title="Borders">
        {s.borders.length === 0 ? <Empty title="No borders observed" /> : (
          <div className="flex flex-wrap gap-4">{s.borders.map((b) => <div key={`${b.widthPx}${b.style}`} className="text-center"><div className="h-14 w-28 rounded-md bg-panel" style={{ border: `${b.widthPx}px ${/^(solid|dashed|dotted|double)$/.test(b.style) ? b.style : "solid"} ${borderColor}` }} /><div className={`${mono} mt-1`}>{b.widthPx}px {b.style}</div><div className="text-xs text-faint">{b.count}×</div></div>)}</div>
        )}
      </Section>
      <Section title="Containers, sections and gutters">
        {s.containers.length ? <div className="space-y-2">{s.containers.map((c) => <div key={`${c.source}${c.widthPx}`} className="flex items-center gap-3"><span className={`${mono} w-20 text-right text-dim`}>{c.widthPx}px</span><div className="h-3 rounded-sm bg-accent/60" style={{ width: `${Math.min(100, (c.widthPx / 1600) * 100)}%` }} /><span className="text-xs text-faint">{c.source} · {c.count}× {c.elements.join(" ")}</span></div>)}</div> : <p className="text-sm text-dim">No container widths detected.</p>}
        <ul className="mt-4 space-y-1 text-sm text-dim">
          {s.sectionSpacing.verticalPaddingPx.length ? <li>Section vertical padding: {s.sectionSpacing.verticalPaddingPx.map((x) => `${x.px}px ×${x.count}`).join(", ")}</li> : null}
          {s.sectionSpacing.gapBetweenSectionsPx.length ? <li>Gaps between stacked sections: {s.sectionSpacing.gapBetweenSectionsPx.map((x) => `${x.px}px ×${x.count}`).join(", ")}</li> : null}
          {s.gutters.length ? <li>Page gutters: {s.gutters.map((g) => `${g.px}px (${g.source})`).join("; ")}</li> : null}
          {s.componentSizing.map((c) => <li key={c.kind}>{c.kind} heights: {c.heightPx.map((h) => `${h.px}px ×${h.count}`).join(", ")}</li>)}
        </ul>
      </Section>
    </div>
  );
}
