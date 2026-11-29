import type { RawElement, RawSnapshot, StyleMap } from "@/engines/dom/types";
import { contrastRatio, deltaE, findColorTokens, fmtOklch, fmtRgb, over, parseColor, toHex, type ParsedColor } from "./parse";
import { isLinkButton } from "@/engines/components/button-heuristic";
import type { ColorAnalysis, ColorEntry, ColorRole, GradientEntry, RoleAssignment } from "./types";

/** ΔE_OK below which two colours are considered the same visual colour (≈ below a clear JND). */
export const CLUSTER_THRESHOLD = 0.012;

interface Usage {
  c: ParsedColor;
  prop: string;
  el: RawElement;
  area: number;
  /** weight used for ranking, differs per property */
  weight: number;
  hasShadow: boolean;
  isButtonLike: boolean;
  isLink: boolean;
  isFixedOverlay: boolean;
  sideBorders: number;
  transparentBg: boolean;
}

const INTERACTIVE_RE = /^(button|a|input|select|textarea|summary)$/;
const isButtonLike = (el: RawElement) => el.tag === "button" || el.attrs.role === "button" || /\b(btn|button|cta)\b/i.test(el.sel) || (el.tag === "input" && /^(submit|button)$/.test(el.attrs.type ?? ""));

const px = (v: string | undefined) => (v ? parseFloat(v) || 0 : 0);
const visibleArea = (el: RawElement, doc: { width: number; height: number }) => {
  const [x, y, w, h] = el.rect;
  const cw = Math.max(0, Math.min(w, doc.width - Math.max(0, x)));
  const ch = Math.max(0, Math.min(h, doc.height - Math.max(0, y)));
  return cw * ch;
};

export function collectUsages(snap: RawSnapshot): { usages: Usage[]; skipped: number; unparsed: Set<string> } {
  const usages: Usage[] = [];
  const unparsed = new Set<string>();
  let skipped = 0;
  const doc = snap.document;
  const push = (el: RawElement, st: StyleMap, prop: string, raw: string, weight: number, area: number, extra: Partial<Usage> = {}) => {
    const c = parseColor(raw);
    if (!c) { if (raw && raw !== "none") unparsed.add(raw.slice(0, 60)); return; }
    if (c.a <= 0) return;
    usages.push({
      c, prop, el, area, weight,
      hasShadow: !!st["box-shadow"] && st["box-shadow"] !== "none",
      isButtonLike: isButtonLike(el) || isLinkButton(el, st), isLink: el.tag === "a" && !isLinkButton(el, st), isFixedOverlay: st.position === "fixed" || st.position === "absolute",
      sideBorders: 0, transparentBg: (parseColor(st["background-color"] ?? "")?.a ?? 0) < 0.1, ...extra,
    });
  };

  for (const el of snap.elements) {
    if (!el.visible) { skipped++; continue; }
    const st = snap.styles[el.s]!;
    const area = visibleArea(el, doc);
    const inView = el.rect[1] < doc.height;
    if (!inView) continue;

    // Text colour only counts where text is actually drawn (not inherited onto empty wrappers).
    if (el.t) push(el, st, "color", st.color!, Math.max(1, el.t.length) * Math.max(10, px(st["font-size"])), area);
    else if (INTERACTIVE_RE.test(el.tag) && el.cc === 0) push(el, st, "color", st.color!, 1, area);

    if (st["background-color"]) push(el, st, "background-color", st["background-color"], area, area);
    if (st["background-image"] && st["background-image"] !== "none") {
      for (const tok of findColorTokens(st["background-image"])) push(el, st, "background-image", tok, area / 4, area);
    }
    const sides = ["top", "right", "bottom", "left"].filter((s) => px(st[`border-${s}-width`]) > 0 && st["border-top-style"] !== "none");
    if (sides.length && el.visible) {
      const seen = new Set<string>();
      for (const s of sides) {
        const v = st[`border-${s}-color`]!;
        if (seen.has(v)) continue;
        seen.add(v);
        push(el, st, "border-color", v, 1 + Math.sqrt(area) / 20, area, { sideBorders: sides.length });
      }
    }
    if (st["outline-style"] && st["outline-style"] !== "none" && px(st["outline-width"]) > 0) push(el, st, "outline-color", st["outline-color"]!, 0.2, area);
    if (el.tag === "svg") {
      if (st.fill && st.fill !== "none") push(el, st, "fill", st.fill, 0.5, area);
      if (st.stroke && st.stroke !== "none") push(el, st, "stroke", st.stroke, 0.5, area);
    }
    if (st["box-shadow"] && st["box-shadow"] !== "none") for (const tok of findColorTokens(st["box-shadow"])) push(el, st, "box-shadow", tok, 1, area);
    if (st["text-shadow"] && st["text-shadow"] !== "none" && el.t) for (const tok of findColorTokens(st["text-shadow"])) push(el, st, "text-shadow", tok, 0.5, area);
    if (st["text-decoration-line"] && st["text-decoration-line"] !== "none" && el.t && st["text-decoration-color"]) push(el, st, "text-decoration-color", st["text-decoration-color"], 0.3, area);
  }
  // The page's declared default text colour and background must exist as palette entries even if no element draws text
  // directly in <body> — otherwise role assignment would silently substitute a different colour.
  const bodyEl = snap.elements.find((e) => e.tag === "body");
  if (bodyEl) { const bs = snap.styles[bodyEl.s]!; push(bodyEl, bs, "color", bs.color!, 1, 0); }
  for (const p of snap.pseudos) {
    const el = snap.elements[p.el];
    if (!el?.visible) continue;
    const bg = p.style["background-color"];
    if (bg) push(el, snap.styles[el.s]!, "background-color", bg, 1, 0);
  }
  return { usages, skipped, unparsed };
}

