import type { ColorAnalysis, ColorRole } from "@/engines/colors/types";
import type { TypographyAnalysis, TypeRole } from "@/engines/typography/types";
import type { SpacingAnalysis } from "@/engines/spacing/types";
import type { CssVariables } from "@/engines/stylesheets/variables";
import type { LayoutAnalysis } from "@/engines/layout/analyze";
import type { EffectsAnalysis } from "@/engines/effects/analyze";
import type { MotionAnalysis } from "@/engines/motion/analyze";
import type { ComponentAnalysis } from "@/engines/components/detect";
import type { InteractionAnalysis } from "@/engines/interactions/observe";
import type { ResponsiveAnalysis } from "@/engines/responsive/compare";
import { deltaE, parseColor, toHex } from "@/engines/colors/parse";
import type { Token, TokenSet } from "./types";
import { isSafeCssValue } from "@/engines/export/sanitize";
import type { SemanticColors } from "@/engines/colors/semantic";

export interface TokenInputs {
  colors: ColorAnalysis;
  typography: TypographyAnalysis;
  spacing: SpacingAnalysis;
  cssVariables: CssVariables;
  layout?: LayoutAnalysis | null;
  effects?: EffectsAnalysis | null;
  motion?: MotionAnalysis | null;
  components?: ComponentAnalysis | null;
  interactions?: InteractionAnalysis | null;
  responsive?: ResponsiveAnalysis | null;
  semantic?: SemanticColors | null;
  sourceBreakpoints?: ResponsiveAnalysis["breakpoints"]["source"];
}

const COLOR_PATHS: Partial<Record<ColorRole, string>> = {
  primary: "color.brand.primary", secondary: "color.brand.secondary", accent: "color.brand.accent", background: "color.background.default",
  foreground: "color.foreground.default", surface: "color.surface.default", "elevated-surface": "color.surface.elevated", muted: "color.surface.muted",
  "text-primary": "color.text.primary", "text-secondary": "color.text.secondary", "text-tertiary": "color.text.tertiary", border: "color.border.default",
  divider: "color.border.divider", link: "color.text.link", success: "color.status.success", warning: "color.status.warning", error: "color.status.error",
  information: "color.status.info", overlay: "color.overlay.default",
};

const EASING_BEZIER: Record<string, [number, number, number, number]> = { linear: [0, 0, 1, 1], ease: [0.25, 0.1, 0.25, 1], "ease-in": [0.42, 0, 1, 1], "ease-out": [0, 0, 0.58, 1], "ease-in-out": [0.42, 0, 0.58, 1] };
const rem = (px: number) => `${+(px / 16).toFixed(4)}rem`;
const px = (n: number) => `${+n.toFixed(2)}px`;

