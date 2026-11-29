import { z } from "zod";
import type { RawSnapshot } from "@/engines/dom/types";
import { findColorTokens, parseColor, toHex } from "@/engines/colors/parse";

const ShadowLayer = z.object({ x: z.number(), y: z.number(), blur: z.number(), spread: z.number(), color: z.string(), colorHex: z.string().nullable(), inset: z.boolean() });
export const EffectsAnalysisSchema = z.object({
  shadows: z.array(z.object({ id: z.string(), css: z.string(), layers: z.array(ShadowLayer), kind: z.enum(["elevation", "inset", "ring", "glow", "outline-like"]), elevation: z.number(), count: z.number(), components: z.array(z.string()) })),
  textShadows: z.array(z.object({ css: z.string(), count: z.number(), components: z.array(z.string()) })),
  filters: z.array(z.object({ property: z.enum(["filter", "backdrop-filter"]), value: z.string(), blurPx: z.number().nullable(), count: z.number(), components: z.array(z.string()) })),
  opacity: z.array(z.object({ value: z.number(), count: z.number() })),
  blendModes: z.array(z.object({ value: z.string(), count: z.number() })),
  masks: z.array(z.object({ value: z.string(), count: z.number() })),
  clipPaths: z.array(z.object({ value: z.string(), count: z.number() })),
  glows: z.number(),
});
export type EffectsAnalysis = z.infer<typeof EffectsAnalysisSchema>;

const splitTop = (v: string): string[] => {
  const out: string[] = []; let d = 0, cur = "";
  for (const ch of v) { if (ch === "(") d++; if (ch === ")") d--; if (ch === "," && d === 0) { out.push(cur.trim()); cur = ""; } else cur += ch; }
  if (cur.trim()) out.push(cur.trim());
  return out;
};
export function parseShadow(value: string) {
  return splitTop(value).map((layer) => {
    const colorTok = findColorTokens(layer)[0] ?? "";
    const rest = layer.replace(colorTok, "").trim();
    const inset = /\binset\b/.test(rest);
    const nums = (rest.replace("inset", "").match(/-?\d*\.?\d+(?:px)?/g) ?? []).map((n) => parseFloat(n));
    const c = colorTok ? parseColor(colorTok) : null;
    return { x: nums[0] ?? 0, y: nums[1] ?? 0, blur: nums[2] ?? 0, spread: nums[3] ?? 0, color: colorTok, colorHex: c ? toHex(c) : null, inset };
  });
}
type Bucket = Map<string, { count: number; comps: Map<string, number> }>;
const bump = (m: Bucket, k: string, comp: string) => {
  const e = m.get(k) ?? { count: 0, comps: new Map() }; e.count++; e.comps.set(comp, (e.comps.get(comp) ?? 0) + 1); m.set(k, e);
};
const comps = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([s]) => s);

export function analyzeEffects(snap: RawSnapshot): EffectsAnalysis {
  const sh: Bucket = new Map(), ts: Bucket = new Map(), fl: Bucket = new Map();
  const op = new Map<string, number>(), bm = new Map<string, number>(), mk = new Map<string, number>(), cp = new Map<string, number>();
  for (const e of snap.elements) {
    if (!e.visible) continue;
    const s = snap.styles[e.s]!;
    if (s["box-shadow"] && s["box-shadow"] !== "none") bump(sh, s["box-shadow"], e.sel);
    if (s["text-shadow"] && s["text-shadow"] !== "none" && e.t) bump(ts, s["text-shadow"], e.sel);
    if (s.filter && s.filter !== "none") bump(fl, `filter|${s.filter}`, e.sel);
    if (s["backdrop-filter"] && s["backdrop-filter"] !== "none") bump(fl, `backdrop-filter|${s["backdrop-filter"]}`, e.sel);
    const o = parseFloat(s.opacity ?? "1");
    if (o < 1 && e.t) op.set(o.toFixed(2), (op.get(o.toFixed(2)) ?? 0) + 1);
    if (s["mix-blend-mode"] && s["mix-blend-mode"] !== "normal") bm.set(s["mix-blend-mode"], (bm.get(s["mix-blend-mode"]) ?? 0) + 1);
    if (s["mask-image"] && s["mask-image"] !== "none") mk.set(s["mask-image"].slice(0, 100), (mk.get(s["mask-image"].slice(0, 100)) ?? 0) + 1);
    if (s["clip-path"] && s["clip-path"] !== "none") cp.set(s["clip-path"].slice(0, 100), (cp.get(s["clip-path"].slice(0, 100)) ?? 0) + 1);
  }
  let glows = 0;
  const shadows = [...sh.entries()].map(([css, v]) => {
    const layers = parseShadow(css);
    const inset = layers.every((l) => l.inset);
    const ring = layers.some((l) => l.x === 0 && l.y === 0 && l.blur === 0 && l.spread > 0);
    const glow = layers.some((l) => l.x === 0 && l.y === 0 && l.blur >= 8 && !l.inset && (parseColor(l.color)?.oklch.C ?? 0) > 0.08);
    const kind = inset ? "inset" : glow ? "glow" : ring && layers.length === 1 ? "ring" : layers.every((l) => l.blur === 0 && l.spread === 0) ? "outline-like" : "elevation";
    if (glow) glows += v.count;
    const elevation = layers.reduce((s, l) => s + Math.abs(l.y) + l.blur / 2, 0);
    return { css, layers, kind: kind as "elevation", elevation: +elevation.toFixed(1), count: v.count, components: comps(v.comps) };
  }).sort((a, b) => a.elevation - b.elevation).map((s, i) => ({ id: `shadow-${i + 1}`, ...s }));
  return {
    shadows,
    textShadows: [...ts.entries()].map(([css, v]) => ({ css, count: v.count, components: comps(v.comps) })).sort((a, b) => b.count - a.count).slice(0, 5),
    filters: [...fl.entries()].map(([k, v]) => { const [property, value] = k.split("|") as ["filter", string]; const b = value.match(/blur\((-?\d*\.?\d+)px\)/); return { property, value: value!, blurPx: b ? parseFloat(b[1]!) : null, count: v.count, components: comps(v.comps) }; }).sort((a, b) => b.count - a.count).slice(0, 8),
    opacity: [...op.entries()].map(([v, count]) => ({ value: parseFloat(v), count })).sort((a, b) => b.count - a.count).slice(0, 6),
    blendModes: [...bm.entries()].map(([value, count]) => ({ value, count })),
    masks: [...mk.entries()].map(([value, count]) => ({ value, count })).slice(0, 4),
    clipPaths: [...cp.entries()].map(([value, count]) => ({ value, count })).slice(0, 4),
    glows,
  };
}
