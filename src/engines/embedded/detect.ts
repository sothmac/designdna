import type { RawElement, RawSnapshot } from "@/engines/dom/types";

export interface EmbeddedRegion { root: number; sel: string; rect: [number, number, number, number]; elements: number; smallText: number; reason: string }
export interface EmbeddedInfo { indices: Set<number>; regions: EmbeddedRegion[] }

const NAME_HINT = /(^|[.\-_])(mock|mockup|screenshot|demo|preview|app-?window|browser-?frame|device|dashboard|kanban|playground|terminal|editor)([.\-_]|$)/i;
const px = (v: string | undefined) => parseFloat(v ?? "") || 0;

/**
 * Embedded product UI (mock-ups, demo windows, screenshots rendered as DOM) is not the page's own design language.
 * A region qualifies when a sizeable box is dense with small text (typical of app UI) or is explicitly named like a mock-up
 * and contains many elements. Footers/navigation/headers are never treated as embedded.
 */
export function detectEmbedded(snap: RawSnapshot): EmbeddedInfo {
  const kids = new Map<number, RawElement[]>();
  for (const e of snap.elements) if (e.p >= 0) (kids.get(e.p) ?? kids.set(e.p, []).get(e.p)!).push(e);
  const small = new Array<number>(snap.elements.length).fill(0), text = new Array<number>(snap.elements.length).fill(0), count = new Array<number>(snap.elements.length).fill(0);
  for (let i = snap.elements.length - 1; i >= 0; i--) {
    const e = snap.elements[i]!;
    let s = 0, t = 0, c = 1;
    if (e.visible && e.t) { t = 1; if (px(snap.styles[e.s]!["font-size"]) <= 13) s = 1; }
    for (const k of kids.get(i) ?? []) { s += small[k.i]!; t += text[k.i]!; c += count[k.i]!; }
    small[i] = s; text[i] = t; count[i] = c;
  }
  const indices = new Set<number>();
  const regions: EmbeddedRegion[] = [];
  const mark = (root: number) => { const stack = [root]; while (stack.length) { const i = stack.pop()!; indices.add(i); for (const k of kids.get(i) ?? []) stack.push(k.i); } };
  const vw = snap.viewport.width;
  for (const e of snap.elements) {
    if (indices.has(e.i) || !e.visible || e.depth < 2 || /^(footer|nav|header)$/.test(e.landmark) || /^(html|body|main|header|footer|nav)$/.test(e.tag)) continue;
    const [, , w, h] = e.rect;
    if (w < 240 || h < 140 || w > vw * 0.99 && h > 1400) continue;
    const dense = small[e.i]! >= 10 && text[e.i]! >= 12 && small[e.i]! / text[e.i]! >= 0.65;
    const named = NAME_HINT.test(e.sel) && count[e.i]! >= 12;
    if (!dense && !named) continue;
    // Prefer the tightest box that still holds the dense content: skip a parent whose own content is mostly NOT dense.
    const parent = e.p >= 0 ? snap.elements[e.p] : undefined;
    if (dense && parent && small[parent.i]! === small[e.i]! && parent.depth >= 2 && !/^(html|body|main)$/.test(parent.tag) && parent.rect[2] * parent.rect[3] <= w * h * 1.15) continue;
    mark(e.i);
    regions.push({ root: e.i, sel: e.sel, rect: e.rect, elements: count[e.i]!, smallText: small[e.i]!, reason: dense ? `${small[e.i]} small-text (≤13px) elements out of ${text[e.i]} text elements in a ${Math.round(w)}×${Math.round(h)}px box` : "named like a mock-up/demo with many child elements" });
  }
  return { indices, regions };
}

/** Context of a text element, used to separate page typography from navigation/footer/component/embedded. */
export type TextContext = "embedded" | "navigation" | "footer" | "component" | "page";
export function textContext(el: RawElement, embedded: Set<number>): TextContext {
  if (embedded.has(el.i)) return "embedded";
  if (el.landmark === "footer") return "footer";
  if (el.landmark === "nav" || (el.landmark === "header" && el.tag === "a")) return "navigation";
  if (/^(button|input|select|textarea|label)$/.test(el.tag) || el.attrs.role === "button") return "component";
  return "page";
}
