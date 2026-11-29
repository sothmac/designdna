import { z } from "zod";
import type { RawElement, RawSnapshot } from "@/engines/dom/types";
import { ProvenanceSchema } from "@/schemas/common";

export const LayoutPatternSchema = z.object({
  pattern: z.enum(["centered-content", "full-width-section", "split-hero", "two-column", "three-column-card-grid", "n-column-grid", "sidebar-layout", "bento-grid", "stacked-sections", "asymmetric-layout"]),
  selectors: z.array(z.string()),
  detail: z.string(),
  count: z.number(),
  provenance: ProvenanceSchema,
});

export const LayoutAnalysisSchema = z.object({
  display: z.object({ flex: z.number(), grid: z.number(), block: z.number(), other: z.number() }),
  grids: z.array(z.object({ template: z.string(), columns: z.number(), gapPx: z.string(), count: z.number(), elements: z.array(z.string()) })),
  flex: z.array(z.object({ direction: z.string(), wrap: z.string(), justify: z.string(), align: z.string(), count: z.number() })),
  alignment: z.array(z.object({ textAlign: z.string(), count: z.number() })),
  header: z.object({ present: z.boolean(), heightPx: z.number().nullable(), position: z.string().nullable(), layout: z.string().nullable(), selector: z.string().nullable() }),
  footer: z.object({ present: z.boolean(), heightPx: z.number().nullable(), columns: z.number().nullable(), selector: z.string().nullable() }),
  sidebar: z.object({ present: z.boolean(), widthPx: z.number().nullable(), side: z.enum(["left", "right"]).nullable(), selector: z.string().nullable() }),
  sticky: z.array(z.object({ selector: z.string(), position: z.enum(["sticky", "fixed"]), top: z.string(), zIndex: z.string() })),
  zIndex: z.array(z.object({ value: z.number(), count: z.number(), elements: z.array(z.string()) })),
  overflow: z.array(z.object({ value: z.string(), count: z.number() })),
  positioning: z.record(z.string(), z.number()),
  sectionWidths: z.array(z.object({ widthPx: z.number(), count: z.number() })),
  patterns: z.array(LayoutPatternSchema),
});
export type LayoutAnalysis = z.infer<typeof LayoutAnalysisSchema>;

export const countTracks = (tpl: string | undefined): number => {
  if (!tpl || tpl === "none") return 0;
  return tpl.trim().split(/\s+(?![^(]*\))/).filter(Boolean).length;
};
const bump = <K>(m: Map<K, number>, k: K) => m.set(k, (m.get(k) ?? 0) + 1);

