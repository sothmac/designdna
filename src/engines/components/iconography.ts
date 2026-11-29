import { z } from "zod";
import type { RawSnapshot } from "@/engines/dom/types";

export const IconographySchema = z.object({
  svgCount: z.number(),
  sizesPx: z.array(z.object({ px: z.number(), count: z.number() })),
  style: z.enum(["stroke", "fill", "mixed", "unknown"]),
  inlineInInteractive: z.number(),
  iconFontFamilies: z.array(z.string()),
  imgIcons: z.number(),
});
export type Iconography = z.infer<typeof IconographySchema>;

/** Icons only: small inline SVGs (≤ 64px). Larger SVGs are illustrations/logos and are not counted. */
export function analyzeIconography(snap: RawSnapshot): Iconography {
  const sizes = new Map<number, number>();
  let stroke = 0, fill = 0, inInteractive = 0, svgCount = 0, imgIcons = 0;
  for (const e of snap.elements) {
    if (!e.visible) continue;
    const st = snap.styles[e.s]!;
    if (e.tag === "svg" && e.rect[2] <= 64 && e.rect[3] <= 64 && e.rect[2] >= 8) {
      svgCount++;
      const w = Math.round(e.rect[2]);
      sizes.set(w, (sizes.get(w) ?? 0) + 1);
      const hasStroke = st.stroke && st.stroke !== "none", hasFill = st.fill && st.fill !== "none";
      if (hasStroke && !hasFill) stroke++; else if (hasFill && !hasStroke) fill++; else if (hasFill && hasStroke) { stroke++; fill++; }
      const parent = snap.elements[e.p];
      if (parent && /^(button|a)$/.test(parent.tag)) inInteractive++;
    }
    if (e.tag === "img" && e.rect[2] <= 40 && e.rect[3] <= 40 && /icon/i.test(e.sel)) imgIcons++;
  }
  const iconFonts = [...new Set(snap.fontFaces.map((f) => f.family).filter((f) => /icon|awesome|material|symbols|glyph|feather|lucide|remix/i.test(f)))];
  return {
    svgCount, sizesPx: [...sizes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([px, count]) => ({ px, count })),
    style: svgCount === 0 ? "unknown" : stroke && fill ? (Math.abs(stroke - fill) < svgCount * 0.5 ? "mixed" : stroke > fill ? "stroke" : "fill") : stroke ? "stroke" : fill ? "fill" : "unknown",
    inlineInInteractive: inInteractive, iconFontFamilies: iconFonts, imgIcons,
  };
}
