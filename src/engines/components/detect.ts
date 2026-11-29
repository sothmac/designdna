import { z } from "zod";
import type { RawElement, RawSnapshot, StyleMap } from "@/engines/dom/types";
import { parseColor, toHex, contrastRatio } from "@/engines/colors/parse";
import { ProvenanceSchema } from "@/schemas/common";
import { isLinkButton } from "./button-heuristic";

export const ComponentTypeSchema = z.enum([
  "primary-button", "secondary-button", "ghost-button", "icon-button", "text-link", "card", "input", "textarea", "select", "checkbox", "radio", "toggle",
  "badge", "tag", "navigation", "header", "footer", "sidebar", "hero-section", "dropdown", "modal", "accordion", "tabs", "table", "list", "avatar",
  "divider", "tooltip", "alert", "search-field", "pagination",
]);
export type ComponentType = z.infer<typeof ComponentTypeSchema>;

export const ComponentGroupSchema = z.object({
  id: z.string(),
  type: ComponentTypeSchema,
  count: z.number(),
  visible: z.boolean(),
  /** index of the representative element in the snapshot */
  representative: z.number(),
  selector: z.string(),
  otherSelectors: z.array(z.string()),
  rect: z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() }),
  style: z.object({
    background: z.string(), color: z.string(), padding: z.string(), gap: z.string(), border: z.string(), borderRadius: z.string(), boxShadow: z.string(),
    fontFamily: z.string(), fontSize: z.string(), fontWeight: z.string(), lineHeight: z.string(), letterSpacing: z.string(), textTransform: z.string(),
    width: z.string(), height: z.string(), display: z.string(), cursor: z.string(), transition: z.string(),
  }),
  dimensions: z.object({ widthPx: z.number(), heightPx: z.number() }),
  iconUsage: z.boolean(),
  text: z.string(),
  signals: z.array(z.string()),
  confidence: z.number(),
  provenance: ProvenanceSchema,
  /** element indices of every instance in the group (capped), so other engines can locate all of them */
  members: z.array(z.number()).default([]),
  /** filled in by the pipeline when a crop is saved */
  screenshot: z.string().nullable(),
});
export type ComponentGroup = z.infer<typeof ComponentGroupSchema>;
export const ComponentAnalysisSchema = z.object({ groups: z.array(ComponentGroupSchema), totals: z.record(z.string(), z.number()), notDetected: z.array(ComponentTypeSchema), thirdPartyExcluded: z.number().default(0) });
export type ComponentAnalysis = z.infer<typeof ComponentAnalysisSchema>;

const px = (v: string | undefined) => parseFloat(v ?? "") || 0;
const BTN_CLASS = /(^|[.\-_])(btn|button|cta)([.\-_]|$)/i;
const CLASS_HINTS: [ComponentType, RegExp][] = [
  ["badge", /(^|[.\-_])(badge|chip|pill)([.\-_]|$)/i], ["tag", /(^|[.\-_])tag([.\-_]|$)/i], ["alert", /(^|[.\-_])(alert|banner|toast|notice|callout)([.\-_]|$)/i],
  ["card", /(^|[.\-_])card([.\-_]|$)/i], ["avatar", /(^|[.\-_])avatar([.\-_]|$)/i], ["hero-section", /(^|[.\-_])hero([.\-_]|$)/i],
  ["pagination", /(^|[.\-_])pagination([.\-_]|$)/i], ["tooltip", /(^|[.\-_])tooltip([.\-_]|$)/i], ["modal", /(^|[.\-_])(modal|dialog)([.\-_]|$)/i], ["dropdown", /(^|[.\-_])(dropdown|menu|popover)([.\-_]|$)/i],
];

const ms = (v: string) => { const n = parseFloat(v); return /ms$/.test(v.trim()) ? n : n * 1000; };
/** `background-color 150ms ease, box-shadow 150ms ease` — properties paired with their own duration/easing, in ms. */
function transitionOf(st: StyleMap): string {
  const split = (v: string | undefined) => (v ?? "").split(/,(?![^(]*\))/).map((x) => x.trim()).filter(Boolean);
  const props = split(st["transition-property"]), dur = split(st["transition-duration"]), ease = split(st["transition-timing-function"]), del = split(st["transition-delay"]);
  const parts = props.map((p, i) => ({ p, d: ms(dur[i % Math.max(dur.length, 1)] ?? "0s"), e: ease[i % Math.max(ease.length, 1)] ?? "ease", dl: ms(del[i % Math.max(del.length, 1)] ?? "0s") })).filter((x) => x.d > 0);
  return parts.length ? parts.map((x) => `${x.p} ${+x.d.toFixed(0)}ms ${x.e}${x.dl ? ` ${+x.dl.toFixed(0)}ms` : ""}`).join(", ") : "none";
}

