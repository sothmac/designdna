import type { RawSnapshot } from "@/engines/dom/types";
import type { ComponentAnalysis } from "@/engines/components/detect";
import type { SemanticColors } from "@/engines/colors/semantic";
import type { ViewportName } from "@/schemas/common";
import { analyzeHeader } from "./header";
import { analyzeHierarchy } from "./hierarchy";
import { classify, describeSections } from "./sections";
import type { Composition, Section, Transformation } from "./types";

export { describeSections, classify } from "./sections";
const ORDER: ViewportName[] = ["desktop", "laptop", "tablet", "mobile"];

function pageKind(sections: Section[], snap: RawSnapshot): Composition["pageKind"] {
  const ev: string[] = [];
  const hasAside = snap.elements.some((e) => e.visible && e.tag === "aside" && e.rect[2] < snap.viewport.width * 0.35);
  const long = snap.elements.filter((e) => e.visible && e.tag === "p" && e.t.length >= 40).length;
  const prices = sections.some((s) => s.type === "pricing");
  const cards = snap.elements.filter((e) => e.visible && /[$€£]\s?\d/.test(e.t)).length;
  const dash = snap.elements.some((e) => e.visible && /^(table)$/.test(e.tag)) && hasAside;
  if (dash) return { kind: "application", evidence: ["sidebar plus data table"], provenance: "inferred" };
  if (hasAside && long >= 5) return { kind: "documentation", evidence: ["narrow <aside> navigation beside long-form text"], provenance: "inferred" };
  if (cards >= 6 && !prices) return { kind: "storefront", evidence: [`${cards} price-like strings in a listing`], provenance: "inferred" };
  if (long >= 8 && sections.filter((s) => s.type === "hero" || s.type === "feature-grid").length === 0) return { kind: "editorial", evidence: [`${long} long paragraphs, no hero/feature-grid sections`], provenance: "inferred" };
  if (sections.some((s) => s.type === "hero" || s.type === "feature-grid" || s.type === "pricing" || s.type === "cta-section")) { ev.push(`sections: ${sections.map((s) => s.type).filter((t) => t !== "content-section").slice(0, 5).join(", ")}`); return { kind: "landing", evidence: ev, provenance: "inferred" }; }
  return { kind: "unknown", evidence: ["no kind-specific evidence"], provenance: "unknown" };
}

/** Which section at another viewport corresponds to this one: the same root selector (nth occurrence) first, then the same type. */
function match(sec: Section, all: Section[], others: Section[]): Section | undefined {
  const sameSel = all.filter((a) => a.selector === sec.selector);
  const nth = sameSel.indexOf(sec);
  const candSel = others.filter((o) => o.selector === sec.selector);
  if (candSel.length && candSel[nth] ) return candSel[nth];
  if (sec.type !== "content-section") return others.filter((o) => o.type === sec.type)[nth] ?? others.find((o) => o.type === sec.type);
  return others.find((o) => o.order === sec.order);
}

export function compareSections(desktop: Section[], other: Section[], vp: string, out: Transformation[], perSection: Map<string, string[]>) {
  const gutD: number[] = [], gutO: number[] = [];
  for (const s of desktop) {
    const o = match(s, desktop, other);
    if (!o) { if (s.type !== "content-section" && s.type !== "header") { const t = `${s.type} no longer appears as a separate block`; perSection.get(s.id)!.push(`${vp}: ${t}`); out.push({ viewport: vp, scope: s.type, change: t, evidence: "no matching section at this viewport", provenance: "inferred" }); } continue; }
    const add = (change: string, evidence: string) => { perSection.get(s.id)!.push(`${vp}: ${change}`); out.push({ viewport: vp, scope: s.type, change, evidence, provenance: "derived" }); };
    if (s.type !== "header" && s.paddingXPx > 0 && s.contentMaxWidthPx && s.contentMaxWidthPx < s.rect.width * 0.95 && o.paddingXPx >= 0) { gutD.push(s.paddingXPx); gutO.push(o.paddingXPx); }
    if (s.type !== "header" && s.grid.columns !== o.grid.columns && s.grid.columns >= 2) add(o.grid.columns === 1 ? `${s.grid.columns}-column layout becomes a single column` : `${s.grid.columns} columns become ${o.grid.columns}`, `columns ${s.grid.columns} → ${o.grid.columns}`);
    if (s.heading && o.heading && Math.abs(s.heading.fontSizePx - o.heading.fontSizePx) >= 2) add(`heading ${o.heading.fontSizePx < s.heading.fontSizePx ? "shrinks" : "grows"} from ${s.heading.fontSizePx}px to ${o.heading.fontSizePx}px`, "heading font-size");
    if (Math.abs(s.paddingTopPx - o.paddingTopPx) >= 8 && s.paddingTopPx > 0 && s.type !== "header") add(`vertical padding changes from ${s.paddingTopPx}px to ${o.paddingTopPx}px`, "section top padding");
    if (s.align.heading && o.align.heading && s.align.heading !== o.align.heading) add(`heading alignment changes from ${s.align.heading} to ${o.align.heading}`, "heading position");
    if (s.density.media > 0 && o.density.media === 0) add("decorative/media content disappears", "media count 0");
  }
  const med = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]! : null);
  const gd = med(gutD), go = med(gutO);
  if (gd !== null && go !== null && Math.abs(gd - go) >= 8) out.push({ viewport: vp, scope: "page", change: `page gutters ${go < gd ? "become narrower" : "widen"}: ${Math.round(gd)}px → ${Math.round(go)}px (median of constrained sections)`, evidence: `${gutD.length} sections compared`, provenance: "derived" });
}

