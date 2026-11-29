import { z } from "zod";
import type { RawElement, RawSnapshot, StyleMap } from "@/engines/dom/types";
import type { ComponentAnalysis, ComponentGroup } from "./detect";
import type { InteractionAnalysis } from "@/engines/interactions/observe";
import type { Composition } from "@/engines/composition/types";
import type { TokenSet } from "@/engines/tokens/types";
import { detectEmbedded } from "@/engines/embedded/detect";
import { isSafeCssValue } from "@/engines/export/sanitize";
import { ConfidenceSchema, ProvenanceSchema } from "@/schemas/common";

export const RecipeTypeSchema = z.enum([
  "primary-cta", "secondary-cta", "ghost-button", "icon-button", "navigation-link", "header", "navigation-bar", "card", "feature-card", "pricing-card", "badge",
  "text-input", "search-field", "select", "checkbox", "toggle", "tabs", "accordion", "alert", "avatar", "tooltip", "divider", "footer",
]);
export type RecipeType = z.infer<typeof RecipeTypeSchema>;

const StateSchema = z.object({ source: z.enum(["observed", "css-rule"]), changes: z.record(z.string(), z.object({ from: z.string(), to: z.string() })) });

export const ComponentRecipeSchema = z.object({
  id: z.string(),
  type: RecipeTypeSchema,
  variant: z.string(),
  instances: z.number(),
  provenance: ProvenanceSchema,
  confidence: ConfidenceSchema,
  signals: z.array(z.string()),
  anatomy: z.array(z.string()),
  layout: z.object({ display: z.string(), direction: z.string().nullable(), align: z.string().nullable(), justify: z.string().nullable(), gapPx: z.number().nullable(), parent: z.string() }),
  size: z.object({ widthPx: z.number(), heightPx: z.number(), minHeight: z.string().nullable(), widthMode: z.enum(["hug", "fixed", "fill"]) }),
  padding: z.string(),
  background: z.string(), foreground: z.string(),
  typography: z.object({ family: z.string(), sizePx: z.number(), weight: z.number(), lineHeight: z.string(), letterSpacing: z.string(), textTransform: z.string() }).nullable(),
  border: z.string(), radius: z.string(), shadow: z.string(),
  icon: z.object({ sizePx: z.number(), position: z.enum(["left", "right", "only"]), gapPx: z.number().nullable() }).nullable(),
  states: z.object({ hover: StateSchema.nullable(), focus: StateSchema.nullable(), active: StateSchema.nullable(), disabled: z.record(z.string(), z.string()).nullable() }),
  transition: z.string().nullable(),
  responsive: z.array(z.string()),
  tokens: z.record(z.string(), z.string()),
  /** exact measured source values, kept next to the interpreted fields */
  measurements: z.object({ selector: z.string(), rawStyle: z.record(z.string(), z.string()) }),
  css: z.string(),
});
export type ComponentRecipe = z.infer<typeof ComponentRecipeSchema>;

export const RecipeSetSchema = z.object({
  schemaVersion: z.literal(2),
  recipes: z.array(ComponentRecipeSchema),
  excluded: z.object({ thirdParty: z.number(), embedded: z.number(), notRecipeWorthy: z.array(z.string()) }),
  notes: z.array(z.string()),
});
export type RecipeSet = z.infer<typeof RecipeSetSchema>;

const THIRD_PARTY = /(recaptcha|grecaptcha|analytics|gtm|google-?tag|tracking|pixel|cookie|consent|onetrust|hotjar|intercom|drift|crisp|hubspot|zendesk|livechat|optanon|truste)/i;
const px = (v: string | undefined) => parseFloat(v ?? "") || 0;
const clean = (v: string | undefined, fb = ""): string => (v && isSafeCssValue(v) ? v : fb);

