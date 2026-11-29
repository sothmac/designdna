import type { Composition, Section } from "./types";

/** Structural description only: geometry, alignment, spacing and grids measured on the page. No source text, markup or scripts. */
function sectionLines(s: Section): string[] {
  const out: string[] = [];
  out.push(`${s.fullWidthBackground ? "Full-width " + s.background.kind + " background" : "Page background"}${s.contentMaxWidthPx ? `, ${s.align.content === "center" ? "centred " : ""}${Math.round(s.contentMaxWidthPx)}px content container` : ""}`);
  if (s.paddingTopPx || s.paddingBottomPx) out.push(`Vertical padding ${Math.round(s.paddingTopPx)}px top / ${Math.round(s.paddingBottomPx)}px bottom${s.paddingXPx ? `; ${Math.round(s.paddingXPx)}px side gutter` : ""}`);
  if (s.heading) out.push(`${s.align.heading ?? "left"}-aligned ${s.heading.tag.toUpperCase()} at ${s.heading.fontSizePx}px, ${Math.round(s.heading.widthPx)}px wide${s.textWidthPx ? `; body text at most ${Math.round(s.textWidthPx)}px wide` : ""}`);
  if (s.grid.kind !== "stack") out.push(`${s.grid.columns}-column ${s.grid.kind}${s.grid.gapPx ? `, ${s.grid.gapPx}px gap` : ""}${new Set(s.grid.ratios.map((r) => r.toFixed(2))).size > 1 ? `, column ratios ${s.grid.ratios.map((r) => r.toFixed(2)).join(" : ")}` : ", equal columns"}`);
  const comps = Object.entries(s.components).filter(([t]) => !/^(text-link|divider|list)$/.test(t)).slice(0, 4).map(([t, n]) => `${n}× ${t}`).join(", ");
  if (comps) out.push(`Contains: ${comps}`);
  if (s.embeddedShare >= 0.2) out.push(`Embedded product interface covers ${Math.round(s.embeddedShare * 100)}% of the section`);
  if (s.rect.height) out.push(`Height ${Math.round(s.rect.height)}px at the measured viewport`);
  for (const r of s.responsive.slice(0, 4)) out.push(`Responsive — ${r}`);
  return out;
}

export function buildBlueprintMd(c: Composition, lang: "en" | "tr" = "en"): string {
  const T = (en: string, tr: string) => (lang === "tr" ? tr : en);
  const lines: string[] = [`# ${T("Page Blueprint", "Sayfa Planı")}`, "", T("Structure of the analysed page, reconstructed from measurements. It describes layout and spacing only — never the original content, markup or scripts. Section types are heuristic (`inferred`).", "Analiz edilen sayfanın ölçümlerden çıkarılan yapısı. Yalnızca yerleşim ve boşlukları anlatır; özgün içerik, HTML veya betik içermez. Bölüm türleri sezgiseldir (`inferred`)."), "", `**${T("Page kind", "Sayfa türü")}:** ${c.pageKind.kind} _(${c.pageKind.provenance}; ${c.pageKind.evidence.join("; ")})_`, `**${T("Order", "Sıra")}:** ${c.map || "—"}`, ""];
  const h = c.header;
  if (h.present) {
    lines.push(`## ${T("Header", "Header")}`);
    const hl = [`${h.fullWidthBackground ? "Full-width" : "Contained"} ${h.background?.transparent ? "transparent" : h.background?.css} background${h.backdropFilter ? `, backdrop-filter ${h.backdropFilter}` : ""}${h.borderBottom ? `, bottom border ${h.borderBottom}` : ""}`, `${h.position ?? "static"} positioning, ${h.heightPx}px height, ${h.containerWidthPx}px content container`, h.logo ? `Logo aligned ${h.logo.placement} (${h.logo.widthPx}px wide)` : "No logo element detected", h.navigation ? `Navigation aligned ${h.navigation.placement}: ${h.navigation.itemCount} links, ${h.navigation.itemGapPx ?? "n/a"}px between items, ${h.navigation.fontSizePx}px / ${h.navigation.fontWeight}` : "No navigation link row detected", h.cta ? `Action button${h.cta.count > 1 ? "s" : ""} aligned ${h.cta.placement}` : "No action button in the header",
      h.mobile.analysed ? `Narrow viewport: ${h.mobile.navLinksVisible ?? "?"} nav link(s) visible, menu button ${h.mobile.menuButtonVisible ? "present" : "not detected"}; menu contents unknown (never opened)` : "Mobile header not analysed"];
    hl.forEach((l) => lines.push(`- ${l}`));
    lines.push("");
  }
  for (const s of c.sections.filter((x) => x.type !== "header")) {
    lines.push(`## ${s.order}. ${s.type} _(${s.provenance}, confidence ${s.confidence.toFixed(2)} — heuristic)_`);
    lines.push(`_${T("Evidence", "Kanıt")}: ${s.evidence.join("; ")}_`);
    sectionLines(s).forEach((l) => lines.push(`- ${l}`));
    lines.push("");
  }
  if (c.transformations.length) { lines.push(`## ${T("Responsive transformations", "Responsive dönüşümler")}`); c.transformations.slice(0, 24).forEach((t) => lines.push(`- **${t.viewport} · ${t.scope}:** ${t.change} _(${t.provenance})_`)); lines.push(""); }
  if (c.hierarchy.rules.length) { lines.push(`## ${T("Visual hierarchy", "Görsel hiyerarşi")}`); c.hierarchy.rules.forEach((r) => lines.push(`- ${r.text} _(${r.provenance})_`)); lines.push(""); }
  c.notes.forEach((n) => lines.push(`> ${n}`));
  return lines.join("\n") + "\n";
}