export function analyzeLayout(snap: RawSnapshot): LayoutAnalysis {
  const els = snap.elements.filter((e) => e.visible);
  const kids = new Map<number, RawElement[]>();
  for (const e of snap.elements) if (e.p >= 0) (kids.get(e.p) ?? kids.set(e.p, []).get(e.p)!).push(e);
  const vw = snap.viewport.width, vh = snap.viewport.height;
  const st = (e: RawElement) => snap.styles[e.s]!;

  const display = { flex: 0, grid: 0, block: 0, other: 0 };
  const grids = new Map<string, { columns: number; gap: string; count: number; els: Map<string, number> }>();
  const flex = new Map<string, { direction: string; wrap: string; justify: string; align: string; count: number }>();
  const align = new Map<string, number>();
  const overflow = new Map<string, number>();
  const positioning: Record<string, number> = {};
  const z = new Map<number, { count: number; els: string[] }>();
  const widths = new Map<number, number>();
  const sticky: LayoutAnalysis["sticky"] = [];

  for (const e of els) {
    const s = st(e);
    const d = s.display ?? "";
    if (/flex/.test(d)) display.flex++; else if (/grid/.test(d)) display.grid++; else if (d === "block") display.block++; else display.other++;
    if (/grid/.test(d)) {
      const tpl = s["grid-template-columns"] ?? "";
      const cols = countTracks(tpl);
      const k = `${tpl}|${s["column-gap"]}|${s["row-gap"]}`;
      const g = grids.get(k) ?? { columns: cols, gap: s["row-gap"] === s["column-gap"] ? (s["row-gap"] ?? "0px") : `${s["row-gap"]} ${s["column-gap"]}`, count: 0, els: new Map() };
      g.count++; bump(g.els, e.sel); grids.set(k, g);
    }
    if (/flex/.test(d)) {
      const k = [s["flex-direction"], s["flex-wrap"], s["justify-content"], s["align-items"]].join("|");
      const f = flex.get(k) ?? { direction: s["flex-direction"] ?? "row", wrap: s["flex-wrap"] ?? "nowrap", justify: s["justify-content"] ?? "normal", align: s["align-items"] ?? "normal", count: 0 };
      f.count++; flex.set(k, f);
    }
    if (e.t) bump(align, s["text-align"] ?? "start");
    if (s["overflow-x"] && (s["overflow-x"] !== "visible" || s["overflow-y"] !== "visible")) bump(overflow, `${s["overflow-x"]}/${s["overflow-y"]}`);
    const pos = s.position ?? "static";
    positioning[pos] = (positioning[pos] ?? 0) + 1;
    if (pos === "sticky" || pos === "fixed") sticky.push({ selector: e.sel, position: pos, top: s.top ?? "auto", zIndex: s["z-index"] ?? "auto" });
    const zi = parseInt(s["z-index"] ?? "", 10);
    if (Number.isFinite(zi) && pos !== "static") { const r = z.get(zi) ?? { count: 0, els: [] }; r.count++; if (r.els.length < 4) r.els.push(e.sel); z.set(zi, r); }
    if (e.depth <= 3 && e.rect[2] > 200) bump(widths, Math.round(e.rect[2]));
  }

  // landmarks
  const header = els.find((e) => e.tag === "header" && e.depth <= 3) ?? els.find((e) => e.attrs.role === "banner") ??
    // Many sites use a fixed/sticky <div> at the very top instead of <header>.
    els.find((e) => e.depth <= 4 && e.rect[1] < 8 && e.rect[2] >= vw * 0.6 && e.rect[3] >= 40 && e.rect[3] <= 140 && /fixed|sticky/.test(st(e).position ?? ""));
  const footer = [...els].reverse().find((e) => e.tag === "footer") ?? els.find((e) => e.attrs.role === "contentinfo");
  const aside = els.find((e) => e.tag === "aside" || e.attrs.role === "complementary");
  const hs = header ? st(header) : null;
  const sidebarSide = aside ? (aside.rect[0] + aside.rect[2] / 2 < vw / 2 ? "left" : "right") : null;

  // patterns
  const patterns: LayoutAnalysis["patterns"] = [];
  const add = (p: LayoutAnalysis["patterns"][number]) => patterns.push(p);
  const centered = els.filter((e) => e.depth <= 6 && e.rect[2] > 320 && e.rect[2] < vw - 8 && Math.abs(e.rect[0] - (vw - e.rect[0] - e.rect[2])) < 2 && /block|flex|grid/.test(st(e).display ?? ""));
  if (centered.length) add({ pattern: "centered-content", selectors: [...new Set(centered.map((e) => e.sel))].slice(0, 4), detail: `${centered.length} blocks horizontally centred (widths: ${[...new Set(centered.map((e) => Math.round(e.rect[2])))].slice(0, 3).join(", ")}px)`, count: centered.length, provenance: "derived" });
  const fullWidth = els.filter((e) => e.depth <= 3 && e.rect[2] >= vw * 0.95 && e.rect[3] > 60 && /^(section|header|footer|div|main)$/.test(e.tag));
  if (fullWidth.length >= 2) add({ pattern: "full-width-section", selectors: [...new Set(fullWidth.map((e) => e.sel))].slice(0, 4), detail: `${fullWidth.length} sections span ≥95% of the viewport width`, count: fullWidth.length, provenance: "derived" });
  if (fullWidth.length >= 3) add({ pattern: "stacked-sections", selectors: [], detail: `${fullWidth.length} full-width sections stacked vertically`, count: fullWidth.length, provenance: "derived" });

  for (const e of els) {
    const s = st(e);
    const ch = (kids.get(e.i) ?? []).filter((c) => c.visible && c.rect[2] > 8 && c.rect[3] > 8);
    if (ch.length < 2) continue;
    const isRow = /grid/.test(s.display ?? "") || (/flex/.test(s.display ?? "") && !/column/.test(s["flex-direction"] ?? ""));
    if (!isRow) continue;
    const sameRow = ch.filter((c) => Math.abs(c.rect[1] - ch[0]!.rect[1]) < 24);
    const widthsRow = sameRow.map((c) => c.rect[2]);
    const equal = widthsRow.length > 1 && Math.max(...widthsRow) - Math.min(...widthsRow) < Math.max(...widthsRow) * 0.08;
    const firstScreen = e.rect[1] < vh * 1.1;
    if (/grid/.test(s.display ?? "")) {
      const cols = countTracks(s["grid-template-columns"]);
      const sizes = new Set(ch.map((c) => `${Math.round(c.rect[2])}x${Math.round(c.rect[3])}`));
      if (cols >= 3 && sizes.size > Math.min(ch.length - 1, 3) && ch.length >= 4) add({ pattern: "bento-grid", selectors: [e.sel], detail: `${cols}-track grid whose ${ch.length} children have ${sizes.size} different sizes`, count: 1, provenance: "inferred" });
      else if (cols === 3 && equal && sameRow.length >= 3) add({ pattern: "three-column-card-grid", selectors: [e.sel], detail: `3 equal columns, ${ch.length} items, gap ${s["column-gap"]}`, count: 1, provenance: "derived" });
      else if (cols >= 2 && equal) add({ pattern: cols === 2 ? "two-column" : "n-column-grid", selectors: [e.sel], detail: `${cols} equal columns, gap ${s["column-gap"]}`, count: 1, provenance: "derived" });
      else if (cols >= 2 && !equal && sameRow.length >= 2) add({ pattern: "asymmetric-layout", selectors: [e.sel], detail: `columns ${s["grid-template-columns"]}`, count: 1, provenance: "derived" });
    } else if (sameRow.length >= 2) {
      if (sameRow.length === 3 && equal && e.rect[2] > vw * 0.5) add({ pattern: "three-column-card-grid", selectors: [e.sel], detail: "flex row of 3 equal items", count: 1, provenance: "derived" });
      else if (sameRow.length === 2 && firstScreen && e.rect[3] > 250 && e.rect[2] > vw * 0.6 && el_hasHeading(e, kids, snap)) add({ pattern: "split-hero", selectors: [e.sel], detail: "two side-by-side blocks in the first screen, one containing a heading", count: 1, provenance: "inferred" });
      else if (sameRow.length === 2 && e.rect[2] > vw * 0.5 && widthsRow.some((w) => w < e.rect[2] * 0.35) && widthsRow.some((w) => w > e.rect[2] * 0.55)) add({ pattern: "sidebar-layout", selectors: [e.sel], detail: `narrow (${Math.round(Math.min(...widthsRow))}px) + wide (${Math.round(Math.max(...widthsRow))}px) columns`, count: 1, provenance: "inferred" });
      else if (sameRow.length === 2 && equal && e.rect[2] > vw * 0.5) add({ pattern: "two-column", selectors: [e.sel], detail: "two equal flex columns", count: 1, provenance: "derived" });
      else if (sameRow.length === 2 && !equal && e.rect[2] > vw * 0.5) add({ pattern: "asymmetric-layout", selectors: [e.sel], detail: `columns ${widthsRow.map((w) => Math.round(w)).join(" / ")}px`, count: 1, provenance: "derived" });
    }
  }
  if (aside && sidebarSide) add({ pattern: "sidebar-layout", selectors: [aside.sel], detail: `<aside> ${Math.round(aside.rect[2])}px on the ${sidebarSide}`, count: 1, provenance: "derived" });

  // collapse duplicates
  const merged = new Map<string, LayoutAnalysis["patterns"][number]>();
  for (const p of patterns) {
    const k = `${p.pattern}|${p.detail}`;
    const ex = merged.get(k);
    if (ex) { ex.count += p.count; ex.selectors = [...new Set([...ex.selectors, ...p.selectors])].slice(0, 4); } else merged.set(k, { ...p });
  }
  const topKeys = <K>(m: Map<K, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]);

  return {
    display,
    grids: [...grids.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, 8).map(([k, g]) => ({ template: k.split("|")[0]!, columns: g.columns, gapPx: g.gap, count: g.count, elements: topKeys(g.els).slice(0, 3).map(([s]) => s) })),
    flex: [...flex.values()].sort((a, b) => b.count - a.count).slice(0, 8),
    alignment: topKeys(align).slice(0, 4).map(([textAlign, count]) => ({ textAlign, count })),
    header: { present: !!header, heightPx: header ? Math.round(header.rect[3]) : null, position: hs?.position ?? null, layout: hs ? (/flex/.test(hs.display ?? "") ? `flex ${hs["flex-direction"]} / justify ${hs["justify-content"]}` : hs.display ?? null) : null, selector: header?.sel ?? null },
    footer: { present: !!footer, heightPx: footer ? Math.round(footer.rect[3]) : null, columns: footer ? (/grid/.test(st(footer).display ?? "") ? countTracks(st(footer)["grid-template-columns"]) : null) : null, selector: footer?.sel ?? null },
    sidebar: { present: !!aside, widthPx: aside ? Math.round(aside.rect[2]) : null, side: sidebarSide, selector: aside?.sel ?? null },
    sticky: sticky.slice(0, 10),
    zIndex: [...z.entries()].sort((a, b) => a[0] - b[0]).map(([value, r]) => ({ value, count: r.count, elements: r.els })),
    overflow: topKeys(overflow).slice(0, 5).map(([value, count]) => ({ value, count })),
    positioning,
    sectionWidths: topKeys(widths).slice(0, 6).map(([widthPx, count]) => ({ widthPx, count })),
    patterns: [...merged.values()].slice(0, 20),
  };
}

function el_hasHeading(e: RawElement, kids: Map<number, RawElement[]>, snap: RawSnapshot): boolean {
  const stack = [...(kids.get(e.i) ?? [])];
  let n = 0;
  while (stack.length && n++ < 200) { const c = stack.pop()!; if (/^h[1-3]$/.test(c.tag)) return true; stack.push(...(kids.get(c.i) ?? [])); }
  void snap;
  return false;
}
