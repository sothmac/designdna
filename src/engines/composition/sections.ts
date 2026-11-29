import type { RawElement, RawSnapshot } from "@/engines/dom/types";
import { detectEmbedded } from "@/engines/embedded/detect";
import type { ComponentAnalysis } from "@/engines/components/detect";
import { parseColor, fmtRgb, toHex, deltaE } from "@/engines/colors/parse";
import type { Section, SectionType } from "./types";

const px = (v: string | undefined) => parseFloat(v ?? "") || 0;
const r1 = (n: number) => Math.round(n * 10) / 10;

export interface SnapIndex { kids: Map<number, RawElement[]>; embedded: Set<number>; embeddedRegions: { root: number; rect: [number, number, number, number] }[] }
export function indexSnap(snap: RawSnapshot): SnapIndex {
  const kids = new Map<number, RawElement[]>();
  for (const e of snap.elements) if (e.p >= 0) (kids.get(e.p) ?? kids.set(e.p, []).get(e.p)!).push(e);
  // Framework wrappers using `display: contents` have no box of their own; their children belong to the parent for layout purposes.
  const isContents = (e: RawElement) => (snap.styles[e.s]!.display ?? "") === "contents";
  const flatten = (list: RawElement[], depth = 0): RawElement[] => list.flatMap((k) => (isContents(k) && depth < 8 ? flatten(kids.get(k.i) ?? [], depth + 1) : [k]));
  const flat = new Map<number, RawElement[]>();
  for (const [p, list] of kids) flat.set(p, flatten(list));
  const emb = detectEmbedded(snap);
  return { kids: flat, embedded: emb.indices, embeddedRegions: emb.regions };
}

function subtree(snap: RawSnapshot, ix: SnapIndex, root: number): RawElement[] {
  const out: RawElement[] = [], stack = [root];
  while (stack.length) { const i = stack.pop()!; out.push(snap.elements[i]!); for (const k of ix.kids.get(i) ?? []) stack.push(k.i); }
  return out;
}

/** Top-level vertical blocks of the page. Tall wrapper elements are expanded so that <main>/<div id=app> do not hide the real sections. */
export function topLevel(snap: RawSnapshot, ix: SnapIndex): RawElement[] {
  const vw = snap.viewport.width, vh = snap.viewport.height;
  const body = snap.elements.find((e) => e.tag === "body");
  if (!body) return [];
  const sig = (e: RawElement) => e.visible && e.rect[3] >= 24 && e.rect[2] >= vw * 0.4 && !/^(script|style|link|meta|noscript)$/.test(e.tag);
  let list = (ix.kids.get(body.i) ?? []).filter(sig);
  for (let round = 0; round < 5; round++) {
    let changed = false;
    const next: RawElement[] = [];
    for (const e of list) {
      const cs = (ix.kids.get(e.i) ?? []).filter(sig);
      const tall = e.rect[3] >= Math.max(vh * 1.8, snap.document.height * 0.55);
      const tiles = cs.length >= 2 && cs.reduce((s, c) => s + c.rect[3], 0) >= e.rect[3] * 0.75;
      const single = cs.length === 1 && cs[0]!.rect[3] >= e.rect[3] * 0.85 && tall;
      if (tall && (tiles || single) && !/^(footer|header|nav)$/.test(e.tag)) { next.push(...cs); changed = true; } else next.push(e);
    }
    list = next;
    if (!changed) break;
  }
  const regionRoots = new Set(ix.embeddedRegions.map((r) => r.root));
  return list.filter((e) => !ix.embedded.has(e.i) || regionRoots.has(e.i)).sort((a, b) => a.rect[1] - b.rect[1] || a.i - b.i);
}

const effTag = (snap: RawSnapshot, e: RawElement): string => { let c: RawElement | undefined = e; for (let d = 0; c && d < 4; d++) { if (/^h[1-6]$/.test(c.tag)) return c.tag; c = c.p >= 0 ? snap.elements[c.p] : undefined; } return e.tag; };

