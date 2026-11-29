import { z } from "zod";
import type { RawElement, RawSnapshot } from "@/engines/dom/types";
import type { ColorAnalysis } from "./types";
import type { ComponentAnalysis, ComponentGroup } from "@/engines/components/detect";
import type { CssVariables } from "@/engines/stylesheets/variables";
import type { InteractionAnalysis } from "@/engines/interactions/observe";
import { ConfidenceSchema, ProvenanceSchema } from "@/schemas/common";
import { detectEmbedded } from "@/engines/embedded/detect";
import { collectUsages, clusterUsages } from "./analyze";
import { contrastRatio, deltaE, fmtRgb, over, parseColor, toHex, type ParsedColor } from "./parse";

export const RoleV2Schema = z.object({
  path: z.string(),
  /** CSS colour (hex, or rgb()/ alpha form when translucent) */
  value: z.string(),
  provenance: ProvenanceSchema,
  confidence: ConfidenceSchema,
  reason: z.string(),
  evidence: z.array(z.string()),
});
export type RoleV2 = z.infer<typeof RoleV2Schema>;

export const SemanticColorsSchema = z.object({
  schemaVersion: z.literal(2),
  roles: z.array(RoleV2Schema),
  /** roles that could not be determined, with the reason (never filled with a guess) */
  unresolved: z.array(z.object({ path: z.string(), reason: z.string() })),
  brandMode: z.enum(["chromatic", "monochrome", "unknown"]),
  ctaCandidates: z.array(z.object({ id: z.string(), text: z.string(), background: z.string(), foreground: z.string(), score: z.number(), signals: z.array(z.string()) })),
  excluded: z.object({ embeddedRegions: z.number(), embeddedColorUsages: z.number() }),
});
export type SemanticColors = z.infer<typeof SemanticColorsSchema>;

export interface SemanticInput {
  snap: RawSnapshot;
  colors: ColorAnalysis;
  components: ComponentAnalysis;
  cssVariables: CssVariables;
  interactions?: InteractionAnalysis | null;
}

const fmt = (c: ParsedColor) => (c.a < 0.999 ? fmtRgb(c) : toHex(c));
const chromatic = (c: ParsedColor) => c.oklch.C > 0.05 && c.a >= 0.9;
const STATUS_HINT: Record<string, RegExp> = {
  error: /(^|[.\-_])(error|danger|invalid|destructive|negative|err)([.\-_]|$)/i,
  success: /(^|[.\-_])(success|valid|positive|ok)([.\-_]|$)/i,
  warning: /(^|[.\-_])(warn|warning|caution)([.\-_]|$)/i,
  info: /(^|[.\-_])(info|notice)([.\-_]|$)/i,
};
const STATUS_VAR: Record<string, RegExp> = {
  error: /^--(color-)?(error|danger|destructive|negative|red-?500?)\b/i, success: /^--(color-)?(success|positive|green-?500?)\b/i,
  warning: /^--(color-)?(warning|caution|yellow-?500?|amber-?500?)\b/i, info: /^--(color-)?(info|information|blue-?500?)\b/i,
};