function tokenFor(tokens: TokenSet | null, value: string, prefix: RegExp): string | null {
  if (!tokens) return null;
  const norm = (x: string) => x.replace(/\s+/g, "").toLowerCase();
  const t = tokens.tokens.find((k) => prefix.test(k.path) && !k.alias && norm(k.css) === norm(value));
  return t?.path ?? null;
}
const hexish = (c: string) => { const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(c.trim()); if (!m) return c; const h = (n: string) => (+n).toString(16).padStart(2, "0"); const a = m[4] === undefined ? 1 : +m[4]; return `#${h(m[1]!)}${h(m[2]!)}${h(m[3]!)}${a < 0.999 ? h(String(Math.round(a * 255))) : ""}`; };

function iconInfo(snap: RawSnapshot, el: RawElement, kids: Map<number, RawElement[]>, st: StyleMap) {
  const svgs = (kids.get(el.i) ?? []).filter((k) => k.visible && (k.tag === "svg" || k.tag === "img") && k.rect[2] <= 64);
  if (!svgs.length) return null;
  const ic = svgs[0]!;
  const textKid = (kids.get(el.i) ?? []).find((k) => k.visible && k.t) ;
  const hasText = !!el.t || !!textKid;
  const pos = !hasText ? "only" : ic.rect[0] <= (textKid?.rect[0] ?? el.rect[0] + el.rect[2] / 2) ? "left" : "right";
  const gap = px(st["column-gap"]) || (textKid ? Math.round(Math.abs(textKid.rect[0] - (ic.rect[0] + ic.rect[2]))) : null);
  return { sizePx: Math.round(ic.rect[2]), position: pos as "left" | "right" | "only", gapPx: gap };
}

export interface RecipeInput {
  snap: RawSnapshot;
  mobile?: RawSnapshot | null;
  components: ComponentAnalysis;
  interactions?: InteractionAnalysis | null;
  composition?: Composition | null;
  tokens?: TokenSet | null;
}

function recipeType(g: ComponentGroup, sectionType: string | undefined, isNav: boolean): RecipeType | null {
  switch (g.type) {
    case "primary-button": return "primary-cta"; case "secondary-button": return "secondary-cta"; case "ghost-button": return "ghost-button"; case "icon-button": return "icon-button";
    case "text-link": return isNav ? "navigation-link" : null;
    case "card": return sectionType === "pricing" ? "pricing-card" : sectionType === "feature-grid" || sectionType === "bento-grid" ? "feature-card" : "card";
    case "badge": case "tag": return "badge"; case "input": case "textarea": return "text-input"; case "search-field": return "search-field"; case "select": return "select";
    case "checkbox": case "radio": return "checkbox"; case "toggle": return "toggle"; case "tabs": return "tabs"; case "accordion": return "accordion"; case "alert": return "alert";
    case "avatar": return "avatar"; case "tooltip": return "tooltip"; case "divider": return "divider"; case "navigation": return "navigation-bar";
    default: return null;
  }
}

