import type { RawSnapshot } from "@/engines/dom/types";
import type { ComponentAnalysis } from "@/engines/components/detect";
import type { SemanticColors } from "@/engines/colors/semantic";
import { detectEmbedded } from "@/engines/embedded/detect";
import type { Hierarchy, Section } from "./types";

const px = (v: string | undefined) => parseFloat(v ?? "") || 0;

/** Relative prominence from measured size, weight, position and area. Embedded product UI is a visual anchor, not page typography. */
export function analyzeHierarchy(snap: RawSnapshot, sections: Section[], comps: ComponentAnalysis | null, sem: SemanticColors | null): Hierarchy {
  const emb = detectEmbedded(snap);
  const vh = snap.viewport.height;
  const secOf = (y: number) => sections.find((s) => y >= s.rect.y - 1 && y < s.rect.y + s.rect.height)?.order ?? null;
  const heads = snap.elements.filter((e) => e.visible && e.t && !emb.indices.has(e.i) && (/^h[1-6]$/.test(e.tag) || (e.p >= 0 && /^h[1-6]$/.test(snap.elements[e.p]!.tag))));
  const rows = heads.map((e) => { const s = snap.styles[e.s]!; const tag = /^h[1-6]$/.test(e.tag) ? e.tag : snap.elements[e.p]!.tag; return { e, size: px(s["font-size"]), weight: parseInt(s["font-weight"] ?? "400", 10) || 400, tag }; }).sort((a, b) => b.size - a.size || a.e.rect[1] - b.e.rect[1]);
  const top = rows.find((r) => r.e.rect[1] < vh * 1.5) ?? rows[0];
  const sizes = [...new Set(rows.map((r) => r.size))].sort((a, b) => b - a);
  const next = top ? sizes.find((s) => s < top.size) : undefined;
  const supp = new Map<string, { fontSizePx: number; fontWeight: number; count: number }>();
  for (const r of rows) { if (r === top || r.size >= (top?.size ?? 0) && r.e.rect[1] < vh) continue; const k = `${r.size}|${r.weight}`; const v = supp.get(k) ?? { fontSizePx: r.size, fontWeight: r.weight, count: 0 }; v.count++; supp.set(k, v); }
  const paras = snap.elements.filter((e) => e.visible && e.tag === "p" && e.t.length > 20 && !emb.indices.has(e.i) && e.rect[1] < vh * 1.5).sort((a, b) => a.rect[1] - b.rect[1]);
  const para = paras[0];
  const cand = sem?.ctaCandidates ?? [];
  const main = cand[0], second = cand[1];
  const anchors: Hierarchy["visualAnchors"] = emb.regions.map((r) => ({ kind: "embedded-product-ui" as const, widthPx: Math.round(r.rect[2]), heightPx: Math.round(r.rect[3]), sectionOrder: secOf(r.rect[1]) }));
  for (const e of snap.elements) if (e.visible && /^(img|video|picture|canvas)$/.test(e.tag) && e.rect[2] >= snap.viewport.width * 0.3 && e.rect[3] >= 160 && !emb.indices.has(e.i)) anchors.push({ kind: "large-media", widthPx: Math.round(e.rect[2]), heightPx: Math.round(e.rect[3]), sectionOrder: secOf(e.rect[1]) });
  const decorative = snap.elements.filter((e) => e.visible && !e.t && !e.hasSvg && e.cc === 0 && (e.attrs["aria-hidden"] === "true" || /^(absolute|fixed)$/.test(snap.styles[e.s]!.position ?? "") && e.rect[2] * e.rect[3] > 20000 && snap.styles[e.s]!["pointer-events"] === "none")).length;
  const rules: Hierarchy["rules"] = [];
  if (top) rules.push({ text: `The dominant heading is ${top.size}px/${top.weight}${next ? ` — ${(top.size / next).toFixed(1)}× the next heading size (${next}px)` : ""}${secOf(top.e.rect[1]) ? `, placed in section ${secOf(top.e.rect[1])}` : ""}; no other text outweighs it in the first screen.`, provenance: "derived" });
  if (para) rules.push({ text: `Supporting copy under it is ${px(snap.styles[para.s]!["font-size"])}px and at most ${Math.round(para.rect[2])}px wide.`, provenance: "observed" });
  if (main) rules.push({ text: `Main action: the group "${main.id}" (score ${main.score}); ${second ? `the second action "${second.id}" is visually lighter (score ${second.score}).` : "no second action ranks near it."}`, provenance: "inferred" });
  if (anchors.length) rules.push({ text: `Visual anchors: ${anchors.slice(0, 3).map((a) => `${a.kind} ${a.widthPx}×${a.heightPx}px`).join(", ")}.`, provenance: "observed" });
  if (emb.regions.length) rules.push({ text: `${emb.regions.length} embedded product-UI region(s) were excluded from page typography and brand colour.`, provenance: "inferred" });
  return {
    dominantHeading: top ? { selector: top.e.sel, fontSizePx: top.size, fontWeight: top.weight, ratioToNext: next ? +(top.size / next).toFixed(2) : null, sectionOrder: secOf(top.e.rect[1]) } : null,
    supportingHeadings: [...supp.values()].sort((a, b) => b.fontSizePx - a.fontSizePx).slice(0, 4),
    supportingBody: para ? { fontSizePx: px(snap.styles[para.s]!["font-size"]), maxWidthPx: Math.round(para.rect[2]) } : null,
    mainCta: main ? { text: main.text, group: main.id } : null, secondaryCta: second ? { text: second.text, group: second.id } : null,
    visualAnchors: anchors.slice(0, 5), decorativeElements: decorative, embeddedRegions: emb.regions.length, rules,
  };
}
void (null as unknown as ComponentAnalysis);