interface Cluster {
  rep: ParsedColor;
  members: Map<string, { c: ParsedColor; count: number }>;
  usages: Usage[];
  weightByProp: Record<string, number>;
  weight: number;
}

export function clusterUsages(usages: Usage[]): Cluster[] {
  // First collapse identical originals so the heaviest colour seeds a cluster.
  const byKey = new Map<string, { c: ParsedColor; us: Usage[]; w: number }>();
  for (const u of usages) {
    const key = `${u.c.r},${u.c.g},${u.c.b},${u.c.a.toFixed(2)}`;
    const e = byKey.get(key) ?? { c: u.c, us: [], w: 0 };
    e.us.push(u);
    e.w += Math.sqrt(u.weight + 1) + 1;
    byKey.set(key, e);
  }
  const seeds = [...byKey.values()].sort((a, b) => b.w - a.w);
  const clusters: Cluster[] = [];
  for (const s of seeds) {
    let target: Cluster | undefined;
    let best = Infinity;
    for (const cl of clusters) {
      const d = deltaE(cl.rep, s.c);
      // Alpha differences are semantic (overlay vs solid) — never merge across a visible alpha gap.
      if (d < CLUSTER_THRESHOLD && Math.abs(cl.rep.a - s.c.a) < 0.04 && d < best) { best = d; target = cl; }
    }
    if (!target) {
      target = { rep: s.c, members: new Map(), usages: [], weightByProp: {}, weight: 0 };
      clusters.push(target);
    }
    const orig = s.c.original;
    const m = target.members.get(orig) ?? { c: s.c, count: 0 };
    m.count += s.us.length;
    target.members.set(orig, m);
    for (const u of s.us) {
      target.usages.push(u);
      target.weightByProp[u.prop] = (target.weightByProp[u.prop] ?? 0) + u.weight;
    }
    target.weight += s.w;
  }
  return clusters;
}