export interface SectionDraft { section: Section; tags: { h1: boolean; headings: number; quotes: number; price: number; details: number; numericBig: number; imgs: number; buttons: number; links: number }; textHints: { faq: boolean; pricing: boolean; testimonial: boolean; stats: boolean } }

export function describeSections(snap: RawSnapshot, comps: ComponentAnalysis | null, crops: Record<number, string> = {}): SectionDraft[] {
  const ix = indexSnap(snap);
  const vw = snap.viewport.width, vh = snap.viewport.height;
  const pageBg = (() => { for (const t of ["body", "html"]) { const e = snap.elements.find((x) => x.tag === t); const c = e && parseColor(snap.styles[e.s]!["background-color"] ?? ""); if (c && c.a > 0) return c; } return parseColor("#ffffff")!; })();
  const roots = topLevel(snap, ix);
  const compByEl = new Map<number, string>();
  for (const g of comps?.groups ?? []) { compByEl.set(g.representative, g.type); for (const m of g.members ?? []) compByEl.set(m, g.type); }
  return roots.map((root, n) => {
    const isRegionRoot = ix.embeddedRegions.some((r) => r.root === root.i);
    const els = subtree(snap, ix, root.i).filter((e) => e.visible && (isRegionRoot || !ix.embedded.has(e.i)));
    const st = snap.styles[root.s]!;
    const sx = root.rect[0], sw = root.rect[2], sy = root.rect[1], sh = root.rect[3];
    // content bounds = union of elements that carry content (text/media/controls); full-bleed backgrounds are ignored
    const content = els.filter((e) => e.i !== root.i && (e.t || /^(img|svg|picture|video|canvas|button|input|a)$/.test(e.tag)) && e.rect[2] < sw * 0.985 || (e.t && e.i !== root.i));
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const e of content) { left = Math.min(left, e.rect[0]); right = Math.max(right, e.rect[0] + e.rect[2]); top = Math.min(top, e.rect[1]); bottom = Math.max(bottom, e.rect[1] + e.rect[3]); }
    const hasContent = isFinite(left);
    const contentW = hasContent ? r1(right - left) : null;
    const padTopOwn = px(st["padding-top"]), padBotOwn = px(st["padding-bottom"]);
    const paddingTop = padTopOwn > 0 ? padTopOwn : hasContent ? Math.max(0, top - sy) : 0;
    const paddingBottom = padBotOwn > 0 ? padBotOwn : hasContent ? Math.max(0, sy + sh - bottom) : 0;
    const paddingX = hasContent ? Math.max(0, Math.min(left - sx, sx + sw - right)) : px(st["padding-left"]);
    const bgc = parseColor(st["background-color"] ?? "");
    const bi = st["background-image"] ?? "none";
    const bgKind = /gradient\(/.test(bi) ? "gradient" : /url\(/.test(bi) ? "image" : bgc && bgc.a >= 0.6 ? "solid" : "transparent";
    const differs = bgKind === "solid" ? deltaE(bgc!, pageBg) > 0.012 : bgKind !== "transparent";
    const bgCss = bgKind === "solid" ? (bgc!.a < 0.999 ? fmtRgb(bgc!) : toHex(bgc!)) : bgKind === "gradient" ? (bi.match(/^(repeating-)?(linear|radial|conic)-gradient/)?.[0] ?? "gradient") + "(…)" : bgKind === "image" ? "image" : "transparent";
    // headings
    const heads = els.filter((e) => e.t && /^h[1-3]$/.test(effTag(snap, e)));
    const h = heads.sort((a, b) => px(snap.styles[b.s]!["font-size"]) - px(snap.styles[a.s]!["font-size"]) || a.rect[1] - b.rect[1])[0];
    const hAlign = h ? (() => { const ta = snap.styles[h.s]!["text-align"]; const cx = h.rect[0] + h.rect[2] / 2; const cc = hasContent ? (left + right) / 2 : sx + sw / 2; if (ta === "center" || Math.abs(cx - cc) < 24 && h.rect[2] < (contentW ?? sw) * 0.9) return "center" as const; return ta === "right" || ta === "end" ? "right" as const : "left" as const; })() : null;
    const paras = els.filter((e) => e.tag === "p" && e.t);
    const textW = paras.length ? Math.max(...paras.map((p) => p.rect[2])) : null;
    // layout grid: the largest row-like container inside the section
    let best: { e: RawElement; kids: RawElement[]; area: number } | null = null;
    for (const e of els) {
      const s = snap.styles[e.s]!;
      if (!/grid|flex/.test(s.display ?? "") || e.i === root.i && false) continue;
      if (/flex/.test(s.display ?? "") && /column/.test(s["flex-direction"] ?? "")) continue;
      const ks = (ix.kids.get(e.i) ?? []).filter((k) => k.visible && k.rect[2] > 40 && k.rect[3] > 20);
      const row = ks.filter((k) => Math.abs(k.rect[1] - (ks[0]?.rect[1] ?? 0)) < 24);
      if (row.length < 2) continue;
      const area = row.reduce((a, k) => a + k.rect[2] * k.rect[3], 0);
      if (!best || area > best.area) best = { e, kids: row, area };
    }
    const para1 = h ? paras.filter((q) => q.rect[1] >= h.rect[1] + h.rect[3] - 2).sort((a, b) => a.rect[1] - b.rect[1])[0] : paras[0];
    const actions = els.filter((e) => (e.tag === "button" || (e.tag === "a" && /(btn|button|cta|pill)/i.test(e.sel))) && e.t && e.rect[3] >= 24).sort((a, b) => a.rect[1] - b.rect[1] || a.rect[0] - b.rect[0]);
    const act1 = actions[0], act2 = actions.find((a) => a !== act1 && Math.abs(a.rect[1] - (act1?.rect[1] ?? 0)) < 12);
    const gaps = { headingToTextPx: h && para1 ? r1(Math.max(0, para1.rect[1] - (h.rect[1] + h.rect[3]))) : null, textToActionPx: (para1 ?? h) && act1 ? r1(Math.max(0, act1.rect[1] - ((para1 ?? h)!.rect[1] + (para1 ?? h)!.rect[3]))) : null, actionGapPx: act1 && act2 && act2.rect[0] - (act1.rect[0] + act1.rect[2]) >= 1 ? r1(act2.rect[0] - (act1.rect[0] + act1.rect[2])) : null };
    const comp: Record<string, number> = {};
    for (const e of els) { const t = compByEl.get(e.i); if (t) comp[t] = (comp[t] ?? 0) + 1; }
    const chars = els.reduce((a, e) => a + e.t.length, 0);
    const links = els.filter((e) => e.tag === "a").length, media = els.filter((e) => /^(img|svg|picture|video|canvas)$/.test(e.tag) && e.rect[2] > 24).length;
    const embArea = ix.embeddedRegions.filter((r) => r.rect[1] >= sy - 2 && r.rect[1] < sy + sh).reduce((a, r) => a + r.rect[2] * Math.min(r.rect[3], sy + sh - r.rect[1]), 0);
    const ratiosRaw = best ? best.kids.map((k) => k.rect[2]) : [];
    const sum = ratiosRaw.reduce((a, b) => a + b, 0) || 1;
    const price = els.filter((e) => /[$€£]\s?\d|\d\s?[$€£]|\/\s?(mo|month|yr|year)\b/i.test(e.t)).length;
    const bigNum = els.filter((e) => /^[\d.,]+\s?[%kKmMxX+]?\+?$/.test(e.t.trim()) && px(snap.styles[e.s]!["font-size"]) >= 28).length;
    const sec: Section = {
      id: `section-${n + 1}`, order: n + 1, type: "content-section", evidence: ["no classification evidence"], rootIndex: root.i, selector: root.sel,
      rect: { x: r1(sx), y: r1(sy), width: r1(sw), height: r1(sh) }, contentMaxWidthPx: contentW, paddingTopPx: r1(paddingTop), paddingBottomPx: r1(paddingBottom), paddingXPx: r1(paddingX),
      background: { css: bgCss, kind: bgKind, differsFromPage: differs }, fullWidthBackground: sw >= vw * 0.97 && differs,
      align: { content: !hasContent ? "mixed" : Math.abs((left + right) / 2 - (sx + sw / 2)) < 24 && (contentW ?? 0) < sw * 0.96 ? "center" : left - sx < 24 ? "left" : sx + sw - right < 24 ? "right" : "mixed", heading: hAlign },
      heading: h ? { tag: effTag(snap, h), fontSizePx: px(snap.styles[h.s]!["font-size"]), widthPx: r1(h.rect[2]) } : null, textWidthPx: textW ? r1(textW) : null, gaps,
      grid: best ? { kind: /grid/.test(snap.styles[best.e.s]!.display ?? "") ? "grid" : "flex-row", columns: best.kids.length, gapPx: px(snap.styles[best.e.s]!["column-gap"]) || null, ratios: ratiosRaw.map((w) => +(w / sum).toFixed(3)) } : { kind: "stack", columns: 1, gapPx: null, ratios: [1] },
      components: comp, density: { chars, charsPer10kPx2: +((chars / Math.max(sw * sh, 1)) * 10000).toFixed(2), links, media }, embeddedShare: +Math.min(1, embArea / Math.max(sw * sh, 1)).toFixed(2),
      screenshot: crops[root.i] ?? null, responsive: [], provenance: "observed", confidence: 0.3,
    };
    return { section: sec, tags: { h1: heads.some((e) => effTag(snap, e) === "h1"), headings: heads.length, quotes: els.filter((e) => e.tag === "blockquote" || e.tag === "q").length, price, details: els.filter((e) => e.tag === "details").length, numericBig: bigNum, imgs: media, buttons: (comp["primary-button"] ?? 0) + (comp["secondary-button"] ?? 0) + (comp["ghost-button"] ?? 0), links }, textHints: { faq: /(^|[.\-_])faq([.\-_]|$)/i.test(root.sel), pricing: /(pricing|plans?|tiers?)/i.test(root.sel), testimonial: /(testimonial|quote|review|customer-stor)/i.test(root.sel), stats: /(stat|metric|numbers)/i.test(root.sel) } };
  });
}

/** Evidence-based classification. A type is only assigned when at least one concrete signal exists. */
export function classify(drafts: SectionDraft[], snap: RawSnapshot): void {
  const vh = snap.viewport.height, n = drafts.length;
  let heroDone = false;
  const set = (d: SectionDraft, type: SectionType, conf: number, ...ev: string[]) => { d.section.type = type; d.section.evidence = ev; d.section.confidence = conf; d.section.provenance = "inferred"; };
  const topLinks = (d: SectionDraft) => d.tags.links;
  drafts.forEach((d, i) => {
    const s = d.section, root = snap.elements[s.rootIndex]!;
    const last = i === n - 1;
    const sim = s.grid.columns >= 3 && Math.max(...s.grid.ratios) - Math.min(...s.grid.ratios) < 0.08;
    if (root.tag === "footer" || root.attrs.role === "contentinfo" || (last && topLinks(d) >= 8 && s.rect.y > snap.document.height * 0.6)) return set(d, "footer", root.tag === "footer" ? 0.9 : 0.6, root.tag === "footer" ? "<footer> element" : `${topLinks(d)} links in the last block`);
    if (root.tag === "header" || root.attrs.role === "banner" || (s.rect.y < 8 && s.rect.height <= 140 && /fixed|sticky/.test(snap.styles[root.s]!.position ?? "") && topLinks(d) >= 2)) return set(d, "header", root.tag === "header" ? 0.9 : 0.7, root.tag === "header" ? "<header> element" : "fixed/sticky bar at the top with links");
    if (i === 0 && s.rect.height <= 56 && s.density.chars > 0 && s.density.chars <= 140 && s.density.links >= 1 && drafts[1] && /header/.test(snap.elements[drafts[1].section.rootIndex]!.tag)) return set(d, "announcement-bar", 0.65, "thin text strip above the header with a link");
    if (d.textHints.faq || d.tags.details >= 3) return set(d, "faq", d.tags.details >= 3 ? 0.8 : 0.55, d.tags.details >= 3 ? `${d.tags.details} <details>/<summary> elements` : "class/id names faq");
    if ((d.tags.price >= 2 && (s.components["primary-button"] || s.components["secondary-button"] || s.components.card || s.grid.columns >= 2)) || d.textHints.pricing && d.tags.price >= 1) return set(d, "pricing", 0.75, `${d.tags.price} price-like strings`, s.grid.columns >= 2 ? `${s.grid.columns}-column plan layout` : "plans in a stack");
    if (d.tags.quotes >= 1 || (d.textHints.testimonial && s.density.chars > 80)) return set(d, "testimonial", d.tags.quotes ? 0.8 : 0.5, d.tags.quotes ? `${d.tags.quotes} <blockquote>/<q>` : "class/id names testimonial");
    if (d.tags.numericBig >= 3 || (d.textHints.stats && d.tags.numericBig >= 1)) return set(d, "statistics", 0.7, `${d.tags.numericBig} large numeric figures`);
    if (!heroDone && s.rect.y < vh * 1.2 && (d.tags.h1 || (s.heading && s.heading.fontSizePx >= 40 && s.rect.y < vh * 0.9)) && i <= 3) { heroDone = true; return set(d, "hero", d.tags.h1 ? 0.85 : 0.6, d.tags.h1 ? "contains the page <h1> in the first screen" : `largest heading ${s.heading?.fontSizePx}px in the first screen`); }
    if (s.embeddedShare >= 0.3 || (s.density.chars < 60 && s.density.media >= 1 && s.rect.height >= 300 && s.heading === null)) return set(d, "product-showcase", s.embeddedShare >= 0.3 ? 0.8 : 0.5, s.embeddedShare >= 0.3 ? `embedded product UI covers ${Math.round(s.embeddedShare * 100)}% of the section` : "large media with almost no text");
    if (s.density.media >= 4 && s.density.chars <= 80 && s.rect.height <= 240 && s.grid.columns >= 4) return set(d, "logo-strip", 0.7, `${s.density.media} small media items in one row, almost no text`);
    const sizes = new Set(s.grid.ratios.map((r) => r.toFixed(2)));
    if (s.grid.kind === "grid" && s.grid.columns >= 3 && sizes.size > Math.min(3, s.grid.columns - 1) && s.density.media + (s.components.card ?? 0) >= 4) return set(d, "bento-grid", 0.55, `${s.grid.columns}-track grid with uneven cells`);
    if ((sim || (s.components.card ?? 0) >= 3) && s.heading) return set(d, "feature-grid", sim ? 0.75 : 0.65, sim ? `${s.grid.columns} equal columns under a heading` : `${s.components.card} cards under a heading`);
    if (s.grid.columns === 2 && s.heading && s.density.media >= 1) return set(d, "split-content", 0.65, "two columns: text and media");
    if (i >= n - 3 && d.tags.buttons >= 1 && s.density.chars <= 240 && s.heading) return set(d, "cta-section", 0.6, "short block with a heading and buttons near the end of the page");
    if (s.heading && s.density.chars >= 80) return set(d, "feature-section", 0.4, "heading with supporting content");
  });
}

export const typeLabel = (t: SectionType) => t;