function styleSummary(st: StyleMap) {
  const border = ["top", "right", "bottom", "left"].map((s) => (px(st[`border-${s}-width`]) > 0 && st[`border-${s}-style`] !== "none" ? `${st[`border-${s}-width`]} ${st[`border-${s}-style`]} ${st[`border-${s}-color`]}` : "none"));
  const same = border.every((b) => b === border[0]);
  const pad = [st["padding-top"], st["padding-right"], st["padding-bottom"], st["padding-left"]] as string[];
  const rad = [st["border-top-left-radius"], st["border-top-right-radius"], st["border-bottom-right-radius"], st["border-bottom-left-radius"]] as string[];
  return {
    background: st["background-color"] ?? "", color: st.color ?? "", padding: pad.join(" "), gap: st["column-gap"] === "normal" ? "0px" : (st["column-gap"] ?? "0px"),
    border: same ? border[0]! : border.join(" / "), borderRadius: rad.every((r) => r === rad[0]) ? rad[0]! : rad.join(" "), boxShadow: st["box-shadow"] ?? "none",
    fontFamily: st["font-family"] ?? "", fontSize: st["font-size"] ?? "", fontWeight: st["font-weight"] ?? "", lineHeight: st["line-height"] ?? "", letterSpacing: st["letter-spacing"] ?? "",
    textTransform: st["text-transform"] ?? "none", width: st.width ?? "", height: st.height ?? "", display: st.display ?? "", cursor: st.cursor ?? "",
    transition: transitionOf(st),
  };
}

/** Widgets from other vendors (CAPTCHA, consent banners, analytics, chat) are not part of the site's design language. */
export const THIRD_PARTY_RE = /(recaptcha|grecaptcha|analytics|gtm|google-?tag|tracking|pixel|cookie|consent|onetrust|hotjar|intercom|drift|crisp|hubspot|zendesk|livechat|optanon|truste)/i;