export function buildRecipes(inp: RecipeInput): RecipeSet {
  const { snap, components } = inp;
  const kids = new Map<number, RawElement[]>();
  for (const e of snap.elements) if (e.p >= 0) (kids.get(e.p) ?? kids.set(e.p, []).get(e.p)!).push(e);
  const emb = detectEmbedded(snap);
  const secs = inp.composition?.sections ?? [];
  const sectionOf = (e: RawElement) => secs.find((s) => e.rect[1] >= s.rect.y - 1 && e.rect[1] < s.rect.y + s.rect.height);
  let third = 0, embN = 0;
  const recipes: ComponentRecipe[] = [];
  const skipped = new Set<string>();
  const mobKey = (e: RawElement) => `${e.sel}#${e.idx}@${e.depth}`;
  const mobMap = inp.mobile ? new Map(inp.mobile.elements.map((e) => [mobKey(e), e] as const)) : null;
  const counters = new Map<string, number>();
  // height buckets give size variants (small/default/large) within a type
  const heights = new Map<RecipeType, number[]>();
  const pre = components.groups.map((g) => { const e = snap.elements[g.representative]; const sec = e ? sectionOf(e) : undefined; return { g, e, rt: e ? recipeType(g, sec?.type, e.landmark === "nav" || e.landmark === "header") : null }; });
  for (const p of pre) if (p.rt) (heights.get(p.rt) ?? heights.set(p.rt, []).get(p.rt)!).push(p.g.dimensions.heightPx);
  for (const { g, e, rt } of pre) {
    if (!e || !rt) { skipped.add(g.type); continue; }
    const ancestors = (() => { const out: string[] = []; let c: RawElement | undefined = e; for (let d = 0; c && d < 8; d++) { out.push(c.sel); c = c.p >= 0 ? snap.elements[c.p] : undefined; } return out.join(" "); })();
    if (THIRD_PARTY.test(g.selector) || g.otherSelectors.some((s) => THIRD_PARTY.test(s)) || THIRD_PARTY.test(ancestors)) { third++; continue; }
    if (emb.indices.has(e.i)) { embN++; continue; }
    if (!g.visible && !/^(tooltip|accordion)$/.test(rt)) { skipped.add(`${g.type} (hidden)`); continue; }
    const st = snap.styles[e.s]!;
    const n = (counters.get(rt) ?? 0) + 1; counters.set(rt, n);
    const hs = [...new Set(heights.get(rt)!)].sort((a, b) => a - b);
    const variant = hs.length > 1 ? (g.dimensions.heightPx === hs[0] ? "small" : g.dimensions.heightPx === hs[hs.length - 1] ? "large" : "default") : "default";
    const ix = inp.interactions?.results.find((r) => r.componentId === g.id);
    const css = g.style;
    const disabledEl = snap.elements.find((x) => x.tag === e.tag && "disabled" in x.attrs);
    const hoverRule = snap.stateRules.filter((r) => r.state === "hover" && g.selector.split(".").slice(1).some((c) => c && r.selector.includes(`.${c}`))).slice(0, 1)[0];
    const hover = ix?.hover && Object.keys(ix.hover.changes).length ? ix.hover : hoverRule ? { source: "css-rule" as const, changes: Object.fromEntries(Object.entries(hoverRule.declarations).slice(0, 6).map(([k, v]) => [k, { from: "(default)", to: v }])) } : null;
    const focus = (ix?.focusVisible ?? ix?.focus) && Object.keys((ix?.focusVisible ?? ix?.focus)!.changes).length ? (ix!.focusVisible ?? ix!.focus)! : null;
    const active = ix?.active ?? null;
    const typo = e.t || (kids.get(e.i) ?? []).some((k) => k.t) ? { family: clean(css.fontFamily.split(",")[0]?.replace(/["']/g, ""), "inherit"), sizePx: px(css.fontSize), weight: parseInt(css.fontWeight, 10) || 400, lineHeight: css.lineHeight, letterSpacing: css.letterSpacing, textTransform: css.textTransform } : null;
    const icon = iconInfo(snap, e, kids, st);
    const parent = e.p >= 0 ? snap.elements[e.p]! : null;
    const parentSt = parent ? snap.styles[parent.i === e.p ? parent.s : 0]! : null;
    const widthMode = parent && e.rect[2] >= parent.rect[2] * 0.97 ? "fill" : /^(inline|inline-flex|inline-block)$/.test(st.display ?? "") || st.width === "auto" ? "hug" : "fixed";
    const m = mobMap?.get(mobKey(e));
    const responsive: string[] = [];
    if (m && inp.mobile) { const ms = inp.mobile.styles[m.s]!; if (!m.visible) responsive.push("hidden on mobile"); else { if (Math.abs(m.rect[3] - e.rect[3]) >= 4) responsive.push(`height ${Math.round(e.rect[3])}px → ${Math.round(m.rect[3])}px on mobile`); if (px(ms["font-size"]) !== px(st["font-size"])) responsive.push(`font-size ${px(st["font-size"])}px → ${px(ms["font-size"])}px on mobile`); if (m.rect[2] >= inp.mobile.viewport.width * 0.9 && e.rect[2] < snap.viewport.width * 0.5) responsive.push("becomes full-width on mobile"); if (ms.padding !== st.padding && px(ms["padding-left"]) !== px(st["padding-left"])) responsive.push(`horizontal padding ${px(st["padding-left"])}px → ${px(ms["padding-left"])}px on mobile`); } }
    const tk: Record<string, string> = {};
    const tb = tokenFor(inp.tokens ?? null, hexish(css.background), /^color\./); if (tb && css.background !== "rgba(0, 0, 0, 0)") tk.background = tb;
    const tf = tokenFor(inp.tokens ?? null, hexish(css.color), /^color\./); if (tf) tk.foreground = tf;
    const tr = tokenFor(inp.tokens ?? null, css.borderRadius, /^radius\./); if (tr) tk.radius = tr;
    const ts = css.boxShadow !== "none" ? tokenFor(inp.tokens ?? null, css.boxShadow, /^shadow\./) : null; if (ts) tk.shadow = ts;
    const cls = `${rt}${variant !== "default" ? `-${variant}` : ""}`;
    const bgv = tk.background ? `var(--${tk.background.replace(/\./g, "-")}, ${css.background})` : css.background;
    const fgv = tk.foreground ? `var(--${tk.foreground.replace(/\./g, "-")}, ${css.color})` : css.color;
    const block = (sel: string, d: Record<string, string>) => `${sel} {\n${Object.entries(d).map(([k, v]) => `  ${k}: ${v};`).join("\n")}\n}`;
    const base: Record<string, string> = { display: clean(st.display, "block"), ...(st["flex-direction"] && /flex/.test(st.display ?? "") ? { "flex-direction": st["flex-direction"]! } : {}), ...(/flex|grid/.test(st.display ?? "") ? { "align-items": clean(st["align-items"], "normal"), "justify-content": clean(st["justify-content"], "normal") } : {}), ...(px(st["column-gap"]) ? { gap: `${px(st["column-gap"])}px` } : {}), padding: clean(css.padding), ...(g.dimensions.heightPx && /button|input|select|badge|cta/.test(rt) ? { height: `${Math.round(g.dimensions.heightPx)}px` } : {}), background: clean(bgv), color: clean(fgv), border: clean(css.border), "border-radius": clean(css.borderRadius), ...(css.boxShadow !== "none" ? { "box-shadow": clean(css.boxShadow) } : {}), ...(typo ? { font: `${typo.weight} ${typo.sizePx}px/${typo.lineHeight === "normal" ? "normal" : typo.lineHeight} ${clean(css.fontFamily, "inherit")}`, ...(typo.letterSpacing !== "normal" ? { "letter-spacing": typo.letterSpacing } : {}), ...(typo.textTransform !== "none" ? { "text-transform": typo.textTransform } : {}) } : {}), ...(css.transition !== "none" ? { transition: clean(css.transition) } : {}) };
    const cssText = [block(`.${cls}`, Object.fromEntries(Object.entries(base).filter(([, v]) => v && v !== "normal"))),
      hover ? block(`.${cls}:hover`, Object.fromEntries(Object.entries(hover.changes).filter(([k, v]) => /^[a-z-]+$/.test(k) && isSafeCssValue(v.to)).map(([k, v]) => [k, v.to]))) : "",
      focus ? block(`.${cls}:focus-visible`, Object.fromEntries(Object.entries(focus.changes).filter(([k, v]) => /^[a-z-]+$/.test(k) && isSafeCssValue(v.to)).map(([k, v]) => [k, v.to]))) : ""].filter(Boolean).join("\n\n");
    const anatomy = ["container", ...(icon ? [icon.position === "only" ? "icon (sole content)" : `icon (${icon.position})`] : []), ...(typo ? ["label"] : []), ...((kids.get(e.i) ?? []).some((k) => k.visible && /^h[1-6]$/.test(k.tag)) ? ["heading"] : []), ...((kids.get(e.i) ?? []).some((k) => k.visible && k.tag === "p") ? ["body text"] : []), ...((kids.get(e.i) ?? []).some((k) => k.visible && k.tag === "img") ? ["image"] : [])];
    recipes.push({
      id: `${cls}-${n}`, type: rt, variant, instances: g.count, provenance: g.provenance, confidence: g.confidence, signals: g.signals.slice(0, 4), anatomy,
      layout: { display: clean(st.display, "block"), direction: /flex/.test(st.display ?? "") ? st["flex-direction"] ?? null : null, align: /flex|grid/.test(st.display ?? "") ? st["align-items"] ?? null : null, justify: /flex|grid/.test(st.display ?? "") ? st["justify-content"] ?? null : null, gapPx: px(st["column-gap"]) || null, parent: parentSt ? `${clean(parentSt.display, "block")}${/flex/.test(parentSt.display ?? "") ? ` ${parentSt["flex-direction"] ?? ""}` : ""}`.trim() : "root" },
      size: { widthPx: Math.round(g.dimensions.widthPx), heightPx: Math.round(g.dimensions.heightPx), minHeight: st["min-height"] && st["min-height"] !== "0px" && st["min-height"] !== "auto" ? st["min-height"] : null, widthMode },
      padding: clean(css.padding), background: clean(css.background), foreground: clean(css.color), typography: typo, border: clean(css.border), radius: clean(css.borderRadius), shadow: clean(css.boxShadow),
      icon, states: { hover, focus, active, disabled: disabledEl ? Object.fromEntries(["opacity", "background-color", "color", "cursor"].map((k) => [k, snap.styles[disabledEl.s]![k] ?? ""]).filter(([, v]) => v)) : null },
      transition: css.transition !== "none" ? css.transition : null, responsive, tokens: tk,
      measurements: { selector: g.selector, rawStyle: Object.fromEntries(Object.entries(st).filter(([k]) => /^(padding|border-top|border-top-left-radius|font|background-color|color|box-shadow|height|width|display|column-gap|line-height|letter-spacing)/.test(k)).slice(0, 24).map(([k, v]) => [k, clean(v)])) },
      css: cssText,
    });
  }
  // header / footer recipes from the composition engine (semantic structure, not a single element)
  const h = inp.composition?.header;
  if (h?.present) {
    const hdr = snap.elements.find((x) => x.sel === h.selector && x.visible);
    const hs = hdr ? snap.styles[hdr.s]! : null;
    const hcss = [`.header {`, `  position: ${h.position ?? "static"};`, `  height: ${h.heightPx}px;`, `  display: flex; align-items: center; justify-content: space-between;`, `  padding: 0 ${Math.max(0, Math.round(((snap.viewport.width - (h.containerWidthPx ?? snap.viewport.width)) / 2)))}px;`, `  background: ${h.background?.transparent ? "transparent" : clean(h.background?.css)};`, ...(h.borderBottom ? [`  border-bottom: ${clean(h.borderBottom)};`] : []), ...(h.backdropFilter ? [`  backdrop-filter: ${clean(h.backdropFilter)};`] : []), `}`].join("\n");
    recipes.push({ id: "header-1", type: "header", variant: "default", instances: 1, provenance: "observed", confidence: 0.85, signals: h.evidence, anatomy: ["container", ...(h.logo ? [`logo (${h.logo.placement})`] : []), ...(h.navigation ? [`navigation (${h.navigation.placement}, ${h.navigation.itemCount} links)`] : []), ...(h.cta ? [`action button (${h.cta.placement})`] : [])],
      layout: { display: "flex", direction: "row", align: "center", justify: "space-between", gapPx: null, parent: "root" }, size: { widthPx: Math.round(hdr?.rect[2] ?? snap.viewport.width), heightPx: Math.round(h.heightPx ?? 0), minHeight: null, widthMode: "fill" }, padding: "0", background: h.background?.css ?? "transparent", foreground: "inherit", typography: null, border: h.borderBottom ?? "none", radius: hs?.["border-top-left-radius"] ?? "0px", shadow: hs?.["box-shadow"] ?? "none", icon: null,
      states: { hover: null, focus: null, active: null, disabled: null }, transition: null, responsive: h.mobile.analysed ? [`${h.mobile.navLinksVisible ?? "?"} nav link(s) visible on the narrow viewport; menu button ${h.mobile.menuButtonVisible ? "present" : "not detected"}; menu contents unknown`] : [], tokens: {}, measurements: { selector: h.selector ?? "", rawStyle: {} }, css: hcss });
    if (h.navigation) {
      const n = h.navigation;
      recipes.push({ id: "navigation-link-1", type: "navigation-link", variant: "default", instances: n.itemCount, provenance: "observed", confidence: 0.75, signals: [`${n.itemCount} links in one row`], anatomy: ["label"], layout: { display: "inline", direction: null, align: null, justify: null, gapPx: n.itemGapPx, parent: "flex row" }, size: { widthPx: 0, heightPx: 0, minHeight: null, widthMode: "hug" }, padding: "0", background: "transparent", foreground: n.color ?? "inherit", typography: { family: "inherit", sizePx: n.fontSizePx ?? 14, weight: n.fontWeight ?? 400, lineHeight: "normal", letterSpacing: "normal", textTransform: "none" }, border: "none", radius: "0", shadow: "none", icon: null,
        states: { hover: null, focus: null, active: null, disabled: null }, transition: null, responsive: [], tokens: {}, measurements: { selector: "header a", rawStyle: {} }, css: `.nav-link {\n  color: ${clean(n.color ?? "inherit")};\n  font: ${n.fontWeight ?? 400} ${n.fontSizePx ?? 14}px/normal inherit;\n  margin-right: ${n.itemGapPx ?? 0}px; /* measured gap between items */\n}` });
    }
  }
  const foot = secs.find((s) => s.type === "footer");
  if (foot) recipes.push({ id: "footer-1", type: "footer", variant: "default", instances: 1, provenance: "observed", confidence: 0.8, signals: foot.evidence, anatomy: ["container", `${foot.grid.columns}-column link grid`], layout: { display: foot.grid.kind === "grid" ? "grid" : "flex", direction: null, align: null, justify: null, gapPx: foot.grid.gapPx, parent: "root" }, size: { widthPx: Math.round(foot.rect.width), heightPx: Math.round(foot.rect.height), minHeight: null, widthMode: "fill" }, padding: `${Math.round(foot.paddingTopPx)}px ${Math.round(foot.paddingXPx)}px ${Math.round(foot.paddingBottomPx)}px`, background: foot.background.css, foreground: "inherit", typography: null, border: "none", radius: "0", shadow: "none", icon: null,
    states: { hover: null, focus: null, active: null, disabled: null }, transition: null, responsive: foot.responsive, tokens: {}, measurements: { selector: foot.selector, rawStyle: {} }, css: `.footer {\n  background: ${clean(foot.background.css)};\n  padding: ${Math.round(foot.paddingTopPx)}px 0 ${Math.round(foot.paddingBottomPx)}px;\n  display: ${foot.grid.kind === "grid" ? "grid" : "flex"};\n  ${foot.grid.kind === "grid" ? `grid-template-columns: repeat(${foot.grid.columns}, 1fr);\n  ` : ""}${foot.grid.gapPx ? `gap: ${foot.grid.gapPx}px;\n` : ""}}` });
  return { schemaVersion: 2, recipes, excluded: { thirdParty: third + (components.thirdPartyExcluded ?? 0), embedded: embN, notRecipeWorthy: [...skipped].slice(0, 10) }, notes: ["Recipes are measured specifications; recreate the look, never the source markup or scripts.", "Interaction states are only present when observed live or found in stylesheet rules; active states come from CSS text only."] };
}