const ROLE_HINTS: [ColorRole, RegExp][] = [
  ["error", /error|danger|invalid|destructive|negative|(^|[.\-_])err([.\-_]|$)/i], ["success", /success|valid|positive|(^|[.\-_])ok([.\-_]|$)/i],
  ["warning", /warn|caution/i], ["information", /\binfo|notice/i], ["overlay", /overlay|backdrop|scrim|modal-bg|mask/i],
];

const hueDist = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

function entryOf(cl: Cluster, id: string): ColorEntry {
  const rep = cl.rep;
  const props: Record<string, number> = {};
  const tags: Record<string, number> = {};
  const els = new Map<string, number>();
  let area = 0;
  for (const u of cl.usages) {
    props[u.prop] = (props[u.prop] ?? 0) + 1;
    tags[u.el.tag] = (tags[u.el.tag] ?? 0) + 1;
    els.set(u.el.sel, (els.get(u.el.sel) ?? 0) + 1);
    if (u.prop === "background-color" || u.prop === "background-image") area += u.area;
  }
  const originals = [...cl.members.entries()].map(([value, m]) => ({ value, count: m.count })).sort((a, b) => b.count - a.count).slice(0, 6);
  return {
    id, hex: toHex(rep), rgb: fmtRgb(rep), oklch: fmtOklch(rep), alpha: +rep.a.toFixed(3),
    original: originals[0]?.value ?? rep.original, originals, count: cl.usages.length, area: Math.round(area),
    properties: props, elements: [...els.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([s]) => s), tags,
    roles: [], provenance: "observed", confidence: Math.min(1, 0.5 + Math.log10(cl.usages.length + 1) * 0.25),
    lightness: +rep.oklch.L.toFixed(4), chroma: +rep.oklch.C.toFixed(4), hue: +rep.oklch.h.toFixed(1),
  };
}