export function generateTokens(i: TokenInputs): TokenSet {
  const tokens: Token[] = [];
  const unresolved: TokenSet["unresolved"] = [];
  const add = (t: Token) => { if (!tokens.some((x) => x.path === t.path)) tokens.push(t); };

  // ---------- Colors ----------
  const byId = new Map(i.colors.palette.map((c) => [c.id, c] as const));
  const usedIds = new Set<string>();
  const colorTokenByHex = new Map<string, Token>();
  if (i.semantic) {
    const sem = i.semantic;
    for (const r of sem.roles) {
      const path = `color.${r.path}`;
      const cl = i.colors.palette.find((c) => c.hex.toLowerCase() === r.value.toLowerCase() || c.rgb === r.value);
      add({ path, type: "color", value: r.value, css: r.value, provenance: r.provenance, confidence: r.confidence, description: `${r.path}: ${r.reason}`, source: { engine: "colors", ref: `semantic.${r.path}`, measured: [...(cl ? cl.originals.map((o) => `${o.value} ×${o.count}`) : []), ...r.evidence] } });
      if (cl) usedIds.add(cl.id);
    }
    for (const u of sem.unresolved) unresolved.push({ path: `color.${u.path}`, reason: u.reason });
    const alias = (from: string, to: string) => { const t = tokens.find((x) => x.path === to); if (t) add({ ...t, path: from, alias: to, description: `Alias of ${to} (kept for compatibility)` }); };
    alias("color.background.default", "color.surface.page"); alias("color.foreground.default", "color.text.primary"); alias("color.border.divider", "color.divider"); alias("color.overlay.default", "color.surface.overlay");
  }
  for (const r of i.semantic ? [] : i.colors.roles) {
    const path = COLOR_PATHS[r.role];
    if (!path) continue;
    const c = r.colorId ? byId.get(r.colorId) : undefined;
    if (!c || r.provenance === "unknown") { unresolved.push({ path, reason: r.reason }); continue; }
    if (tokens.some((t) => t.path === path)) continue;
    usedIds.add(c.id);
    const value = c.alpha < 1 ? c.rgb : c.hex;
    const t: Token = {
      path, type: "color", value, css: value, provenance: r.provenance === "observed" ? "observed" : "inferred", confidence: +Math.min(r.confidence, c.confidence + 0.2).toFixed(2),
      description: `${r.role}: ${r.reason}`,
      source: { engine: "colors", ref: c.id, measured: c.originals.map((o) => `${o.value} ×${o.count}`) },
    };
    add(t);
    if (c.alpha >= 1) colorTokenByHex.set(c.hex, t);
  }
  // remaining distinct, frequently used colours kept as raw palette (observed, no role claimed)
  const rest = i.colors.palette.filter((c) => !usedIds.has(c.id) && c.alpha >= 1 && c.count >= 2).slice(0, 10);
  rest.forEach((c, n) => add({
    path: `color.palette.${n + 1}`, type: "color", value: c.hex, css: c.hex, provenance: "observed", confidence: c.confidence,
    description: `Unassigned colour used ${c.count}× (${Object.keys(c.properties).join(", ")}). No semantic role could be established.`,
    source: { engine: "colors", ref: c.id, measured: c.originals.map((o) => `${o.value} ×${o.count}`) },
  }));
  i.colors.gradients.slice(0, 6).forEach((g, n) => add({
    path: `gradient.${n + 1}`, type: "gradient", value: g.stops.map((s) => ({ color: s.hex ?? s.color, position: s.position || null })), css: g.css, provenance: "observed", confidence: 0.9,
    description: `${g.repeating ? "repeating " : ""}${g.kind} gradient used ${g.count}× on ${g.elements.join(", ")}`,
    source: { engine: "colors", ref: g.id, measured: [g.css] },
  }));

  // ---------- Dark-mode variants (derived by pairing the site's own CSS variables) ----------
  const defaults = new Map(i.cssVariables.variables.filter((v) => v.mode === "default" && v.kind === "color").map((v) => [v.name, v] as const));
  let hasDark = false;
  const colorTokens = () => tokens.filter((t) => t.type === "color");
  for (const dv of i.cssVariables.variables.filter((v) => v.mode === "dark" && v.kind === "color")) {
    const base = defaults.get(dv.name);
    const baseC = base ? parseColor(base.resolved ?? base.authored) : null;
    const darkC = parseColor(dv.authored);
    if (!base || !baseC || !darkC) continue;
    const toks = colorTokens().filter((t) => { const tc = parseColor(t.css); return tc && deltaE(tc, baseC) < 0.012 && Math.abs(tc.a - baseC.a) < 0.04; });
    if (!toks.length) continue;
    for (const tok of toks) {
    if (deltaE(baseC, darkC) < 0.012) {
      // The page is currently rendering its dark theme (e.g. <html class="dark">), so the browser-resolved :root value
      // IS the dark value. The authored :root declaration is the light variant.
      const lightC = parseColor(base.authored);
      if (lightC && deltaE(lightC, darkC) > 0.012) { tok.modes = { ...(tok.modes ?? {}), light: { value: toHex(lightC), css: toHex(lightC), source: `${dv.name} authored on :root` } }; hasDark = true; }
      continue;
    }
    tok.modes = { ...(tok.modes ?? {}), dark: { value: toHex(darkC), css: toHex(darkC), source: `${dv.name} in ${dv.selector}` } };
    hasDark = true;
    }
  }

  // ---------- Typography ----------
  const fams = i.typography.families;
  const famToken = (name: string, f: (typeof fams)[number] | undefined, why: string) => f && add({
    path: `typography.family.${name}`, type: "fontFamily", value: f.stacks[0]!, css: f.stacks[0]!, provenance: "observed", confidence: 0.9,
    description: `${why}. Declared via ${f.declaredFontFace ? "@font-face" : "system/installed font"}; load status: ${f.loadStatus}.`,
    source: { engine: "typography", ref: f.family, measured: f.stacks },
  });
  const monoF = fams.find((f) => /mono|code|courier|menlo/i.test(f.family) || f.generic === "monospace");
  const bodyF = fams.find((f) => f !== monoF);
  const headingStyle = i.typography.roles.find((r) => r.role === "h1")?.style ?? i.typography.roles.find((r) => r.role === "hero-heading")?.style ?? null;
  const headingF = headingStyle ? fams.find((f) => f.family === headingStyle.primaryFamily) : undefined;
  famToken("body", bodyF, "Family carrying the most body text");
  if (headingF && headingF !== bodyF) famToken("heading", headingF, "Family used on top-level headings");
  famToken("mono", monoF, "Monospace family");
  if (!monoF) unresolved.push({ path: "typography.family.mono", reason: "no monospace text observed" });

  const ROLE_PATH: Partial<Record<TypeRole, string>> = {
    display: "typography.display", "hero-heading": "typography.hero", h1: "typography.heading.h1", h2: "typography.heading.h2", h3: "typography.heading.h3", h4: "typography.heading.h4", h5: "typography.heading.h5", h6: "typography.heading.h6",
    "body-large": "typography.body.large", body: "typography.body.base", "body-small": "typography.body.small", caption: "typography.caption", label: "typography.label", button: "typography.button", navigation: "typography.navigation", monospace: "typography.code",
  };
  for (const r of i.typography.roles) {
    const path = ROLE_PATH[r.role];
    if (!path) continue;
    if (!r.style) { unresolved.push({ path, reason: r.reason }); continue; }
    const s = r.style;
    const value = {
      fontFamily: s.primaryFamily, fontSize: px(s.fontSizePx), fontWeight: s.fontWeight,
      letterSpacing: s.letterSpacingPx === null ? "normal" : px(s.letterSpacingPx), lineHeight: s.lineHeightRatio === null ? "normal" : +s.lineHeightRatio.toFixed(3),
    };
    add({
      path, type: "typography", value, css: `${s.fontWeight} ${px(s.fontSizePx)}/${s.lineHeightRatio === null ? "normal" : +s.lineHeightRatio.toFixed(3)} ${s.fontFamily}`,
      provenance: r.provenance === "unknown" ? "unknown" : "inferred", confidence: r.confidence, description: r.reason,
      source: { engine: "typography", ref: r.groupId ?? "", measured: r.examples.map((e) => `"${e}"`) },
    });
  }
  // size scale (derived): name by rank relative to the observed base size
  const base = i.typography.scale.baseSizePx;
  const sizes = i.typography.scale.sizesPx.filter((s) => s.px >= 10);
  if (base && sizes.length) {
    const below = sizes.filter((s) => s.px < base).reverse(), above = sizes.filter((s) => s.px > base);
    const lowNames = ["sm", "xs", "2xs"], hiNames = ["lg", "xl", "2xl", "3xl", "4xl", "5xl", "6xl", "7xl", "8xl"];
    const put = (name: string, p: number, c: number) => add({ path: `typography.size.${name}`, type: "dimension", value: rem(p), css: rem(p), provenance: "derived", confidence: 0.8, description: `Measured font size ${p}px (${c} elements), named by rank relative to the ${base}px base`, source: { engine: "typography", ref: "scale", measured: [`${p}px`] } });
    put("base", base, sizes.find((s) => s.px === base)?.count ?? 0);
    below.slice(0, 3).forEach((s, n) => put(lowNames[n]!, s.px, s.count));
    above.slice(0, hiNames.length).forEach((s, n) => put(hiNames[n]!, s.px, s.count));
  }
  const weights = [...new Set(i.typography.groups.map((g) => g.style.fontWeight))].sort((a, b) => a - b);
  const WN: Record<number, string> = { 100: "thin", 200: "extralight", 300: "light", 400: "regular", 500: "medium", 600: "semibold", 700: "bold", 800: "extrabold", 900: "black" };
  weights.forEach((w) => add({ path: `typography.weight.${WN[w] ?? w}`, type: "fontWeight", value: w, css: String(w), provenance: "observed", confidence: 0.95, description: `font-weight ${w} observed`, source: { engine: "typography", ref: "groups", measured: [String(w)] } }));

  // ---------- Spacing & shape ----------
  const sp = i.spacing;
  if (sp.grid.baseUnitPx) add({ path: "spacing.base", type: "dimension", value: px(sp.grid.baseUnitPx), css: px(sp.grid.baseUnitPx), provenance: "derived", confidence: +sp.grid.coverage.toFixed(2), description: sp.grid.verdict, source: { engine: "spacing", ref: "grid", measured: [sp.grid.verdict] } });
  else unresolved.push({ path: "spacing.base", reason: sp.grid.verdict });
  sp.normalizedScale.forEach((n) => add({
    path: `spacing.${n.name}`, type: "dimension", value: px(n.px), css: px(n.px), provenance: n.provenance === "derived" ? "derived" : "observed", confidence: 0.75,
    description: n.measuredPx.length > 1 || n.measuredPx[0] !== n.px ? `Normalised from measured ${n.measuredPx.join(", ")}px` : "Measured value", source: { engine: "spacing", ref: "normalizedScale", measured: n.measuredPx.map((m) => `${m}px`) },
  }));
  const radii = sp.radius.filter((r) => r.kind === "px" && r.px !== null).sort((a, b) => a.px! - b.px!);
  const comp = i.components?.groups ?? [];
  const compRadius = (type: string) => comp.find((g) => g.type === type)?.style.borderRadius;
  const radiusSemantic: [string, string | undefined, string][] = [["card", compRadius("card"), "card"], ["button", compRadius("primary-button") ?? compRadius("secondary-button"), "button"], ["input", compRadius("input"), "input"], ["badge", compRadius("badge"), "badge"]];
  for (const [n, v, what] of radiusSemantic) if (v && !/ /.test(v) && v !== "0px") add({ path: `radius.${n}`, type: "dimension", value: v, css: v, provenance: "observed", confidence: 0.8, description: `border-radius measured on detected ${what} components`, source: { engine: "components", ref: what, measured: [v] } });
  const RN = ["sm", "md", "lg", "xl", "2xl"];
  radii.slice(0, RN.length).forEach((r, n) => add({ path: `radius.${RN[n]}`, type: "dimension", value: r.value, css: r.value, provenance: "derived", confidence: 0.7, description: `Measured radius used ${r.count}× (named by rank)`, source: { engine: "spacing", ref: "radius", measured: [r.value] } }));
  if (sp.radius.some((r) => r.kind === "pill" || r.kind === "circle")) add({ path: "radius.full", type: "dimension", value: "9999px", css: "9999px", provenance: "observed", confidence: 0.85, description: "Pill/circle radius observed", source: { engine: "spacing", ref: "radius", measured: sp.radius.filter((r) => r.kind !== "px").map((r) => r.value) } });
  const bw = sp.borders.find((b) => b.style === "solid");
  if (bw) add({ path: "border.width.default", type: "dimension", value: px(bw.widthPx), css: px(bw.widthPx), provenance: "observed", confidence: 0.9, description: `Most common solid border width (${bw.count}×)`, source: { engine: "spacing", ref: "borders", measured: [`${bw.widthPx}px ${bw.style}`] } });
  const thick = sp.borders.filter((b) => b.style === "solid" && b.widthPx > (bw?.widthPx ?? 0)).sort((a, b) => b.count - a.count)[0];
  if (thick) add({ path: "border.width.thick", type: "dimension", value: px(thick.widthPx), css: px(thick.widthPx), provenance: "observed", confidence: 0.7, description: `Heavier solid border (${thick.count}×)`, source: { engine: "spacing", ref: "borders", measured: [`${thick.widthPx}px`] } });
  sp.containers.filter((c) => c.source === "max-width").slice(0, 1).forEach((c) => add({ path: "container.max", type: "dimension", value: px(c.widthPx), css: px(c.widthPx), provenance: "observed", confidence: 0.85, description: `max-width declared ${c.count}× on ${c.elements.join(", ")}`, source: { engine: "spacing", ref: "containers", measured: [`${c.widthPx}px`] } }));
  sp.containers.filter((c) => c.source === "centered-width").slice(0, 1).forEach((c) => add({ path: "container.content", type: "dimension", value: px(c.widthPx), css: px(c.widthPx), provenance: "derived", confidence: 0.6, description: `Measured width of centred content blocks (${c.count}×)`, source: { engine: "spacing", ref: "containers", measured: [`${c.widthPx}px`] } }));
  const sec = sp.sectionSpacing.verticalPaddingPx[0];
  if (sec) add({ path: "spacing.section", type: "dimension", value: px(sec.px), css: px(sec.px), provenance: "observed", confidence: 0.8, description: `Most common vertical padding on sections (${sec.count}×)`, source: { engine: "spacing", ref: "sectionSpacing", measured: [`${sec.px}px`] } });
  const gut = sp.gutters[0];
  if (gut) add({ path: "spacing.gutter", type: "dimension", value: px(gut.px), css: px(gut.px), provenance: "derived", confidence: 0.55, description: gut.source, source: { engine: "spacing", ref: "gutters", measured: [`${gut.px}px`] } });
  sp.componentSizing.forEach((c) => { const h = c.heightPx[0]; if (h && c.kind !== "textarea") add({ path: `size.${c.kind}.height`, type: "dimension", value: px(h.px), css: px(h.px), provenance: "observed", confidence: 0.8, description: `Most common ${c.kind} height (${h.count}×)`, source: { engine: "spacing", ref: "componentSizing", measured: [`${h.px}px`] } }); });

  // ---------- Shadows ----------
  const fx = i.effects;
  if (fx) {
    const elev = fx.shadows.filter((s) => s.kind === "elevation" || s.kind === "outline-like");
    const SN = ["sm", "md", "lg", "xl"];
    const pick = elev.length > SN.length ? [elev[0]!, elev[Math.floor(elev.length / 3)]!, elev[Math.floor((elev.length * 2) / 3)]!, elev[elev.length - 1]!] : elev;
    pick.forEach((s, n) => add({ path: `shadow.${SN[n]}`, type: "shadow", value: s.layers.map((l) => ({ color: l.color, offsetX: px(l.x), offsetY: px(l.y), blur: px(l.blur), spread: px(l.spread), inset: l.inset })), css: s.css, provenance: "derived", confidence: 0.75, description: `Elevation ${s.elevation} (ordered by y-offset + blur/2), used ${s.count}× on ${s.components.join(", ")}`, source: { engine: "effects", ref: s.id, measured: [s.css] } }));
    for (const [name, type] of [["card", "card"], ["button", "primary-button"]] as const) {
      const g = comp.find((c) => c.type === type);
      if (g && g.style.boxShadow !== "none") add({ path: `shadow.${name}`, type: "shadow", value: g.style.boxShadow, css: g.style.boxShadow, provenance: "observed", confidence: 0.85, description: `box-shadow measured on detected ${name} components`, source: { engine: "components", ref: g.id, measured: [g.style.boxShadow] } });
    }
    const ring = fx.shadows.find((s) => s.kind === "ring" || s.kind === "glow");
    if (ring) add({ path: "shadow.ring", type: "shadow", value: ring.css, css: ring.css, provenance: "observed", confidence: 0.6, description: `${ring.kind} shadow (${ring.count}×)`, source: { engine: "effects", ref: ring.id, measured: [ring.css] } });
    const blur = fx.filters.find((f) => f.blurPx !== null);
    if (blur) add({ path: "effect.blur.default", type: "dimension", value: px(blur.blurPx!), css: px(blur.blurPx!), provenance: "observed", confidence: 0.8, description: `${blur.property}: ${blur.value} (${blur.count}×)`, source: { engine: "effects", ref: blur.property, measured: [blur.value] } });
  } else unresolved.push({ path: "shadow.*", reason: "effects were not analysed in this scan mode" });
  const dis = i.interactions?.staticStates.find((s) => s.state === "disabled");
  if (dis && dis.style.opacity && dis.style.opacity !== "1") add({ path: "opacity.disabled", type: "number", value: parseFloat(dis.style.opacity), css: dis.style.opacity, provenance: "observed", confidence: 0.8, description: "opacity of a disabled control", source: { engine: "interactions", ref: dis.selector, measured: [dis.style.opacity] } });

  // ---------- Motion ----------
  const mo = i.motion;
  if (mo) {
    mo.tokens.durationsMs.forEach((d) => add({ path: `motion.duration.${d.name}`, type: "duration", value: `${d.ms}ms`, css: `${d.ms}ms`, provenance: "observed", confidence: 0.85, description: `Duration used ${d.count}×`, source: { engine: "motion", ref: "durations", measured: [`${d.ms}ms`] } }));
    mo.tokens.easings.forEach((e) => {
      const b = EASING_BEZIER[e.value] ?? (e.value.match(/cubic-bezier\(([^)]+)\)/)?.[1]?.split(",").map(Number) as [number, number, number, number] | undefined);
      if (b && b.length === 4 && b.every((n) => Number.isFinite(n))) add({ path: `motion.easing.${e.name}`, type: "cubicBezier", value: b, css: e.value, provenance: "observed", confidence: 0.85, description: `Easing used ${e.count}×`, source: { engine: "motion", ref: "easings", measured: [e.value] } });
    });
  } else unresolved.push({ path: "motion.*", reason: "motion was not analysed in this scan mode" });

  // ---------- Breakpoints (source only; observed brackets are never promoted to tokens) ----------
  const bpVals = [...new Set((i.sourceBreakpoints ?? i.responsive?.breakpoints.source ?? []).filter((b) => (b.kind === "min-width" || b.kind === "max-width" || b.kind === "range") && b.valuePx && b.valuePx >= 320 && b.valuePx <= 2000).map((b) => Math.round(b.valuePx!)))].sort((a, b) => a - b);
  // Names: Tailwind's conventional name when the declared value matches it exactly, otherwise bp-<px>. Never rank-based (a lone 768px must not become "sm").
  const CONV: Record<number, string> = { 640: "sm", 768: "md", 1024: "lg", 1280: "xl", 1536: "2xl" };
  bpVals.slice(0, 8).forEach((v) => add({ path: `breakpoint.${CONV[v] ?? `bp-${v}`}`, type: "dimension", value: px(v), css: rem(v), provenance: "observed", confidence: 0.85, description: `Declared in the site's @media rules${CONV[v] ? " (matches Tailwind's conventional name)" : ""}`, source: { engine: "responsive", ref: "breakpoints.source", measured: [`${v}px`] } }));
  if (!bpVals.length) unresolved.push({ path: "breakpoint.*", reason: i.responsive ? "no width-based @media rules found in accessible stylesheets" : "responsive analysis not run in this scan mode" });

  // ---------- z-index ----------
  const l = i.layout;
  if (l) {
    const sticky = l.sticky[0];
    if (sticky && /^\d+$/.test(sticky.zIndex)) add({ path: "z-index.sticky", type: "number", value: +sticky.zIndex, css: sticky.zIndex, provenance: "observed", confidence: 0.8, description: `z-index of ${sticky.position} element ${sticky.selector}`, source: { engine: "layout", ref: "sticky", measured: [sticky.zIndex] } });
    const top = l.zIndex[l.zIndex.length - 1];
    if (top && top.value !== (sticky ? +sticky.zIndex : NaN)) add({ path: "z-index.top", type: "number", value: top.value, css: String(top.value), provenance: "observed", confidence: 0.7, description: `highest z-index in use (${top.elements.join(", ")})`, source: { engine: "layout", ref: "zIndex", measured: [String(top.value)] } });
  }

  void colorTokenByHex;
  // Defence in depth: nothing unsafe may reach exported CSS/Markdown, whatever an upstream engine produced.
  const safe = tokens.filter((t) => { const ok = isSafeCssValue(t.css) && t.source.measured.every((m) => !/[\u0000-\u001f]/.test(m)); if (!ok) unresolved.push({ path: t.path, reason: "value rejected by the export safety filter" }); return ok; });
  return { tokens: safe, unresolved, theme: { detected: i.colors.theme.detected, hasDarkVariant: hasDark }, spacingBasePx: sp.grid.baseUnitPx, generatedFrom: { engineVersion: "0.1.0", edited: false } };
}
