import type { RawSnapshot } from "@/engines/dom/types";
import { detectEmbedded } from "@/engines/embedded/detect";
import type { SpacingAnalysis } from "./types";

const px = (v: string | undefined): number | null => {
  if (!v || v === "auto" || v === "normal" || v === "none") return null;
  if (!/px$/.test(v)) return null;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
};
const r1 = (n: number) => Math.round(n * 100) / 100;
function tally<K extends string | number>(m: Map<K, number>, k: K, n = 1) { m.set(k, (m.get(k) ?? 0) + n); }
const top = <K>(m: Map<K, number>, n = 12) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);

export function analyzeSpacing(snap: RawSnapshot): SpacingAnalysis {
  const spacing = new Map<number, { count: number; props: Record<string, number> }>();
  const radius = new Map<string, { px: number | null; kind: "none" | "px" | "pill" | "circle"; count: number; els: Map<string, number> }>();
  const borders = new Map<string, { w: number; style: string; count: number }>();
  const maxWidths = new Map<number, { count: number; els: Map<string, number> }>();
  const centered = new Map<number, { count: number; els: Map<string, number> }>();
  const secPad = new Map<number, number>();
  const secGap = new Map<number, number>();
  const gutters = new Map<string, { px: number; count: number; source: string }>();
  const sizing: Record<string, { h: Map<number, number>; px: Map<number, number> }> = {};
  const aspect = new Map<string, number>();
  let measured = 0, embeddedExcluded = 0;
  const vw = snap.viewport.width;
  const emb = detectEmbedded(snap);
  const ctxMap: Record<string, Map<number, number>> = {};
  let curCtx = "content";

  const addSpace = (v: number | null, prop: string) => {
    if (v === null || v <= 0 || v > 600) return;
    const key = r1(v);
    { const m = (ctxMap[curCtx] ??= new Map()); m.set(key, (m.get(key) ?? 0) + 1); }
    const e = spacing.get(key) ?? { count: 0, props: {} };
    e.count++;
    e.props[prop] = (e.props[prop] ?? 0) + 1;
    spacing.set(key, e);
  };

  for (const el of snap.elements) {
    if (!el.visible) continue;
    if (emb.indices.has(el.i)) { embeddedExcluded++; continue; }
    measured++;
    const st = snap.styles[el.s]!;
    curCtx = el.landmark === "nav" || (el.landmark === "header" && el.tag === "a") ? "navigation" : /^(button|input|select|textarea)$/.test(el.tag) || el.attrs.role === "button" || (el.rect[3] <= 40 && el.cc === 0 && el.t.length > 0 && el.tag !== "p") ? "component" : /flex|grid/.test(st.display ?? "") ? "grid" : /^inline/.test(st.display ?? "") ? "inline" : /^(section|header|footer|main)$/.test(el.tag) ? "section" : "content";
    const inline = st.display === "inline";
    for (const side of ["top", "right", "bottom", "left"]) {
      if (!inline) addSpace(px(st[`padding-${side}`]), "padding");
      addSpace(px(st[`margin-${side}`]), "margin");
    }
    if (/flex|grid/.test(st.display ?? "")) {
      addSpace(px(st["row-gap"]), "gap");
      if (st["column-gap"] !== st["row-gap"]) addSpace(px(st["column-gap"]), "gap");
    }
    // radius
    const rawR = st["border-top-left-radius"] ?? "0px";
    const rv = px(rawR);
    const pct = /%$/.test(rawR) ? parseFloat(rawR) : null;
    if ((rv !== null && rv > 0) || (pct !== null && pct > 0)) {
      const [, , w, h] = el.rect;
      const minDim = Math.min(w, h);
      let kind: "px" | "pill" | "circle" = "px";
      let key = rawR;
      let val = rv;
      if (pct !== null && pct >= 50) { kind = w === h ? "circle" : "pill"; key = "50%"; val = null; }
      else if (rv !== null && rv >= minDim / 2 - 0.5 && minDim > 0) { kind = Math.abs(w - h) < 1 ? "circle" : "pill"; key = "9999px"; val = null; }
      const e = radius.get(key) ?? { px: val, kind, count: 0, els: new Map() };
      e.count++;
      tally(e.els, el.sel);
      radius.set(key, e);
    }
    // borders
    for (const side of ["top", "right", "bottom", "left"]) {
      const w = px(st[`border-${side}-width`]);
      const style = st[`border-${side}-style`] ?? st["border-top-style"] ?? "none";
      if (w && w > 0 && style !== "none") {
        const k = `${w}|${style}`;
        const e = borders.get(k) ?? { w, style, count: 0 };
        e.count++;
        borders.set(k, e);
      }
    }
    // containers
    const mw = px(st["max-width"]);
    if (mw && mw > 200 && mw < 3000 && !inline) {
      const e = maxWidths.get(mw) ?? { count: 0, els: new Map() };
      e.count++; tally(e.els, el.sel); maxWidths.set(mw, e);
    }
    const [x, , w] = el.rect;
    const leftGap = x, rightGap = vw - (x + w);
    if (w > 320 && w < vw - 8 && Math.abs(leftGap - rightGap) < 2 && leftGap > 4 && el.depth <= 6 && /block|flex|grid/.test(st.display ?? "")) {
      const k = r1(w);
      const e = centered.get(k) ?? { count: 0, els: new Map() };
      e.count++; tally(e.els, el.sel); centered.set(k, e);
      const g = r1(leftGap);
      const ge = gutters.get(`c${g}`) ?? { px: g, count: 0, source: "space either side of a centred container" };
      ge.count++; gutters.set(`c${g}`, ge);
    }
    // section spacing
    if (/^(section|header|footer|main)$/.test(el.tag) || (el.depth <= 3 && w >= vw * 0.8 && el.rect[3] > 120)) {
      const pt = px(st["padding-top"]) ?? 0, pb = px(st["padding-bottom"]) ?? 0;
      if (pt >= 24) tally(secPad, r1(pt));
      if (pb >= 24) tally(secPad, r1(pb));
      const pl = px(st["padding-left"]);
      if (pl && pl > 0 && w >= vw * 0.8) {
        const k = `p${r1(pl)}`;
        const ge = gutters.get(k) ?? { px: r1(pl), count: 0, source: "horizontal padding of full-width sections" };
        ge.count++; gutters.set(k, ge);
      }
    }
    // component sizing
    const kind = el.tag === "button" || el.attrs.role === "button" ? "button" : /^(input|select|textarea)$/.test(el.tag) && !/^(checkbox|radio|hidden)$/.test(el.attrs.type ?? "") ? (el.tag as "input" | "select" | "textarea") : null;
    if (kind && el.rect[3] >= 20) {
      const e = (sizing[kind] ??= { h: new Map(), px: new Map() });
      tally(e.h, r1(el.rect[3]));
      const pl = px(st["padding-left"]);
      if (pl !== null) tally(e.px, r1(pl));
    }
    const ar = st["aspect-ratio"];
    if (ar && ar !== "auto") tally(aspect, ar);
  }

  // vertical gaps between consecutive top-level full-width sections
  const tops = snap.elements.filter((e) => e.visible && e.depth <= 3 && e.rect[2] >= vw * 0.8 && e.rect[3] > 60 && /^(section|div|header|footer|main)$/.test(e.tag)).sort((a, b) => a.rect[1] - b.rect[1]);
  for (let i = 1; i < tops.length; i++) {
    const gap = tops[i]!.rect[1] - (tops[i - 1]!.rect[1] + tops[i - 1]!.rect[3]);
    if (gap >= 8 && gap <= 400) tally(secGap, r1(gap));
  }

  // ---- grid detection ----
  const entries = [...spacing.entries()].filter(([v]) => v >= 2);
  const total = entries.reduce((s, [, e]) => s + e.count, 0);
  const cover = (base: number) => (total ? entries.filter(([v]) => Math.abs(v / base - Math.round(v / base)) < 0.02 && Math.round(v / base) >= 1).reduce((s, [, e]) => s + e.count, 0) / total : 0);
  const candidates = [2, 4, 5, 6, 8, 10, 12, 16].map((b) => ({ base: b, coverage: +cover(b).toFixed(3) }));
  let base: number | null = null;
  let verdict = "Not enough spacing data to determine a grid.";
  if (total >= 10) {
    // choose the largest base that still covers ≥ 85% of values; 8 and 4 are the common ones.
    const ok = candidates.filter((c) => c.coverage >= 0.85 && [4, 5, 6, 8, 10, 12, 16].includes(c.base)).sort((a, b) => b.base - a.base);
    const pick = ok.find((c) => c.base >= 4);
    if (pick) { base = pick.base; verdict = `${Math.round(pick.coverage * 100)}% of measured spacing values are multiples of ${pick.base}px.`; }
    else verdict = `No consistent base unit: best candidate covers ${Math.round(Math.max(...candidates.filter((c) => c.base >= 4).map((c) => c.coverage)) * 100)}% of values (threshold 85%).`;
  }
  const spacingList = top(new Map([...spacing.entries()].map(([k, v]) => [k, v.count])), 40).map(([v]) => ({ px: v, count: spacing.get(v)!.count, properties: spacing.get(v)!.props }));

  // normalised scale (derived) — only when a grid exists; otherwise pass measured values through, flagged
  // Without a grid the measurements are not a scale; only values used ≥3 times are offered, at most 8, so the list stays meaningful.
  const common = spacingList.filter((s) => s.count >= (base ? 2 : 3) && s.px >= 2 && s.px <= 160).map((s) => s.px).sort((a, b) => a - b);
  const NAMES = ["3xs", "2xs", "xs", "sm", "md", "lg", "xl", "2xl", "3xl", "4xl", "5xl", "6xl"];
  let normalized: SpacingAnalysis["normalizedScale"] = [];
  if (common.length) {
    const groups = new Map<number, number[]>();
    for (const v of common) {
      const snapped = base ? Math.max(base, Math.round(v / base) * base) : v;
      const arr = groups.get(snapped) ?? [];
      arr.push(v); groups.set(snapped, arr);
    }
    const keys = [...groups.keys()].sort((a, b) => a - b).slice(0, base ? NAMES.length : 8);
    // centre the t-shirt names around the middle so "md" ≈ the middle value
    const offset = Math.max(0, Math.min(NAMES.length - keys.length, 4 - Math.floor(keys.length / 2)));
    normalized = keys.map((k, i) => ({ name: NAMES[i + offset]!, px: k, measuredPx: groups.get(k)!, provenance: base ? "derived" : "observed" }));
  }

  return {
    spacing: spacingList,
    grid: { baseUnitPx: base, coverage: base ? +cover(base).toFixed(3) : +Math.max(0, ...candidates.filter((c) => c.base >= 4).map((c) => c.coverage)).toFixed(3), candidates, verdict, provenance: total >= 10 ? "derived" : "unknown" },
    normalizedScale: normalized,
    radius: [...radius.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, 12).map(([value, e]) => ({ value, px: e.px, kind: e.kind, count: e.count, elements: top(e.els, 4).map(([s]) => s) })),
    borders: [...borders.values()].sort((a, b) => b.count - a.count).slice(0, 8).map((b) => ({ widthPx: b.w, style: b.style, count: b.count })),
    containers: [
      ...[...maxWidths.entries()].map(([w, e]) => ({ widthPx: w, source: "max-width" as const, count: e.count, elements: top(e.els, 3).map(([s]) => s) })),
      ...[...centered.entries()].map(([w, e]) => ({ widthPx: w, source: "centered-width" as const, count: e.count, elements: top(e.els, 3).map(([s]) => s) })),
    ].sort((a, b) => b.count - a.count).slice(0, 10),
    sectionSpacing: { verticalPaddingPx: top(secPad, 6).map(([p, c]) => ({ px: p, count: c })), gapBetweenSectionsPx: top(secGap, 6).map(([p, c]) => ({ px: p, count: c })) },
    gutters: [...gutters.values()].sort((a, b) => b.count - a.count).slice(0, 6),
    componentSizing: Object.entries(sizing).map(([kind, e]) => ({ kind: kind as "button", heightPx: top(e.h, 4).map(([p, c]) => ({ px: p, count: c })), paddingXPx: top(e.px, 4).map(([p, c]) => ({ px: p, count: c })) })),
    aspectRatios: top(aspect, 6).map(([value, count]) => ({ value, count })),
    stats: { elementsMeasured: measured, embeddedExcluded },
    byContext: Object.fromEntries(Object.entries(ctxMap).map(([k, m]) => [k, top(m, 6).map(([p, c]) => ({ px: p, count: c }))])),
  };
}
