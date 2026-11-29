import type { RawElement, RawSnapshot } from "@/engines/dom/types";
import { isLinkButton } from "@/engines/components/button-heuristic";
import { parseColor, fmtRgb, toHex } from "@/engines/colors/parse";
import { indexSnap } from "./sections";
import type { HeaderAnalysis } from "./types";

const px = (v: string | undefined) => parseFloat(v ?? "") || 0;
const r1 = (n: number) => Math.round(n * 10) / 10;
const place = (cx: number, l: number, r: number): "left" | "center" | "right" => { const t = (cx - l) / Math.max(r - l, 1); return t < 0.34 ? "left" : t > 0.66 ? "right" : "center"; };
const css = (c: string | undefined) => { const p = parseColor(c ?? ""); return p ? (p.a < 0.999 ? fmtRgb(p) : toHex(p)) : "transparent"; };

/** Finds the header (semantic or a fixed/sticky bar at the very top) and measures it. Nothing is clicked; menu contents stay `unknown`. */
export function analyzeHeader(snap: RawSnapshot, mobile?: RawSnapshot | null): HeaderAnalysis {
  const ix = indexSnap(snap);
  const vw = snap.viewport.width;
  const els = snap.elements.filter((e) => e.visible);
  const cand = els.find((e) => e.tag === "header" && e.depth <= 4 && e.rect[1] < 200) ?? els.find((e) => e.attrs.role === "banner" && e.rect[1] < 200)
    ?? els.find((e) => e.depth <= 5 && e.rect[1] < 24 && e.rect[2] >= vw * 0.5 && e.rect[3] >= 40 && e.rect[3] <= 160 && /fixed|sticky/.test(snap.styles[e.s]!.position ?? ""))
    ?? els.find((e) => e.landmark === "nav" && e.tag === "nav" && e.rect[1] < 120);
  const emptyMobile = { analysed: !!mobile, navLinksVisible: null as number | null, menuButtonVisible: null as boolean | null, headerHeightPx: null as number | null, menuContent: "unknown" as const };
  if (!cand) return { present: false, selector: null, heightPx: null, position: null, containerWidthPx: null, fullWidthBackground: null, background: null, borderBottom: null, backdropFilter: null, logo: null, navigation: null, cta: null, mobile: emptyMobile, evidence: ["no <header>, banner role or fixed top bar found"], provenance: "unknown" };
  const st = snap.styles[cand.s]!;
  const sub: RawElement[] = []; const stack = [cand.i];
  while (stack.length) { const i = stack.pop()!; const e = snap.elements[i]!; if (e.visible) sub.push(e); for (const k of ix.kids.get(i) ?? []) stack.push(k.i); }
  const content = sub.filter((e) => e.i !== cand.i && (e.t || /^(img|svg|button|a|input)$/.test(e.tag)) && e.rect[2] < cand.rect[2] * 0.985);
  const left = Math.min(...content.map((e) => e.rect[0])), right = Math.max(...content.map((e) => e.rect[0] + e.rect[2]));
  const cL = isFinite(left) ? left : cand.rect[0], cR = isFinite(right) ? right : cand.rect[0] + cand.rect[2];
  // logo: first svg/img (or element named logo) in the left part
  const logoMark = sub.filter((e) => /^(img|svg)$/.test(e.tag) || /logo|brand/i.test(e.sel)).sort((a, b) => a.rect[0] - b.rect[0])[0];
  // navigation: links (not link-buttons) grouped in one row
  const btnEls = sub.filter((e) => (e.tag === "button" && e.t) || isLinkButton(e, snap.styles[e.s]!) || /\b(btn|button|cta)\b/i.test(e.sel) && e.t);
  const btnSet = new Set(btnEls.map((e) => e.i));
  // wordmark fallback: the leftmost non-link text element (a logo made of text)
  const wordmark = logoMark ? undefined : sub.filter((e) => e.t && e.tag !== "a" && e.tag !== "button" && e.i !== cand.i).sort((a, b) => a.rect[0] - b.rect[0])[0];
  const logo = logoMark ?? wordmark;
  const links = sub.filter((e) => e.tag === "a" && e.t && !btnSet.has(e.i) && e.rect[2] < 260).sort((a, b) => a.rect[0] - b.rect[0]);
  const row = links.filter((l) => Math.abs(l.rect[1] - (links[0]?.rect[1] ?? 0)) < 30);
  const navL = row.length ? Math.min(...row.map((l) => l.rect[0])) : 0, navR = row.length ? Math.max(...row.map((l) => l.rect[0] + l.rect[2])) : 0;
  const gaps = row.slice(1).map((l, i) => l.rect[0] - (row[i]!.rect[0] + row[i]!.rect[2])).filter((g) => g >= 0);
  const med = gaps.length ? [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)]! : null;
  const ns = row[0] ? snap.styles[row[0].s]! : null;
  const ctas = btnEls.filter((e) => e.rect[0] > cL).sort((a, b) => b.rect[0] - a.rect[0]);
  const bb = px(st["border-bottom-width"]) > 0 && st["border-bottom-style"] !== "none" ? `${st["border-bottom-width"]} ${st["border-bottom-style"]} ${css(st["border-bottom-color"] ?? st["border-top-color"])}` : null;
  const bg = parseColor(st["background-color"] ?? "");
  const bf = st["backdrop-filter"] && st["backdrop-filter"] !== "none" ? st["backdrop-filter"] : null;
  // mobile (narrow viewport): are nav links still visible? is there a menu/hamburger button? Never clicked → menu content unknown.
  let mobileInfo = emptyMobile;
  if (mobile) {
    const mh = mobile.elements.find((e) => e.visible && (e.tag === "header" || e.attrs.role === "banner") && e.rect[1] < 200) ?? mobile.elements.find((e) => e.visible && e.rect[1] < 24 && /fixed|sticky/.test(mobile.styles[e.s]!.position ?? "") && e.rect[2] >= mobile.viewport.width * 0.5);
    const mIx = indexSnap(mobile);
    const inside = (e: RawElement) => !!mh && e.rect[1] >= mh.rect[1] - 2 && e.rect[1] < mh.rect[1] + mh.rect[3] + 2;
    const mNav = mobile.elements.filter((e) => e.visible && e.tag === "a" && e.t && inside(e) && !isLinkButton(e, mobile.styles[e.s]!)).length;
    const menuBtn = mobile.elements.some((e) => e.visible && inside(e) && (e.tag === "button" || e.attrs.role === "button") && (/menu|burger|hamburger|nav|toggle/i.test(`${e.sel} ${e.attrs["aria-label"] ?? ""}`) || (e.t === "" && e.hasSvg && e.rect[2] <= 56 && e.rect[0] > mobile.viewport.width * 0.6)));
    void mIx;
    mobileInfo = { analysed: true, navLinksVisible: mNav, menuButtonVisible: menuBtn, headerHeightPx: mh ? r1(mh.rect[3]) : null, menuContent: "unknown" };
  }
  return {
    present: true, selector: cand.sel, heightPx: r1(cand.rect[3]), position: st.position ?? null, containerWidthPx: r1(cR - cL), fullWidthBackground: cand.rect[2] >= vw * 0.97,
    background: { css: css(st["background-color"]), transparent: !bg || bg.a < 0.05 }, borderBottom: bb, backdropFilter: bf,
    logo: logo ? { placement: place(logo.rect[0] + logo.rect[2] / 2, cL, cR), widthPx: r1(logo.rect[2]) } : null,
    navigation: row.length >= 2 ? { placement: place((navL + navR) / 2, cL, cR), itemCount: row.length, itemGapPx: med === null ? null : r1(med), fontSizePx: ns ? px(ns["font-size"]) : null, fontWeight: ns ? parseInt(ns["font-weight"] ?? "400", 10) : null, color: ns ? css(ns.color) : null } : null,
    cta: ctas[0] ? { placement: place(ctas[0].rect[0] + ctas[0].rect[2] / 2, cL, cR), text: ctas[0].t, count: ctas.length } : null,
    mobile: mobileInfo,
    evidence: [cand.tag === "header" ? "<header> element" : "fixed/sticky bar at the top", `${row.length} navigation link(s)`, ctas.length ? `${ctas.length} action button(s)` : "no action buttons"],
    provenance: "observed",
  };
}
