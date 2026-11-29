import type { RawElement, StyleMap } from "@/engines/dom/types";
import { parseColor } from "@/engines/colors/parse";

const px = (v: string | undefined) => parseFloat(v ?? "") || 0;

/** Many sites build buttons from <a> without any "btn" class. Geometry + fill reveals them: short label, solid fill, padding, button-sized box. */
export function isLinkButton(el: RawElement, st: StyleMap): boolean {
  const label = el.t || el.lt || "";
  if (el.tag !== "a" || !label || label.length > 32 || el.cc > 3) return false;
  const bg = parseColor(st["background-color"] ?? "");
  if (!bg || bg.a < 0.6) return false;
  const [, , w, h] = el.rect;
  // Fixed-height flex buttons have 0 vertical padding; a button-sized box (≥28px) with horizontal padding qualifies too.
  // Flex-centred buttons often have no padding at all (the box size does the work): a solid, button-sized, text-centred flex box qualifies.
  const flexCentred = /flex/.test(st.display ?? "") && w >= 80 && h >= 36 && (st["justify-content"] === "center" || st["text-align"] === "center");
  return (px(st["padding-left"]) >= 10 && (px(st["padding-top"]) >= 5 || h >= 28) || flexCentred) && h >= 24 && h <= 72 && w >= 48 && w <= 420;
}