export function detectComponents(snap: RawSnapshot): ComponentAnalysis {
  const tpCache = new Map<number, boolean>();
  const isThirdParty = (e: RawElement): boolean => { const c = tpCache.get(e.i); if (c !== undefined) return c; const v = THIRD_PARTY_RE.test(e.sel) || (e.p >= 0 && isThirdParty(snap.elements[e.p]!)); tpCache.set(e.i, v); return v; };
  let thirdPartyExcluded = 0;
  const kids = new Map<number, RawElement[]>();
  for (const e of snap.elements) if (e.p >= 0) (kids.get(e.p) ?? kids.set(e.p, []).get(e.p)!).push(e);
  const pageBg = (() => { const b = snap.elements.find((e) => e.tag === "body"); const c = b && parseColor(snap.styles[b.s]!["background-color"] ?? ""); return c && c.a > 0 ? c : parseColor("#ffffff")!; })();
  const vw = snap.viewport.width, vh = snap.viewport.height;
  type Hit = { el: RawElement; type: ComponentType; conf: number; signals: string[] };
  const hits: Hit[] = [];
  const hit = (el: RawElement, type: ComponentType, conf: number, ...signals: string[]) => hits.push({ el, type, conf, signals });
  const hasBg = (st: StyleMap) => (parseColor(st["background-color"] ?? "")?.a ?? 0) > 0.3;
  const borderW = (st: StyleMap) => Math.max(px(st["border-top-width"]), px(st["border-bottom-width"]), px(st["border-left-width"]));
  const filled: { el: RawElement; c: ReturnType<typeof parseColor> }[] = [];

  // ---- buttons first so we can rank them by prominence ----
  const buttons: RawElement[] = [];
  for (const e of snap.elements) {
    if (isThirdParty(e)) continue;
    const st = snap.styles[e.s]!;
    const isBtn = e.tag === "button" || e.attrs.role === "button" || (e.tag === "input" && /^(submit|button|reset)$/.test(e.attrs.type ?? "")) ||
      (e.tag === "a" && BTN_CLASS.test(e.sel) && (hasBg(st) || borderW(st) > 0)) || isLinkButton(e, st);
    const inTab = e.attrs.role === "tab" || e.attrs["aria-expanded"] !== undefined && e.tag === "button" && false;
    if (isBtn && !inTab && e.attrs["aria-haspopup"] === undefined) buttons.push(e);
  }
  for (const e of buttons) {
    const st = snap.styles[e.s]!;
    const bg = parseColor(st["background-color"] ?? "");
    const [, , w, h] = e.rect;
    const sq = Math.abs(w - h) < Math.max(4, h * 0.2) && w <= 64;
    if ((sq || (!e.t && (e.hasSvg || e.attrs["aria-label"]))) && w <= 72) { hit(e, "icon-button", 0.7, !e.t ? "no text label" : "square", e.hasSvg ? "contains <svg>" : "no svg"); continue; }
    if (bg && bg.a > 0.5) filled.push({ el: e, c: bg });
  }
  // prominence: chromatic / highest-contrast-to-page fill = primary, other fills = secondary
  // Chroma differences below 0.02 are numeric noise between neutrals (a white and a near-black fill are both "neutral"); only then does contrast against the page decide.
  const fillSorted = [...filled].sort((a, b) => { const dc = b.c!.oklch.C - a.c!.oklch.C; return Math.abs(dc) > 0.02 ? dc : contrastRatio(b.c!, pageBg) - contrastRatio(a.c!, pageBg); });
  const primaryKey = fillSorted[0]?.c ? toHex(fillSorted[0].c) : null;
  for (const e of buttons) {
    if (hits.some((h) => h.el === e)) continue;
    const st = snap.styles[e.s]!;
    const bg = parseColor(st["background-color"] ?? "");
    const bordered = borderW(st) > 0 && st["border-top-style"] !== "none" && (parseColor(st["border-top-color"] ?? "")?.a ?? 0) > 0.05;
    if (bg && bg.a > 0.5) {
      const sameAsPage = contrastRatio(bg, pageBg) < 1.08;
      if (!sameAsPage && primaryKey && toHex(bg) === primaryKey) hit(e, "primary-button", 0.8, "filled with the most prominent fill colour");
      else if (sameAsPage && bordered) hit(e, "secondary-button", 0.7, "page-coloured fill with visible border (outline style)");
      else hit(e, "secondary-button", 0.65, "filled, but not the most prominent fill colour");
    } else if (bordered) hit(e, "secondary-button", 0.7, "transparent fill with visible border");
    else hit(e, "ghost-button", 0.7, "no fill and no border");
  }

  const seenCards = new Set<number>();
  for (const e of snap.elements) {
    if (isThirdParty(e)) { if (/^(button|input|a|select|textarea)$/.test(e.tag)) thirdPartyExcluded++; continue; }
    const st = snap.styles[e.s]!;
    const tag = e.tag, role = e.attrs.role;
    const [x, y, w, h] = e.rect;
    const classHint = CLASS_HINTS.find(([, re]) => re.test(e.sel));
    // form controls
    if (tag === "textarea") hit(e, "textarea", 0.95, "<textarea>");
    else if (tag === "select") hit(e, "select", 0.95, "<select>");
    else if (tag === "input") {
      const t = e.attrs.type ?? "text";
      if (e.rect[3] < 20 && !/^(checkbox|radio)$/.test(t)) continue; // hidden/honeypot inputs
      if (t === "checkbox") hit(e, /switch|toggle/i.test(e.sel) || role === "switch" ? "toggle" : "checkbox", 0.9, "<input type=checkbox>");
      else if (t === "radio") hit(e, "radio", 0.95, "<input type=radio>");
      else if (t === "search" || /search/i.test(e.attrs.placeholder ?? "") || /search/i.test(e.attrs["aria-label"] ?? "") || /search/i.test(e.sel)) hit(e, "search-field", 0.85, "search semantics");
      else if (!/^(submit|button|reset|hidden|image|file|range|color)$/.test(t)) hit(e, "input", 0.95, `<input type=${t}>`);
    }
    if (role === "switch") hit(e, "toggle", 0.9, "role=switch");
    if (role === "tablist") hit(e, "tabs", 0.95, "role=tablist");
    if (role === "dialog" || role === "alertdialog" || e.attrs["aria-modal"] === "true" || tag === "dialog") hit(e, "modal", 0.9, "dialog semantics");
    if (role === "tooltip") hit(e, "tooltip", 0.95, "role=tooltip");
    if (role === "alert" || role === "status") hit(e, "alert", 0.85, `role=${role}`);
    if (role === "menu" || role === "listbox") hit(e, "dropdown", 0.9, `role=${role}`);
    if (e.attrs["aria-haspopup"] && tag === "button") hit(e, "dropdown", 0.75, "aria-haspopup trigger");
    if (tag === "details") hit(e, "accordion", 0.9, "<details>");
    else if (tag === "button" && e.attrs["aria-expanded"] !== undefined && e.attrs["aria-haspopup"] === undefined && !buttons.includes(e) === false && /accordion|faq|collapse/i.test(e.sel)) hit(e, "accordion", 0.7, "aria-expanded button with accordion class");
    if (tag === "table" || role === "table" || role === "grid") hit(e, "table", 0.95, "<table>");
    if ((tag === "ul" || tag === "ol") && e.cc >= 3 && e.landmark !== "nav" && e.landmark !== "footer" && e.landmark !== "header") hit(e, "list", 0.7, `${e.cc} items`);
    if (tag === "hr" || role === "separator" || (h <= 2 && w >= 40 && hasBg(st) && !e.t && e.cc === 0)) hit(e, "divider", tag === "hr" ? 0.95 : 0.55, tag === "hr" ? "<hr>" : "thin filled element");
    if (tag === "img" && Math.abs(w - h) < 2 && w <= 128 && (px(st["border-top-left-radius"]) >= w / 2 - 1 || /avatar/i.test(e.sel))) hit(e, "avatar", 0.8, "square image with full radius");
    else if (classHint?.[0] === "avatar") hit(e, "avatar", 0.6, "class name");
    // landmarks
    if (tag === "nav" || role === "navigation") hit(e, /pagination|breadcrumb/i.test(e.attrs["aria-label"] ?? e.sel) ? "pagination" : "navigation", 0.9, "<nav>");
    if (tag === "header" && e.depth <= 3 || role === "banner") hit(e, "header", 0.9, "<header> near page top");
    if (tag === "footer" || role === "contentinfo") hit(e, "footer", 0.9, "<footer>");
    if (tag === "aside" || role === "complementary") hit(e, "sidebar", 0.8, "<aside>");
    // hero: heading + large block in first screens
    if ((tag === "section" || tag === "div" || tag === "header") && y < vh * 0.6 && h >= 280 && w >= vw * 0.5 && e.depth <= 4 && (kids.get(e.i) ?? []).concat(...(kids.get(e.i) ?? []).map((c) => kids.get(c.i) ?? [])).some((c) => c.tag === "h1")) hit(e, "hero-section", 0.7, "contains <h1>, ≥280px tall, starts in first screen");
    else if (classHint?.[0] === "hero-section") hit(e, "hero-section", 0.55, "class name");
    // links
    if (tag === "a" && !buttons.includes(e) && e.t && e.landmark !== "nav" && !hits.some((hh) => hh.el === e)) hit(e, "text-link", 0.8, "<a> with text outside navigation");
    // badges / tags
    if (!["button", "a", "input"].includes(tag) && e.t && e.t.length <= 24 && h <= 34 && h >= 14 && w <= 160 && hasBg(st) && px(st["border-top-left-radius"]) > 0 && e.cc === 0 && px(st["padding-left"]) > 0 && classHint?.[0] !== "alert") hit(e, classHint?.[0] === "tag" ? "tag" : "badge", classHint ? 0.85 : 0.65, "small filled rounded label", ...(classHint ? ["class name"] : []));
    else if (classHint && (classHint[0] === "badge" || classHint[0] === "tag") && !hits.some((hh) => hh.el === e)) hit(e, classHint[0], 0.6, "class name");
    if (classHint && ["alert", "tooltip", "modal", "dropdown", "pagination"].includes(classHint[0]) && !hits.some((hh) => hh.el === e && hh.type === classHint[0])) hit(e, classHint[0], 0.55, "class name");
    // cards: surface with chrome + children, repeated siblings strengthen
    if (!seenCards.has(e.i) && !["button", "a", "input", "li", "tr", "td", "th", "tbody", "thead", "table", "nav", "header", "footer", "aside", "main", "body", "html", "section"].includes(tag) && e.cc >= 1 && w >= 140 && w <= 720 && h >= 80 && e.depth >= 2) {
      const bg = parseColor(st["background-color"] ?? "");
      const visibleSurface = (bg && bg.a > 0.5 && contrastRatio(bg, pageBg) > 1.02) || (borderW(st) > 0 && st["border-top-style"] !== "none") || (st["box-shadow"] && st["box-shadow"] !== "none");
      const hasRadiusOrShadow = px(st["border-top-left-radius"]) > 0 || (st["box-shadow"] ?? "none") !== "none";
      const pad = px(st["padding-left"]) + px(st["padding-top"]);
      const sibs = e.p >= 0 ? (kids.get(e.p) ?? []).filter((s) => s.tag === e.tag && Math.abs(s.rect[2] - w) < 4).length : 1;
      if (visibleSurface && hasRadiusOrShadow && pad >= 16 && (sibs >= 2 || classHint?.[0] === "card")) { hit(e, "card", Math.min(0.9, 0.55 + (sibs >= 2 ? 0.2 : 0) + (classHint?.[0] === "card" ? 0.15 : 0)), `surface with ${px(st["border-top-left-radius"]) > 0 ? "radius" : "shadow"}`, `${sibs} similar sibling(s)`); seenCards.add(e.i); }
    }
  }
  // tabs / accordion / pagination via grouped semantics
  for (const e of snap.elements) if (e.attrs.role === "tab" && !hits.some((h) => h.type === "tabs")) { const par = snap.elements[e.p]; if (par) hit(par, "tabs", 0.7, "children with role=tab"); }

  // ---- dedupe by element (keep highest-confidence per type) then group by style signature ----
  const best = new Map<string, Hit>();
  for (const h of hits) { const k = `${h.el.i}|${h.type}`; const ex = best.get(k); if (!ex || ex.conf < h.conf) best.set(k, h); }
  const groups = new Map<string, { type: ComponentType; members: Hit[] }>();
  for (const h of best.values()) {
    const st = snap.styles[h.el.s]!;
    const sig = [h.type, st["background-color"], st.color, st["padding-top"], st["padding-left"], st["border-top-left-radius"], st["font-size"], st["font-weight"], st["box-shadow"], st["border-top-width"], st["border-top-color"], Math.round(h.el.rect[3] / 4)].join("|");
    const g = groups.get(sig) ?? { type: h.type, members: [] };
    g.members.push(h);
    groups.set(sig, g);
  }
  const out: ComponentGroup[] = [];
  for (const g of groups.values()) {
    const rep = [...g.members].sort((a, b) => Number(b.el.visible) - Number(a.el.visible) || b.conf - a.conf)[0]!;
    const st = snap.styles[rep.el.s]!;
    const sels = [...new Set(g.members.map((m) => m.el.sel))];
    out.push({
      id: "", type: g.type, count: g.members.length, visible: rep.el.visible, representative: rep.el.i, selector: rep.el.sel, otherSelectors: sels.filter((s) => s !== rep.el.sel).slice(0, 4),
      rect: { x: rep.el.rect[0], y: rep.el.rect[1], width: rep.el.rect[2], height: rep.el.rect[3] }, style: styleSummary(st), dimensions: { widthPx: rep.el.rect[2], heightPx: rep.el.rect[3] },
      members: g.members.map((m) => m.el.i).slice(0, 60), iconUsage: rep.el.hasSvg, text: rep.el.t || rep.el.lt || "", signals: rep.signals, confidence: +Math.min(0.95, rep.conf * (rep.el.visible ? 1 : 0.7)).toFixed(2), provenance: rep.conf >= 0.9 ? "observed" : "inferred", screenshot: null,
    });
  }
  out.sort((a, b) => b.count * b.confidence - a.count * a.confidence);
  const seq = new Map<string, number>();
  for (const g of out) { const n = (seq.get(g.type) ?? 0) + 1; seq.set(g.type, n); g.id = `${g.type}-${n}`; }
  const totals: Record<string, number> = {};
  out.forEach((g) => (totals[g.type] = (totals[g.type] ?? 0) + g.count));
  return { thirdPartyExcluded, groups: out.slice(0, 120), totals, notDetected: ComponentTypeSchema.options.filter((t) => !totals[t]) };
}