export interface CompositionInput {
  snaps: Partial<Record<ViewportName, RawSnapshot>>;
  components?: ComponentAnalysis | null;
  semantic?: SemanticColors | null;
  /** section root element index → crop path, captured while element handles were alive */
  crops?: Record<number, string>;
  /** narrow mobile snapshot used for header menu detection */
  mobile?: RawSnapshot | null;
}

export function analyzeComposition(inp: CompositionInput): Composition {
  const primaryVp = ORDER.find((v) => inp.snaps[v])!;
  const snap = inp.snaps[primaryVp]!;
  const drafts = describeSections(snap, inp.components ?? null, inp.crops ?? {});
  classify(drafts, snap);
  const sections = drafts.map((d) => d.section);
  const perSection = new Map(sections.map((s) => [s.id, [] as string[]]));
  const transformations: Transformation[] = [];
  const header = analyzeHeader(snap, inp.snaps.mobile ?? inp.mobile ?? null);
  for (const vp of ORDER.filter((v) => v !== primaryVp && inp.snaps[v])) {
    const o = inp.snaps[vp]!;
    const od = describeSections(o, inp.components ?? null); classify(od, o);
    compareSections(sections, od.map((d) => d.section), vp, transformations, perSection);
    const oh = analyzeHeader(o, null);
    if (header.present && header.navigation && oh.present && !oh.navigation) transformations.push({ viewport: vp, scope: "header", change: "desktop navigation links are no longer laid out in the header", evidence: `${header.navigation.itemCount} links → 0`, provenance: "derived" });
    if (header.present && header.heightPx && oh.heightPx && Math.abs(header.heightPx - oh.heightPx) >= 6) transformations.push({ viewport: vp, scope: "header", change: `header height changes from ${header.heightPx}px to ${oh.heightPx}px`, evidence: "header box", provenance: "derived" });
    // CTA group stacking: buttons in the hero that share a row on desktop but not here
    const hero = sections.find((s) => s.type === "hero"), heroO = od.find((d) => d.section.type === "hero")?.section;
    if (hero && heroO) {
      const rowOf = (sn: RawSnapshot, s: Section) => { const b = sn.elements.filter((e) => e.visible && (e.tag === "button" || e.tag === "a") && e.t && e.rect[1] >= s.rect.y && e.rect[1] < s.rect.y + s.rect.height && /(btn|button|cta|pill)/i.test(e.sel) || (e.tag === "button" && e.visible && e.rect[1] >= s.rect.y && e.rect[1] < s.rect.y + s.rect.height)); return b; };
      const bd = rowOf(snap, hero), bo = rowOf(o, heroO);
      if (bd.length >= 2 && bo.length >= 2) { const sameRowD = Math.abs(bd[0]!.rect[1] - bd[1]!.rect[1]) < 12, sameRowO = Math.abs(bo[0]!.rect[1] - bo[1]!.rect[1]) < 12; if (sameRowD && !sameRowO) { const msg = "the horizontal action group in the hero becomes vertically stacked"; transformations.push({ viewport: vp, scope: "hero", change: msg, evidence: "button y-positions", provenance: "derived" }); perSection.get(hero.id)!.push(`${vp}: ${msg}`); } }
    }
  }
  const sec2 = sections.map((s) => ({ ...s, responsive: perSection.get(s.id) ?? [] }));
  const hier = analyzeHierarchy(snap, sec2, inp.components ?? null, inp.semantic ?? null);
  const gut = sec2.filter((s) => s.paddingXPx > 0 && s.type !== "header" && s.type !== "footer").map((s) => s.paddingXPx).sort((a, b) => a - b);
  const kind = pageKind(sec2, snap);
  return {
    schemaVersion: 2, pageKind: kind, sections: sec2, header, hierarchy: hier,
    map: sec2.map((s) => s.type).join(" → "), transformations, pageGutterPx: gut.length ? gut[Math.floor(gut.length / 2)]! : null,
    notes: [sec2.some((s) => s.type === "content-section") ? "Sections typed `content-section` had no classification evidence and are described by measurements only." : "", "Section types come from DOM semantics, geometry and class/id names — heuristics, not ground truth.", "Mobile-menu contents are never opened, so they are unknown."].filter(Boolean),
  };
}
