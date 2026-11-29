import type { RawElement, RawSnapshot, StyleMap } from "@/engines/dom/types";
import { detectEmbedded, textContext, type TextContext } from "@/engines/embedded/detect";
import type { FontFamilyEntry, RenderedFonts, TypeGroup, TypeRole, TypeRoleEntry, TypeStyle, TypographyAnalysis } from "./types";

const px = (v: string | undefined): number | null => {
  if (!v || v === "normal" || v === "auto") return null;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
};
const roundTo = (n: number | null, d: number) => (n === null ? null : +n.toFixed(d));
const GENERICS = new Set(["serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "ui-serif", "ui-sans-serif", "ui-monospace", "ui-rounded", "emoji", "math", "fangsong"]);
const HEADING = /^h([1-6])$/;
const MONO_RE = /mono|courier|consolas|menlo|monaco|fira code|jetbrains|source code|sf mono|ibm plex mono|roboto mono|cascadia/i;

export function splitFamilies(stack: string): string[] {
  return stack.split(",").map((f) => f.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
}
const isTextual = (el: RawElement) => !!el.t || (/^(input|textarea|select)$/.test(el.tag));

export function styleOf(st: StyleMap): TypeStyle {
  const size = px(st["font-size"]) ?? 16;
  const lh = px(st["line-height"]);
  const fams = splitFamilies(st["font-family"] ?? "");
  const deco = (st["text-decoration-line"] ?? "none").trim();
  return {
    fontFamily: st["font-family"] ?? "",
    primaryFamily: fams[0] ?? "",
    fontSizePx: +size.toFixed(2),
    fontWeight: parseInt(st["font-weight"] ?? "400", 10) || 400,
    fontStyle: st["font-style"] ?? "normal",
    lineHeightPx: lh === null ? null : +lh.toFixed(2),
    lineHeightRatio: lh === null ? null : +(lh / size).toFixed(3),
    letterSpacingPx: roundTo(px(st["letter-spacing"]), 3),
    wordSpacingPx: roundTo(px(st["word-spacing"]), 3),
    textTransform: st["text-transform"] ?? "none",
    textDecoration: deco,
    fontVariationSettings: st["font-variation-settings"] ?? "normal",
  };
}
const keyOf = (s: TypeStyle) => JSON.stringify(s);

/** Text is often wrapped (<h1><span>…</span></h1>). Resolve the semantic tag from the nearest heading/button/label ancestor. */
function effectiveTag(snap: RawSnapshot, el: RawElement): string {
  let cur: RawElement | undefined = el;
  for (let d = 0; cur && d < 5; d++) {
    if (/^(h[1-6]|button|label|legend|figcaption|caption|code|pre|kbd|small)$/.test(cur.tag)) return cur.tag;
    cur = cur.p >= 0 ? snap.elements[cur.p] : undefined;
  }
  return el.tag;
}

export function analyzeTypography(snap: RawSnapshot, rendered: RenderedFonts = {}): TypographyAnalysis {
  const groups = new Map<string, TypeGroup & { rep: number; firstY: number }>();
  let textEls = 0;
  const emb = detectEmbedded(snap);
  const ctxStyles = new Map<TextContext, Map<string, { s: ReturnType<typeof styleOf>; n: number }>>();
  for (const el of snap.elements) {
    if (!el.visible || !isTextual(el)) continue;
    const tc = textContext(el, emb.indices);
    { const m = ctxStyles.get(tc) ?? ctxStyles.set(tc, new Map()).get(tc)!; const ts0 = styleOf(snap.styles[el.s]!); const k0 = keyOf(ts0); const e0 = m.get(k0) ?? { s: ts0, n: 0 }; e0.n += Math.max(el.t.length, 1); m.set(k0, e0); }
    if (tc === "embedded") continue; // embedded product UI is reported separately, never part of page roles
    const st = snap.styles[el.s]!;
    const ts = styleOf(st);
    textEls++;
    const k = keyOf(ts);
    let g = groups.get(k);
    if (!g) {
      g = { id: `type-${groups.size + 1}`, style: ts, count: 0, chars: 0, tags: {}, selectors: [], examples: [], roles: [], rep: el.i, firstY: el.rect[1] };
      groups.set(k, g);
    }
    g.count++;
    g.chars += Math.max(el.t.length, 1);
    const eTag = effectiveTag(snap, el);
    g.tags[eTag] = (g.tags[eTag] ?? 0) + 1;
    if (g.selectors.length < 5 && !g.selectors.includes(el.sel)) g.selectors.push(el.sel);
    if (g.examples.length < 3 && el.t && !g.examples.includes(el.t)) g.examples.push(el.t);
    if (el.rect[1] < g.firstY) g.firstY = el.rect[1];
  }
  const list = [...groups.values()].sort((a, b) => b.chars - a.chars);
  list.forEach((g, i) => (g.id = `type-${i + 1}`));

  // Base (body) size = the size carrying the most characters among paragraph-like text.
  // Footer/nav/aside text (legal copy, link lists) must not define the body size, so those landmarks are excluded when possible.
  const mainChars = new Map<number, number>(), allChars = new Map<number, number>();
  for (const el of snap.elements) {
    if (!el.visible || !isTextual(el) || emb.indices.has(el.i) || /^h[1-6]$/.test(effectiveTag(snap, el)) || /^(button|code|pre)$/.test(effectiveTag(snap, el))) continue;
    const px0 = styleOf(snap.styles[el.s]!).fontSizePx;
    allChars.set(px0, (allChars.get(px0) ?? 0) + el.t.length);
    if (!/^(footer|nav|aside)$/.test(el.landmark) && el.tag !== "a") mainChars.set(px0, (mainChars.get(px0) ?? 0) + el.t.length);
  }
  const sizeChars = [...mainChars.values()].reduce((a, b) => a + b, 0) >= 80 ? mainChars : allChars;
  const base = [...sizeChars.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  // ---- role assignment (inferred from tag semantics, landmark and relative size) ----
  const candidates = new Map<TypeRole, { g: (typeof list)[number]; score: number; reason: string }[]>();
  const add = (role: TypeRole, g: (typeof list)[number], score: number, reason: string) => {
    const arr = candidates.get(role) ?? [];
    arr.push({ g, score, reason });
    candidates.set(role, arr);
    if (!g.roles.includes(role)) g.roles.push(role);
  };
  const vh = snap.viewport.height;
  const largest = Math.max(0, ...list.map((g) => g.style.fontSizePx));
  for (const g of list) {
    const tags = Object.entries(g.tags).sort((a, b) => b[1] - a[1]);
    const topTag = tags[0]?.[0] ?? "";
    const s = g.style.fontSizePx;
    const els = snap.elements.filter((e) => e.i === g.rep);
    void els;
    const hm = HEADING.exec(topTag);
    // H1: the topmost (first in document) variant represents the page; deeper headings: the most used variant.
    if (hm) add(`h${hm[1]}` as TypeRole, g, hm[1] === "1" ? 1e6 - g.firstY : g.count, `<${topTag}> elements`);
    if (hm && (hm[1] === "1" || s === largest) && g.firstY < vh * 1.2 && s >= 40 && s === largest) add("hero-heading", g, s, "largest heading, in the first screen, ≥40px");
    if (!hm && base && s >= Math.max(40, base * 2.2) && g.chars < 120) add("display", g, s, "non-heading text at ≥2.2× body size");
    if (/^(button)$/.test(topTag) || (g.selectors.some((x) => /\b(btn|button)\b/i.test(x)) && !hm)) add("button", g, g.count, "button elements");
    else if (topTag === "input" || topTag === "select" || topTag === "textarea") add("label", g, g.count * 0.1, "form controls");
    if (topTag === "label" || topTag === "legend") add("label", g, g.count, "<label>/<legend> text");
    if (/^(code|pre|kbd|samp)$/.test(topTag) || MONO_RE.test(g.style.primaryFamily) || /\bmonospace\b/.test(g.style.fontFamily)) add("monospace", g, g.chars, "monospace font family");
    if (!hm && /^(figcaption|caption|small|cite)$/.test(topTag)) add("caption", g, g.count, `<${topTag}> text`);
    if (topTag === "a" && snap.elements.some((e) => e.visible && e.tag === "a" && e.landmark === "nav" && snap.styles[e.s] && keyOf(styleOf(snap.styles[e.s]!)) === keyOf(g.style))) add("navigation", g, g.count, "links inside <nav>");
    if (!hm && !/^(button|input|select|textarea|code|pre)$/.test(topTag) && base) {
      if (s > base * 1.1 && s < base * 1.8 && s < 28) add("body-large", g, g.chars, `${s}px is larger than the ${base}px body size`);
      else if (Math.abs(s - base) < 0.5) add("body", g, g.chars, `matches the dominant text size (${base}px)`);
      else if (s < base * 0.95 && s >= 13) add("body-small", g, g.chars, `${s}px is smaller than the ${base}px body size`);
      else if (s < 13 && g.chars < 400) add("caption", g, g.chars, "small text (<13px)");
    }
  }
  const ROLES: TypeRole[] = ["display", "hero-heading", "h1", "h2", "h3", "h4", "h5", "h6", "body-large", "body", "body-small", "caption", "label", "button", "navigation", "monospace"];
  const roles: TypeRoleEntry[] = ROLES.map((role) => {
    const c = (candidates.get(role) ?? []).sort((a, b) => b.score - a.score);
    if (!c.length) return { role, groupId: null, style: null, elements: [], examples: [], count: 0, provenance: "unknown", confidence: 0, reason: `no ${role} text observed` };
    const top = c[0]!;
    const total = c.reduce((s, x) => s + x.g.count, 0);
    return {
      role, groupId: top.g.id, style: top.g.style, elements: top.g.selectors, examples: top.g.examples, count: total,
      provenance: "inferred", confidence: /^h[1-6]$/.test(role) ? 0.85 : 0.6, reason: top.reason + (c.length > 1 ? ` (${c.length} style variants observed; most prominent shown)` : ""),
    };
  });

  // ---- families ----
  const famMap = new Map<string, FontFamilyEntry>();
  const loaded = snap.loadedFonts;
  for (const g of list) {
    const fam = g.style.primaryFamily;
    if (!fam) continue;
    let e = famMap.get(fam);
    if (!e) {
      const faces = snap.fontFaces.filter((f) => f.family.toLowerCase() === fam.toLowerCase());
      const stat = loaded.filter((f) => f.family.toLowerCase() === fam.toLowerCase());
      e = {
        family: fam, stacks: [], usageChars: 0, weights: [], declaredFontFace: faces.length > 0,
        sources: faces.flatMap((f) => f.sources).slice(0, 6), variable: faces.some((f) => f.variable), generic: null,
        loadStatus: GENERICS.has(fam) ? "system" : faces.length === 0 ? "unknown" : stat.some((s) => s.status === "loaded") ? "loaded" : "not-loaded",
        renderedAs: [],
      };
      famMap.set(fam, e);
    }
    e.usageChars += g.chars;
    if (!e.stacks.includes(g.style.fontFamily)) e.stacks.push(g.style.fontFamily);
    if (!e.weights.includes(g.style.fontWeight)) e.weights.push(g.style.fontWeight);
    e.generic = splitFamilies(g.style.fontFamily).find((f) => GENERICS.has(f)) ?? e.generic;
    const probe = rendered[g.rep];
    if (probe) for (const r of probe) {
      const ex = e.renderedAs.find((x) => x.family === r.family);
      if (ex) ex.glyphs += r.glyphs; else e.renderedAs.push({ family: r.family, isCustom: r.isCustom, glyphs: r.glyphs });
    }
  }
  const families = [...famMap.values()].sort((a, b) => b.usageChars - a.usageChars);
  families.forEach((f) => f.weights.sort((a, b) => a - b));

  // ---- scale ----
  const bySize = new Map<number, { count: number; chars: number }>();
  for (const g of list) { const e = bySize.get(g.style.fontSizePx) ?? { count: 0, chars: 0 }; e.count += g.count; e.chars += g.chars; bySize.set(g.style.fontSizePx, e); }
  const sizes = [...bySize.entries()].sort((a, b) => a[0] - b[0]).map(([p, v]) => ({ px: p, rem: +(p / 16).toFixed(4), ...v }));
  const meaningful = sizes.filter((s) => s.px >= 11).map((s) => s.px);
  const ratios: number[] = [];
  for (let i = 1; i < meaningful.length; i++) ratios.push(meaningful[i]! / meaningful[i - 1]!);
  const sortedR = [...ratios].sort((a, b) => a - b);
  const median = sortedR.length ? sortedR[Math.floor(sortedR.length / 2)]! : null;
  const spread = sortedR.length > 1 ? sortedR[Math.floor(sortedR.length * 0.75)]! - sortedR[Math.floor(sortedR.length * 0.25)]! : null;
  const NAMED: [string, number][] = [["minor second 1.067", 1.067], ["major second 1.125", 1.125], ["minor third 1.2", 1.2], ["major third 1.25", 1.25], ["perfect fourth 1.333", 1.333], ["augmented fourth 1.414", 1.414], ["perfect fifth 1.5", 1.5], ["golden ratio 1.618", 1.618]];
  const near = median ? NAMED.reduce((b, n) => (Math.abs(n[1] - median) < Math.abs(b[1] - median) ? n : b)) : null;
  const consistent = !!median && meaningful.length >= 4 && (spread ?? 1) < 0.08 && !!near && Math.abs(near[1] - median) < 0.04;

  return {
    groups: list.map((g) => ({ id: g.id, style: g.style, count: g.count, chars: g.chars, tags: g.tags, selectors: g.selectors, examples: g.examples, roles: g.roles })),
    roles, families,
    scale: { sizesPx: sizes, baseSizePx: base, ratio: { median: median ? +median.toFixed(3) : null, spread: spread !== null ? +spread.toFixed(3) : null, consistent, nearestNamed: consistent && near ? near[0] : null }, provenance: sizes.length ? "derived" : "unknown" },
    fontFaces: snap.fontFaces.map((f) => ({ family: f.family, weight: f.weight, style: f.style, display: f.display, variable: f.variable, sources: f.sources })),
    stats: { textElements: textEls, groups: list.length },
    contexts: ((["page", "navigation", "component", "footer", "embedded"] as TextContext[]).map((c) => { const m = ctxStyles.get(c); const arr = m ? [...m.values()].sort((a, b) => b.n - a.n) : []; return { context: c, elements: arr.reduce((s, x) => s + x.n, 0), dominant: arr[0]?.s ?? null, sizesPx: [...new Set(arr.map((x) => x.s.fontSizePx))].sort((a, b) => a - b).slice(0, 8) }; })),
    embedded: { regions: emb.regions.length, textElements: [...(ctxStyles.get("embedded")?.values() ?? [])].reduce((s, x) => s + x.n, 0), note: emb.regions.length ? `${emb.regions.length} embedded product-UI region(s) were excluded from page roles and the type scale` : "none detected" },
  };
}