export function analyzeSemanticColors(inp: SemanticInput): SemanticColors {
  const { snap, components, cssVariables } = inp;
  const emb = detectEmbedded(snap);
  const roles: RoleV2[] = [];
  const unresolved: SemanticColors["unresolved"] = [];
  const put = (path: string, c: ParsedColor | null, provenance: RoleV2["provenance"], confidence: number, reason: string, evidence: string[] = []) => {
    if (!c) { unresolved.push({ path, reason }); return; }
    if (!roles.some((r) => r.path === path)) roles.push({ path, value: fmt(c), provenance, confidence: +confidence.toFixed(2), reason, evidence: evidence.slice(0, 5) });
  };
  const vh = snap.viewport.height, vw = snap.viewport.width;

  // ---------- page background ----------
  const body = snap.elements.find((e) => e.tag === "body"), html = snap.elements.find((e) => e.tag === "html");
  let page: ParsedColor | null = null, pageDerived = false, pageSrc = "";
  for (const el of [body, html]) { if (!el) continue; const c = parseColor(snap.styles[el.s]!["background-color"] ?? ""); if (c && c.a > 0) { page = c.a < 1 ? over(c, parseColor("#ffffff")!) : c; pageSrc = `computed background of <${el.tag}>`; break; } }
  if (!page) { page = parseColor("#ffffff")!; pageDerived = true; pageSrc = "no page background set; browser default canvas assumed"; }
  put("surface.page", page, pageDerived ? "derived" : "observed", pageDerived ? 0.4 : 0.95, pageSrc);
  const dark = page.oklch.L < 0.5;

  // ---------- usages outside embedded UI ----------
  const { usages: allUsages } = collectUsages(snap);
  const usages = allUsages.filter((u) => !emb.indices.has(u.el.i));
  const embeddedUsages = allUsages.length - usages.length;
  const clusters = clusterUsages(usages).sort((a, b) => b.weight - a.weight);

  // ---------- actions: CTA scoring by prominence ----------
  const elOf = (g: ComponentGroup): RawElement | undefined => snap.elements[g.representative];
  const buttonGroups = components.groups.filter((g) => /^(primary|secondary|ghost)-button$/.test(g.type) && g.visible && !emb.indices.has(g.representative) && g.dimensions.heightPx >= 24);
  type Cand = { g: ComponentGroup; bg: ParsedColor; fg: ParsedColor; score: number; signals: string[]; filled: boolean };
  const cands: Cand[] = [];
  for (const g of buttonGroups) {
    const bg = parseColor(g.style.background), fg = parseColor(g.style.color);
    if (!bg || !fg) continue;
    const e = elOf(g);
    const filled = bg.a >= 0.6;
    const eff = filled ? bg : page;
    const signals: string[] = [];
    let score = Math.log2(g.count + 1) * 2; signals.push(`${g.count} instance(s)`);
    const area = Math.sqrt(g.dimensions.widthPx * g.dimensions.heightPx);
    score += Math.min(area / 20, 4);
    if (e && e.rect[1] < vh * 1.3) { score += 3; signals.push("above the fold"); }
    if (e && e.landmark === "header") { score += 1.5; signals.push("in header"); }
    const contrast = filled ? contrastRatio(bg, page) : 1;
    if (filled) { score += Math.min(contrast, 10) / 3; signals.push(`fill contrast ${contrast.toFixed(1)}:1 vs page`); } else score -= 3;
    if (filled && chromatic(bg)) { score += 1; signals.push("chromatic fill"); }
    const label = contrastRatio(fg, eff);
    if (label >= 4.5) score += 0.5;
    cands.push({ g, bg, fg, score, signals, filled });
  }
  cands.sort((a, b) => b.score - a.score);
  const primaryC = cands.find((c) => c.filled && contrastRatio(c.bg, page!) >= 1.15) ?? cands.find((c) => c.filled) ?? null;
  const secondaryC = cands.find((c) => c !== primaryC && (c.g.type === "secondary-button" || c.filled) && (!primaryC || fmt(c.bg) !== fmt(primaryC.bg) || fmt(c.fg) !== fmt(primaryC.fg)))
    ?? cands.find((c) => c !== primaryC) ?? null;
  const borderOf = (g: ComponentGroup) => { const m = g.style.border.match(/(rgba?\([^)]*\)|#[0-9a-f]{3,8})/i); return m ? parseColor(m[1]!) : null; };
  const hoverOf = (c: Cand): ParsedColor | null => {
    const ix = inp.interactions?.results.find((r) => r.componentId === c.g.id)?.hover?.changes["background-color"];
    if (ix) return parseColor(ix.to);
    const cls = c.g.selector.split(".").slice(1).filter(Boolean);
    const rule = snap.stateRules.find((r) => r.state === "hover" && cls.length && cls.some((k) => r.selector.includes(`.${k}`)) && (r.declarations["background-color"] || r.declarations.background));
    return rule ? parseColor((rule.declarations["background-color"] ?? rule.declarations.background ?? "").trim()) : null;
  };
  const putAction = (kind: "primary" | "secondary", c: Cand | null) => {
    if (!c) { for (const k of ["background", "foreground", "border", "hover"]) unresolved.push({ path: `action.${kind}.${k}`, reason: `no ${kind} action button was detected` }); return; }
    const ev = [`group ${c.g.id}`, ...c.signals];
    put(`action.${kind}.background`, c.filled ? c.bg : null, "inferred", Math.min(0.85, 0.4 + c.score / 25), c.filled ? `${kind} call-to-action chosen by prominence (score ${c.score.toFixed(1)})` : `${kind} action has no fill (outline/ghost style)`, ev);
    put(`action.${kind}.foreground`, c.fg, "observed", 0.8, `label colour of the ${kind} action`, ev);
    const bd = borderOf(c.g);
    put(`action.${kind}.border`, bd && bd.a > 0.05 ? bd : null, "observed", 0.75, bd && bd.a > 0.05 ? `border of the ${kind} action` : `${kind} action has no visible border`, ev);
    const h = hoverOf(c);
    put(`action.${kind}.hover`, h, "observed", 0.7, h ? "hover background (live observation or stylesheet rule)" : `no hover background change observed for the ${kind} action`, ev);
  };
  putAction("primary", primaryC); putAction("secondary", secondaryC);
  const destr = cands.find((c) => c.filled && /delete|remove|danger|destructive/i.test(`${c.g.selector} ${c.g.text}`));
  put("action.destructive.background", destr?.bg ?? null, "inferred", 0.55, destr ? "filled button whose class/label names a destructive action" : "no destructive button observed");
  const disabledEl = snap.elements.find((e) => "disabled" in e.attrs && /^(button|input|select|textarea)$/.test(e.tag));
  const dbg = disabledEl ? parseColor(snap.styles[disabledEl.s]!["background-color"] ?? "") : null;
  put("action.disabled.background", dbg && dbg.a > 0.05 ? dbg : null, "observed", 0.7, dbg && dbg.a > 0.05 ? "background of a disabled control" : "no disabled control with a fill observed");

  // ---------- brand: identity evidence (not action prominence alone) ----------
  type Ev = { c: ParsedColor; score: number; ev: string[] };
  const evs: Ev[] = [];
  const addEv = (c: ParsedColor, pts: number, why: string) => { if (!chromatic(c)) return; let e = evs.find((x) => deltaE(x.c, c) < 0.02); if (!e) { e = { c, score: 0, ev: [] }; evs.push(e); } e.score += pts; if (!e.ev.includes(why)) e.ev.push(why); };
  for (const v of cssVariables.variables) {
    if (v.mode !== "default" || v.kind !== "color" || !/(brand|primary|accent|theme|logo)/i.test(v.name) || /foreground|text|on-|bg-?inverse/i.test(v.name)) continue;
    const c = parseColor(v.resolved ?? v.authored); if (c) addEv(c, 6, `CSS variable ${v.name}`);
  }
  const theme = snap.meta.themeColor ? parseColor(snap.meta.themeColor) : null; if (theme) addEv(theme, 5, "meta theme-color");
  for (const u of usages) {
    if (u.prop === "fill" && (u.el.landmark === "header" || u.el.landmark === "nav" || /logo/i.test(u.el.sel))) addEv(u.c, 4, "logo/header icon fill");
    if (u.prop === "color" && u.isLink && u.el.landmark !== "nav" && u.el.landmark !== "footer") addEv(u.c, 1.2, "link colour");
    if (u.prop === "outline-color") addEv(u.c, 1, "focus outline");
    if (u.el.attrs["aria-selected"] === "true" || u.el.attrs["aria-current"] !== undefined) addEv(u.c, 2, "selected/current state");
  }
  if (primaryC && chromatic(primaryC.bg)) addEv(primaryC.bg, 4, "primary action fill");
  // Every chromatic filled button is identity evidence, whichever one wins the 'primary action' ranking (a black header button can outrank a blue hero button).
  for (const cd of cands) if (cd !== primaryC && cd.filled && chromatic(cd.bg)) addEv(cd.bg, 3.7 + Math.min(cd.g.count, 3) * 0.3, "filled action button");
  for (const cd of cands) if (!cd.filled && chromatic(cd.fg)) addEv(cd.fg, 1.5, "ghost/outline button text");
  for (const cl of clusters) {
    const area = cl.usages.filter((u) => u.prop === "background-color" && u.c.a >= 0.9).reduce((s, u) => s + u.area, 0);
    if (area > 0 && chromatic(cl.rep)) addEv(cl.rep, cl.rep.oklch.L > 0.85 ? 0.1 : Math.min(2, Math.sqrt(area) / 150), "large solid area (weak evidence)");
  }
  evs.sort((a, b) => b.score - a.score);
  const strong = evs.filter((e) => e.score >= 4);
  let brandMode: SemanticColors["brandMode"] = "unknown";
  if (strong.length) {
    brandMode = "chromatic";
    const [b1, ...rest] = strong;
    put("brand.primary", b1!.c, "inferred", Math.min(0.85, 0.35 + b1!.score / 14), "strongest identity evidence", b1!.ev);
    const hueFar = (a: ParsedColor, b: ParsedColor) => { const d = Math.abs(a.oklch.h - b.oklch.h) % 360; return Math.min(d, 360 - d) > 25 || Math.abs(a.oklch.L - b.oklch.L) > 0.25; };
    const b2 = rest.find((x) => hueFar(x.c, b1!.c)); put("brand.secondary", b2?.c ?? null, "inferred", 0.45, b2 ? "second distinct hue with identity evidence" : "no second brand colour with identity evidence", b2?.ev);
    const b3 = rest.find((x) => x !== b2 && hueFar(x.c, b1!.c) && (!b2 || hueFar(x.c, b2.c))); put("brand.accent", b3?.c ?? null, "inferred", 0.35, b3 ? "third distinct hue with identity evidence" : "no third brand colour with identity evidence", b3?.ev);
  } else if (evs.length && evs[0]!.score >= 1.5) {
    brandMode = "unknown";
    put("brand.primary", evs[0]!.c, "inferred", 0.2, "only weak evidence (area/links); may be imagery — treat with caution", evs[0]!.ev);
    unresolved.push({ path: "brand.secondary", reason: "no corroborated brand colours" }, { path: "brand.accent", reason: "no corroborated brand colours" });
  } else {
    // Monochrome: identity is carried by neutral colours. Represent it with the logo/CTA neutral instead of inventing a hue.
    brandMode = "monochrome";
    const logo = usages.find((u) => u.prop === "fill" && (u.el.landmark === "header" || /logo/i.test(u.el.sel)))?.c ?? null;
    const neutral = logo ?? primaryC?.bg ?? null;
    put("brand.primary", neutral, "inferred", 0.4, logo ? "monochrome brand: no chromatic identity colour; the logo/header icon neutral is used" : "monochrome brand: no chromatic identity colour; the primary action neutral is used", ["no chromatic colour with identity evidence"]);
    unresolved.push({ path: "brand.secondary", reason: "monochrome palette" }, { path: "brand.accent", reason: "monochrome palette" });
  }

  // ---------- surfaces ----------
  const bgUse = clusters.map((cl) => ({ cl, area: cl.usages.filter((u) => u.prop === "background-color").reduce((s, u) => s + u.area, 0), c: cl.rep })).filter((x) => x.area > 0 && x.c.a >= 0.9 && deltaE(x.c, page!) > 0.012);
  const neutralBg = bgUse.filter((x) => x.c.oklch.C < 0.05).sort((a, b) => b.area - a.area);
  const inv = bgUse.filter((x) => (dark ? x.c.oklch.L > 0.7 : x.c.oklch.L < 0.35) && x.area >= vw * vh * 0.04).sort((a, b) => b.area - a.area)[0];
  const surfDefault = neutralBg.find((x) => x !== inv);
  put("surface.default", surfDefault?.c ?? null, "inferred", 0.55, "largest neutral background area that differs from the page (inverse-lightness bands excluded)", []);
  const elevated = neutralBg.find((x) => x !== surfDefault && x !== inv && x.cl.usages.some((u) => u.prop === "background-color" && u.hasShadow));
  put("surface.elevated", elevated?.c ?? null, "inferred", 0.5, elevated ? "neutral background on elements that also carry a shadow" : "no separate shadowed surface observed");
  const insetEl = snap.elements.find((e) => e.visible && !emb.indices.has(e.i) && /^(input|textarea|select|pre|code|kbd)$/.test(e.tag) && (parseColor(snap.styles[e.s]!["background-color"] ?? "")?.a ?? 0) >= 0.5 && deltaE(parseColor(snap.styles[e.s]!["background-color"]!)!, page) > 0.01);
  put("surface.inset", insetEl ? parseColor(snap.styles[insetEl.s]!["background-color"]!) : null, "observed", 0.6, insetEl ? `background of <${insetEl?.tag}> controls/code` : "no inset (input/code) surface differing from the page");
  const ov = clusters.map((cl) => ({ cl, n: cl.usages.filter((u) => u.prop === "background-color" && u.c.a < 0.9 && u.isFixedOverlay && u.area > vw * vh * 0.5).length })).filter((x) => x.n).sort((a, b) => b.n - a.n)[0];
  put("surface.overlay", ov?.cl.rep ?? null, "inferred", 0.5, ov ? "translucent background on a large fixed/absolute layer" : "no overlay layer observed");
  put("surface.inverse", inv?.c ?? null, "inferred", 0.5, inv ? "large background area with the opposite lightness of the page (e.g. dark footer on a light page)" : "no large inverse-lightness surface observed");

  // ---------- text ----------
  const textUse = clusters.map((cl) => ({ cl, w: cl.weightByProp.color ?? 0, c: cl.rep })).filter((x) => x.w > 0 && x.c.a >= 0.5);
  const bodyFg = body ? parseColor(snap.styles[body.s]!.color ?? "") : null;
  const ratio = (c: ParsedColor) => contrastRatio(c.a < 1 ? over(c, page!) : c, page!);
  const primaryText = (bodyFg && ratio(bodyFg) >= 4.5 ? bodyFg : textUse.filter((x) => ratio(x.c) >= 4.5).sort((a, b) => b.w - a.w)[0]?.c) ?? null;
  put("text.primary", primaryText, bodyFg && primaryText === bodyFg ? "observed" : "inferred", bodyFg && primaryText === bodyFg ? 0.85 : 0.6, "default text colour with ≥4.5:1 contrast on the page");
  const pr = primaryText ? ratio(primaryText) : 21;
  const softer = textUse.filter((x) => x.c.oklch.C < 0.06 && deltaE(x.c, primaryText ?? x.c) > 0.02 && ratio(x.c) >= 2.5 && ratio(x.c) < pr - 0.5).sort((a, b) => b.w - a.w);
  put("text.secondary", softer[0]?.c ?? null, "inferred", 0.6, "most-used neutral text softer than primary, ≥2.5:1 on the page");
  put("text.tertiary", softer.find((x) => x !== softer[0] && ratio(x.c) < ratio(softer[0]?.c ?? page!))?.c ?? null, "inferred", 0.45, "next softer neutral text colour in use");
  const muted = textUse.filter((x) => ratio(x.c) >= 1.6 && ratio(x.c) < 3 && x.c.oklch.C < 0.06 && !(inv && contrastRatio(x.c, inv.c) >= 4.5)).sort((a, b) => b.w - a.w)[0];
  put("text.muted", muted?.c ?? null, "inferred", 0.4, "very soft neutral text (1.6–3:1) — placeholders/disabled copy");
  const onInverse = inv ? textUse.filter((x) => contrastRatio(x.c, inv.c) >= 4.5 && ratio(x.c) < 2).sort((a, b) => b.w - a.w)[0] : undefined;
  put("text.inverse", onInverse?.c ?? (primaryC && primaryC.fg ? null : null), "inferred", 0.5, onInverse ? "text colour legible on the inverse surface but not on the page" : "no inverse surface text observed");
  const links = clusters.map((cl) => ({ c: cl.rep, n: cl.usages.filter((u) => u.isLink && u.prop === "color" && u.el.landmark !== "nav" && u.el.landmark !== "footer").length })).filter((x) => x.n).sort((a, b) => b.n - a.n)[0];
  put("text.link", links?.c ?? null, "observed", links ? (chromatic(links.c) ? 0.8 : 0.45) : 0, links ? (chromatic(links.c) ? "colour of in-content links" : "in-content links are not colour-differentiated") : "no in-content links observed");

  // ---------- status: explicit evidence only ----------
  for (const [name, hint] of Object.entries(STATUS_HINT)) {
    const path = `status.${name}`;
    const v = cssVariables.variables.find((x) => x.mode === "default" && x.kind === "color" && STATUS_VAR[name]!.test(x.name));
    const vc = v ? parseColor(v.resolved ?? v.authored) : null;
    if (vc && chromatic(vc)) { put(path, vc, "observed", 0.7, `declared by CSS variable ${v!.name}`, [v!.name]); continue; }
    const byHint = clusters.map((cl) => ({ cl, n: cl.usages.filter((u) => hint.test(u.el.sel) && u.prop !== "border-color" && !emb.indices.has(u.el.i)).length })).filter((x) => x.n && chromatic(x.cl.rep)).sort((a, b) => b.n - a.n)[0];
    const alertEl = name === "error" ? snap.elements.find((e) => e.visible && (e.attrs.role === "alert") && !emb.indices.has(e.i)) : undefined;
    if (byHint) put(path, byHint.cl.rep, "inferred", 0.6, `used on elements whose class/id names ${name}`, [`${byHint.n} element(s) match ${hint}`]);
    else if (alertEl && chromatic(parseColor(snap.styles[alertEl.s]!.color ?? "") ?? page)) put(path, parseColor(snap.styles[alertEl.s]!.color!)!, "inferred", 0.4, "text colour of a role=alert element", [`<${alertEl.tag} role=alert>`]);
    else unresolved.push({ path, reason: `no explicit ${name} evidence (class, CSS variable or role); hue alone is never used` });
  }

  // ---------- supporting ----------
  const borders = clusters.map((cl) => ({ c: cl.rep, w: cl.weightByProp["border-color"] ?? 0 })).filter((x) => x.w > 0).sort((a, b) => b.w - a.w);
  put("border.default", borders[0]?.c ?? null, "inferred", 0.7, "most prominent border colour");
  const byContrast = [...borders].sort((a, b) => ratio(a.c) - ratio(b.c));
  const subtle = byContrast.find((x) => deltaE(x.c, borders[0]?.c ?? x.c) > 0.02 && ratio(x.c) < ratio(borders[0]?.c ?? x.c));
  const strongB = [...byContrast].reverse().find((x) => deltaE(x.c, borders[0]?.c ?? x.c) > 0.02 && ratio(x.c) > ratio(borders[0]?.c ?? x.c));
  put("border.subtle", subtle?.c ?? null, "inferred", 0.45, "lowest-contrast border colour distinct from the default");
  put("border.strong", strongB?.c ?? null, "inferred", 0.45, "highest-contrast border colour distinct from the default");
  const dividers = clusters.map((cl) => ({ c: cl.rep, n: cl.usages.filter((u) => u.prop === "border-color" && (u.sideBorders === 1 || u.el.tag === "hr")).length })).filter((x) => x.n).sort((a, b) => b.n - a.n)[0];
  put("divider", dividers?.c ?? null, "inferred", 0.5, "colour of single-sided borders / <hr>");
  const focusObs = inp.interactions?.results.map((r) => r.focusVisible?.changes["outline-color"]?.to).find(Boolean);
  const focusRule = snap.stateRules.find((r) => /focus/.test(r.state) && (r.declarations["outline-color"] || r.declarations.outline));
  const fc = focusObs ? parseColor(focusObs) : focusRule ? parseColor((focusRule.declarations["outline-color"] ?? (focusRule.declarations.outline ?? "").match(/(rgba?\([^)]*\)|#[0-9a-f]{3,8})/i)?.[1] ?? "")) : null;
  put("focus.ring", fc, "observed", fc ? 0.75 : 0, fc ? (focusObs ? "outline colour observed on keyboard focus" : "outline colour in a :focus rule") : "no focus ring colour observed");
  const selRule = snap.stateRules.find((r) => r.state === "selection" && (r.declarations["background-color"] || r.declarations.background));
  const sc = selRule ? parseColor(selRule.declarations["background-color"] ?? selRule.declarations.background ?? "") : null;
  put("selection.background", sc, "observed", 0.7, sc ? "::selection rule" : "no ::selection background declared");

  return {
    schemaVersion: 2, roles, unresolved, brandMode,
    ctaCandidates: cands.slice(0, 6).map((c) => ({ id: c.g.id, text: c.g.text, background: c.filled ? fmt(c.bg) : "transparent", foreground: fmt(c.fg), score: +c.score.toFixed(2), signals: c.signals })),
    excluded: { embeddedRegions: emb.regions.length, embeddedColorUsages: embeddedUsages },
  };
}
