"use client";
import { useSyncExternalStore } from "react";
import type { AnalysisResult } from "@/schemas/analysis";
import { Prov, Section, Table, mono } from "@/components/ui";
import { safeCss } from "@/lib/safe-css";

const GENERIC = new Set(["serif", "sans-serif", "monospace", "system-ui", "ui-sans-serif", "ui-serif", "ui-monospace", "cursive", "fantasy"]);

/** Is the family available in THIS browser? (Site fonts are never loaded, so web fonts will usually be "no".) */
const cache = new Map<string, string>();
function snapshotFor(key: string): string {
  let v = cache.get(key);
  if (v === undefined) {
    const m: Record<string, boolean> = {};
    for (const f of key.split("|")) if (f) m[f] = GENERIC.has(f) || (document.fonts?.check(`16px "${f.replace(/"/g, "")}"`) ?? false);
    v = JSON.stringify(m);
    cache.set(key, v);
  }
  return v;
}
const noopSubscribe = () => () => undefined;
function useInstalled(families: string[]): Record<string, boolean> {
  const key = families.join("|");
  const raw = useSyncExternalStore(noopSubscribe, () => snapshotFor(key), () => "{}");
  return JSON.parse(raw) as Record<string, boolean>;
}

export function TypographyTab({ r }: { r: AnalysisResult }) {
  const t = r.typography;
  const installed = useInstalled(t.families.map((f) => f.family));
  const roles = t.roles.filter((x) => x.style);
  const maxPx = Math.max(1, ...t.scale.sizesPx.map((s) => s.px));
  return (
    <div>
      <Section title="Roles" hint="Specimens are rendered with the measured values. Site font files are never downloaded, so if a family is not installed on this computer your browser shows a fallback — flagged below.">
        <div className="divide-y divide-line rounded-ui border border-line">
          {roles.map((x) => {
            const s = x.style!;
            const fam = installed[s.primaryFamily];
            return (
              <div key={x.role} className="grid gap-3 p-4 md:grid-cols-[180px_1fr]">
                <div><div className="flex items-center gap-2 text-sm font-medium">{x.role}<Prov value={x.provenance} confidence={x.confidence} /></div>
                  <div className={`${mono} mt-1 text-dim`}>{s.fontSizePx}px / {s.lineHeightPx ?? "normal"} · {s.fontWeight}{s.letterSpacingPx ? ` · ${s.letterSpacingPx}px` : ""}</div>
                  <div className={`${mono} text-faint`}>{s.primaryFamily}{fam === false ? " (not installed — fallback shown)" : ""}</div></div>
                <div className="overflow-hidden" style={{ fontFamily: safeCss(s.fontFamily, "inherit"), fontSize: Math.min(s.fontSizePx, 96), fontWeight: s.fontWeight, fontStyle: s.fontStyle, lineHeight: s.lineHeightPx ? `${s.lineHeightPx}px` : "normal", letterSpacing: s.letterSpacingPx ?? undefined, textTransform: safeCss(s.textTransform, "none") as "none" }}>
                  {x.examples[0] ?? "The quick brown fox jumps over the lazy dog"}
                </div>
              </div>
            );
          })}
          {roles.length === 0 ? <p className="p-4 text-sm text-dim">No text roles detected.</p> : null}
        </div>
        {t.roles.some((x) => !x.style) ? <p className="mt-2 text-xs text-faint">Not observed on this page: {t.roles.filter((x) => !x.style).map((x) => x.role).join(", ")}.</p> : null}
      </Section>
      <Section title="Scale" hint={t.scale.ratio.consistent ? `Adjacent steps follow ≈ ${t.scale.ratio.nearestNamed}.` : `No consistent modular ratio (median step ${t.scale.ratio.median ?? "n/a"}). Treat as an ad-hoc scale.`}>
        <div className="space-y-1.5">
          {[...t.scale.sizesPx].reverse().map((s) => (
            <div key={s.px} className="flex items-center gap-3">
              <span className={`${mono} w-14 text-right text-dim`}>{s.px}px</span>
              <div className="h-5 rounded-sm bg-accent/70" style={{ width: `${(s.px / maxPx) * 100}%`, minWidth: 6 }} />
              <span className="text-xs text-faint tabular">{s.count}×</span>
            </div>
          ))}
        </div>
      </Section>
      <Section title="Font families">
        <Table head={["Family", "Weights", "@font-face", "Status", "Rendered as (browser)", "Sources"]} rows={t.families.map((f) => [
          <span key="f" style={{ fontFamily: safeCss(f.stacks[0], "inherit"), fontSize: 16 }}>{f.family}</span>, f.weights.join(", "), f.declaredFontFace ? (f.variable ? "variable" : "yes") : "no",
          <span key="s" className="text-xs">{f.loadStatus}{installed[f.family] === false ? " · not installed here" : ""}</span>,
          <span key="r" className="text-xs text-dim">{f.renderedAs.length ? f.renderedAs.map((x) => `${x.family}${x.isCustom ? " (web font)" : " (system)"}`).join(", ") : "unknown"}</span>,
          <span key="x" className={`${mono} text-faint`}>{f.sources.slice(0, 2).map((x) => x.value).join(", ") || "—"}</span>,
        ])} />
        <p className="mt-2 text-xs text-faint">Only family names, stacks and source file names are recorded. Font binaries are never copied.</p>
      </Section>
    </div>
  );
}