export function parseGradients(snap: RawSnapshot): GradientEntry[] {
  const map = new Map<string, GradientEntry>();
  for (const el of snap.elements) {
    if (!el.visible) continue;
    const bi = snap.styles[el.s]!["background-image"];
    if (!bi || !/gradient\(/.test(bi)) continue;
    const re = /(repeating-)?(linear|radial|conic)-gradient\(/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(bi))) {
      let depth = 1, i = re.lastIndex;
      while (i < bi.length && depth > 0) { if (bi[i] === "(") depth++; else if (bi[i] === ")") depth--; i++; }
      const inner = bi.slice(re.lastIndex, i - 1);
      re.lastIndex = i;
      const args: string[] = [];
      let d = 0, cur = "";
      for (const ch of inner) { if (ch === "(") d++; if (ch === ")") d--; if (ch === "," && d === 0) { args.push(cur.trim()); cur = ""; } else cur += ch; }
      args.push(cur.trim());
      let geom = "";
      if (args[0] && findColorTokens(args[0]).length === 0 && !/^#/.test(args[0])) geom = args.shift()!;
      const stops = args.map((a) => {
        const toks = findColorTokens(a);
        const col = toks[0] ?? a.split(/\s+/)[0] ?? a;
        const parsed = parseColor(col);
        return { color: col, hex: parsed ? toHex(parsed) : null, position: toks[0] ? a.replace(toks[0], "").trim() : a.split(/\s+/).slice(1).join(" ") };
      });
      const css = bi.slice(m.index, i);
      const prev = map.get(css);
      if (prev) { prev.count++; if (prev.elements.length < 5 && !prev.elements.includes(el.sel)) prev.elements.push(el.sel); }
      else map.set(css, { id: `gradient-${map.size + 1}`, css, kind: m[2] as GradientEntry["kind"], repeating: !!m[1], angleOrPosition: geom, stops, count: 1, elements: [el.sel], provenance: "observed" });
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count);
}

export function analyzeColors(snap: RawSnapshot): ColorAnalysis {
  const { usages, skipped, unparsed } = collectUsages(snap);
  const clusters = clusterUsages(usages).sort((a, b) => b.weight - a.weight);
  const palette = clusters.map((cl, i) => entryOf(cl, `color-${i + 1}`));
  const byId = new Map(palette.map((p) => [p.id, p] as const));
  const clOf = new Map(palette.map((p, i) => [p.id, clusters[i]!] as const));
  const roles: RoleAssignment[] = [];
  const taken = new Set<string>();
  const assign = (role: ColorRole, id: string | null, provenance: RoleAssignment["provenance"], confidence: number, reason: string, exclusive = true) => {
    roles.push({ role, colorId: id, provenance: id ? provenance : "unknown", confidence: id ? confidence : 0, reason });
    if (id) { byId.get(id)!.roles.push(role); if (exclusive) taken.add(id); }
  };

  // ---- Background: <body>/<html> computed bg ----
  const body = snap.elements.find((e) => e.tag === "body"), html = snap.elements.find((e) => e.tag === "html");
  let pageBg: ParsedColor | null = null;
  let bgReason = "";
  for (const el of [body, html]) {
    if (!el) continue;
    const c = parseColor(snap.styles[el.s]!["background-color"] ?? "");
    if (c && c.a > 0) { pageBg = c.a < 1 ? over(c, parseColor("#ffffff")!) : c; bgReason = `computed background-color of <${el.tag}>`; break; }
  }
  let bgDerived = false;
  if (!pageBg) { pageBg = parseColor("#ffffff")!; bgReason = "no page background set; browser default canvas (white) assumed"; bgDerived = true; }
  const nearestId = (c: ParsedColor): string | null => {
    let id: string | null = null, best = Infinity;
    for (const p of palette) { const pc = parseColor(p.rgb.replace(/^rgb\((\d+) (\d+) (\d+)(?: \/ ([\d.]+))?\)$/, (_m, r, g, b, a) => `rgba(${r}, ${g}, ${b}, ${a ?? 1})`))!; if (Math.abs(pc.a - c.a) > 0.04) continue; const d = deltaE(pc, c); if (d < best && d < CLUSTER_THRESHOLD * 1.5) { best = d; id = p.id; } }
    return id;
  };
  const bgId = nearestId(pageBg);
  assign("background", bgId, bgDerived ? "derived" : "observed", bgDerived ? 0.4 : 0.95, bgReason, false);
  const isDark = pageBg.oklch.L < 0.5;
  const bgClusterRep = pageBg;

  // ---- Foreground / text-primary: weighted text colour ----
  const textClusters = clusters.map((cl, i) => ({ cl, id: palette[i]!.id, w: cl.weightByProp.color ?? 0 })).filter((x) => x.w > 0).sort((a, b) => b.w - a.w);
  const bodyColor = body ? parseColor(snap.styles[body.s]!.color ?? "") : null;
  const fgId = bodyColor ? nearestId(bodyColor) ?? textClusters[0]?.id ?? null : textClusters[0]?.id ?? null;
  assign("foreground", fgId ?? textClusters[0]?.id ?? null, "observed", 0.85, bodyColor ? "computed colour of <body>" : "highest text-weight colour", false);
  const fgText = textClusters.find((t) => t.id === fgId && contrastRatio(t.cl.rep, bgClusterRep) >= 4.5);
  const primaryText = fgText ?? textClusters.find((t) => contrastRatio(t.cl.rep, bgClusterRep) >= 4.5) ?? textClusters[0];
  assign("text-primary", primaryText?.id ?? null, "inferred", fgText ? 0.85 : 0.65, fgText ? "default text colour set on <body>, ≥4.5:1 contrast against the page background" : "highest text-weight colour with ≥4.5:1 contrast against the page background", false);
  // Secondary/tertiary text: neutral text that is visibly softer than primary but still legible on the PAGE background.
  // Colours with very low contrast against the page background are text on dark/coloured surfaces (footers, filled buttons)
  // and say nothing about the page's text hierarchy.
  const primaryContrast = primaryText ? contrastRatio(primaryText.cl.rep, bgClusterRep) : 21;
  const softer = textClusters.filter((t) => t.id !== primaryText?.id && t.cl.rep.oklch.C < 0.05 && t.cl.rep.a >= 0.5 && contrastRatio(t.cl.rep, bgClusterRep) >= 2.5 && contrastRatio(t.cl.rep, bgClusterRep) < primaryContrast - 0.5);
  const secondaryText = [...softer].sort((a, b) => b.w - a.w)[0];
  const tertiaryText = softer.filter((t) => t.id !== secondaryText?.id && contrastRatio(t.cl.rep, bgClusterRep) < contrastRatio(secondaryText?.cl.rep ?? bgClusterRep, bgClusterRep)).sort((a, b) => b.w - a.w)[0];
  assign("text-secondary", secondaryText?.id ?? null, "inferred", 0.6, "most-used neutral text colour that is softer than primary but still ≥2.5:1 on the page background", false);
  assign("text-tertiary", tertiaryText?.id ?? null, "inferred", 0.45, "next softer neutral text colour in use (lower contrast than secondary)", false);

  // ---- Surfaces ----
  const bgClusters = clusters.map((cl, i) => ({ cl, id: palette[i]!.id, a: cl.usages.filter((u) => u.prop === "background-color").reduce((s, u) => s + u.area, 0) })).filter((x) => x.a > 0 && x.id !== bgId);
  const neutralBg = bgClusters.filter((x) => x.cl.rep.oklch.C < 0.04 && x.cl.rep.a >= 0.9).sort((a, b) => b.a - a.a);
  const surface = neutralBg[0];
  const elevated = neutralBg.find((x) => x.id !== surface?.id && x.cl.usages.some((u) => u.prop === "background-color" && u.hasShadow));
  assign("surface", surface?.id ?? null, "inferred", 0.55, "largest neutral background area that differs from the page background", false);
  assign("elevated-surface", elevated?.id ?? null, elevated ? "inferred" : "unknown", elevated ? 0.5 : 0, elevated ? "a second neutral background carried by elements that also have a box-shadow" : "no separate shadowed neutral surface observed", false);
  const muted = neutralBg.find((x) => x.id !== surface?.id && x.id !== elevated?.id);
  assign("muted", muted?.id ?? null, "inferred", 0.4, "secondary neutral background, used on smaller areas", false);

  // ---- Borders / dividers ----
  const borderCl = clusters.map((cl, i) => ({ cl, id: palette[i]!.id, w: cl.weightByProp["border-color"] ?? 0 })).filter((x) => x.w > 0).sort((a, b) => b.w - a.w);
  assign("border", borderCl[0]?.id ?? null, "inferred", 0.7, "most prominent border colour", false);
  const dividerCl = clusters.map((cl, i) => ({ id: palette[i]!.id, n: cl.usages.filter((u) => u.prop === "border-color" && (u.sideBorders === 1 || u.el.tag === "hr")).length })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  assign("divider", dividerCl[0]?.id ?? null, "inferred", 0.5, "colour used for single-sided borders or <hr>", false);

  // ---- Link ----
  const linkCl = clusters.map((cl, i) => ({ id: palette[i]!.id, c: cl.rep, n: cl.usages.filter((u) => u.isLink && u.prop === "color").length, nav: cl.usages.filter((u) => u.isLink && u.prop === "color" && u.el.landmark !== "nav" && u.el.landmark !== "footer").length })).filter((x) => x.n > 0);
  const chromaticLink = linkCl.filter((x) => x.c.oklch.C > 0.06).sort((a, b) => b.nav - a.nav || b.n - a.n)[0];
  assign("link", (chromaticLink ?? linkCl.sort((a, b) => b.n - a.n)[0])?.id ?? null, "observed", chromaticLink ? 0.8 : 0.45, chromaticLink ? "colour of <a> elements (chromatic)" : "colour of <a> elements (neutral — links are not colour-differentiated)", false);

  // ---- Status colours named by class/id hints (explicit evidence → claimed before brand roles) ----
  for (const role of ["success", "warning", "error", "information"] as const) {
    const hint = ROLE_HINTS.find((h) => h[0] === role)![1];
    const byHint = clusters.map((cl, i) => ({ id: palette[i]!.id, cl, n: cl.usages.filter((u) => hint.test(u.el.sel) && u.prop !== "border-color").length })).filter((x) => x.n > 0 && x.cl.rep.oklch.C > 0.05).sort((a, b) => b.n - a.n)[0];
    if (byHint) assign(role, byHint.id, "inferred", 0.65, `used on elements whose class/id matches ${hint}`);
  }

  // ---- Brand: primary / secondary / accent ----
  // Brand score = evidence of ACTION semantics (filled buttons, links, ghost-button text, focus outlines, selected state)
  // far more than raw area. Pale tints (avatars, badges, alert fills) are surfaces, not brand colour.
  const scored = clusters.map((cl, i) => {
    const id = palette[i]!.id;
    const chroma = cl.rep.oklch.C;
    const tint = cl.rep.oklch.L > 0.85 && chroma < 0.12;
    const btn = cl.usages.filter((u) => u.isButtonLike && u.prop === "background-color" && u.c.a >= 0.6).reduce((s, u) => s + Math.sqrt(u.area), 0);
    // Link text with poor contrast on the PAGE background sits on a dark/coloured surface (footers, banners): not the page link colour. Evidence is capped so one repeated link list cannot dominate.
    const linkOnPage = contrastRatio(cl.rep, bgClusterRep) >= 2.5;
    const link = linkOnPage ? Math.min(8, cl.usages.filter((u) => u.isLink && u.prop === "color" && u.el.landmark !== "nav" && u.el.landmark !== "footer").length) : 0;
    const btnText = cl.usages.filter((u) => u.isButtonLike && u.prop === "color" && u.transparentBg).length;
    const outline = cl.usages.filter((u) => u.prop === "outline-color").length;
    const selected = cl.usages.filter((u) => u.el.attrs["aria-selected"] === "true" || u.el.attrs["aria-current"] !== undefined || u.el.attrs["aria-checked"] === "true").length;
    const area = cl.usages.filter((u) => (u.prop === "background-color" || u.prop === "background-image") && u.c.a >= 0.9).reduce((s, u) => s + u.area, 0);
    const action = (chroma < 0.04 ? 0 : btn * 3) + link * 5 + btnText * 2 + outline * 4 + selected * 3;
    const score = chroma < 0.04 ? btn * 0.6 : action + Math.sqrt(area) * (tint ? 0.05 : 0.5) + cl.usages.length * (tint ? 0.05 : 0.2);
    return { id, cl, score, chroma, btn, action };
  }).filter((x) => (x.score > 0 && !taken.has(x.id) || x.btn > 0) && x.cl.rep.a >= 0.6); // a brand colour is a solid colour, never a faint overlay
  scored.sort((a, b) => b.score - a.score);
  // Chromatic colours qualify only with action evidence (filled button, link, ghost-button text, focus outline, selected state).
  // Colours that appear only as large areas are frequently product mock-ups or illustrations embedded in the page.
  const chromatic = scored.filter((x) => x.chroma > 0.05 && x.action > 0);
  const neutralButton = scored.find((x) => x.btn > 0 && x.chroma <= 0.05);
  const areaOnly = scored.find((x) => x.chroma > 0.05 && x.action === 0 && x.score >= 6);
  const primary = chromatic[0] ?? neutralButton ?? areaOnly ?? null;
  const primaryWeak = !chromatic[0] && !neutralButton && !!areaOnly;
  const neutralOnly = chromatic.length === 0;
  assign("primary", primary?.id ?? null, "inferred", primary ? (primaryWeak ? 0.25 : primary.chroma > 0.05 ? 0.7 : 0.45) : 0,
    primary ? (primaryWeak ? "only large-area evidence (no button/link/focus use) — may be illustration or product imagery; treat with caution" : primary.chroma > 0.05 ? "highest brand score: button fills, link colour, ghost-button text, focus outlines and selected states" : "no chromatic colour has action use; most prominent filled button colour (site appears neutral/monochrome)") : "no brand colour could be determined", false);
  const hueDiffers = (x: { cl: Cluster }, others: { cl: Cluster }[]) => others.every((o) => hueDist(x.cl.rep.oklch.h, o.cl.rep.oklch.h) > 25 || Math.abs(x.cl.rep.oklch.L - o.cl.rep.oklch.L) > 0.25);
  const secondary = primary && !neutralOnly ? chromatic.find((x) => x.id !== primary!.id && hueDiffers(x, [primary!])) : undefined;
  assign("secondary", secondary?.id ?? null, "inferred", 0.45, secondary ? "next distinct chromatic colour by brand score" : "no second distinct brand colour observed");
  const accent = primary && !neutralOnly ? chromatic.find((x) => x.id !== primary!.id && x.id !== secondary?.id && hueDiffers(x, [primary!, ...(secondary ? [secondary] : [])])) : undefined;
  assign("accent", accent?.id ?? null, "inferred", 0.35, accent ? "third distinct chromatic colour" : "no third distinct accent colour observed");
  if (primary) taken.add(primary.id);
  // surfaces are neutral by construction; a colour already used as brand/accent must not also be claimed as a status colour

  // ---- Status colours without hints: hue only, low confidence, never reusing a brand colour ----
  const statusRanges: Record<string, [number, number][]> = { error: [[10, 40], [345, 360]], success: [[125, 170]], warning: [[60, 105]] };
  for (const role of ["success", "warning", "error", "information"] as const) {
    if (roles.some((r) => r.role === role)) continue;
    const hueMatch = role === "information" ? undefined : clusters.map((cl, i) => ({ id: palette[i]!.id, cl })).filter((x) => x.cl.rep.oklch.C > 0.1 && !taken.has(x.id) && statusRanges[role]!.some(([lo, hi]) => x.cl.rep.oklch.h >= lo && x.cl.rep.oklch.h <= hi) && x.cl.rep.a >= 0.9)[0];
    if (hueMatch) assign(role, hueMatch.id, "inferred", 0.3, `hue falls in the typical ${role} range; no class/id hint — low confidence`);
    else assign(role, null, "unknown", 0, `no ${role} colour could be reliably identified`);
  }

  // ---- Overlay ----
  const overlay = clusters.map((cl, i) => ({ id: palette[i]!.id, cl, n: cl.usages.filter((u) => u.prop === "background-color" && u.c.a < 0.9 && u.isFixedOverlay && u.area > snap.viewport.width * snap.viewport.height * 0.5).length })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n)[0];
  assign("overlay", overlay?.id ?? null, "inferred", 0.5, overlay ? "semi-transparent background on a large fixed/absolute layer" : "no overlay layer observed", false);

  // ---- Theme ----
  const declaresDark = snap.varBlocks.some((b) => /\.dark|\[data-theme=["']?dark|prefers-color-scheme:\s*dark/i.test(b.selector + (b.condition ?? ""))) || /dark/.test(snap.meta.colorScheme ?? "") && /light/.test(snap.meta.colorScheme ?? "");
  const theme = { detected: (isDark ? "dark" : "light") as "dark" | "light", basis: `page background ${toHex(pageBg)} has OKLCH lightness ${(pageBg.oklch.L * 100).toFixed(0)}%`, declaresDarkVariant: declaresDark };

  return {
    palette, roles, gradients: parseGradients(snap), theme,
    stats: { usagesCounted: usages.length, invisibleSkipped: skipped, unparsed: [...unparsed].slice(0, 20), clusters: palette.length, rawDistinct: new Set(usages.map((u) => u.c.original)).size },
  };
}
