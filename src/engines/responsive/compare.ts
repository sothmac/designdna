import { z } from "zod";
import type { RawSnapshot } from "@/engines/dom/types";
import type { ViewportName } from "@/schemas/common";
import { analyzeTypography } from "@/engines/typography/analyze";
import { analyzeSpacing } from "@/engines/spacing/analyze";
import { countTracks } from "@/engines/layout/analyze";

export const ResponsiveAnalysisSchema = z.object({
  /** the narrow viewport is a desktop Chromium window resized to 390px; deviceEmulation is a separate real device profile */
  methodology: z.object({ narrowViewport: z.string(), deviceEmulation: z.string() }).default({ narrowViewport: "desktop Chromium resized to the viewport width", deviceEmulation: "not run" }),
  deviceEmulation: z.lazy(() => DeviceEmulationSchema).nullable().default(null),
  viewports: z.array(z.object({ name: z.string(), width: z.number(), height: z.number(), documentHeight: z.number(), elements: z.number() })),
  fontSizes: z.array(z.object({ role: z.string(), values: z.record(z.string(), z.number().nullable()), changed: z.boolean() })),
  spacing: z.array(z.object({ metric: z.string(), values: z.record(z.string(), z.number().nullable()) })),
  containers: z.array(z.object({ selector: z.string(), widths: z.record(z.string(), z.number().nullable()) })),
  gridColumns: z.array(z.object({ selector: z.string(), columns: z.record(z.string(), z.number().nullable()) })),
  flexDirection: z.array(z.object({ selector: z.string(), values: z.record(z.string(), z.string().nullable()) })),
  navigation: z.object({ visibleLinks: z.record(z.string(), z.number()), menuButtonAppearsAt: z.string().nullable(), summary: z.string() }),
  visibility: z.array(z.object({ selector: z.string(), visible: z.record(z.string(), z.boolean()) })),
  sectionOrder: z.object({ changed: z.boolean(), orders: z.record(z.string(), z.array(z.string())) }),
  componentSizing: z.array(z.object({ kind: z.string(), heightPx: z.record(z.string(), z.number().nullable()) })),
  breakpoints: z.object({
    /** declared in stylesheet @media / @container text */
    source: z.array(z.object({ condition: z.string(), kind: z.enum(["min-width", "max-width", "range", "container", "other"]), valuePx: z.number().nullable() })),
    /** inferred from differences between the sampled viewports — can only bracket, not pinpoint */
    observed: z.array(z.object({ between: z.tuple([z.string(), z.string()]), changes: z.array(z.string()) })),
  }),
});
export const DeviceEmulationSchema = z.object({
  profile: z.string(),
  /** what the browser used as layout width — on a real phone this is 980px unless the page declares a viewport meta */
  layoutViewportWidthPx: z.number(),
  nominalWidthPx: z.number(),
  hasViewportMeta: z.boolean(),
  viewportMeta: z.string().nullable(),
  equivalentToNarrowViewport: z.boolean(),
  differences: z.array(z.string()),
  note: z.string(),
});
export type DeviceEmulation = z.infer<typeof DeviceEmulationSchema>;
export type ResponsiveAnalysis = z.infer<typeof ResponsiveAnalysisSchema>;

const ORDER: ViewportName[] = ["desktop", "laptop", "tablet", "mobile"];
const key = (e: { sel: string; tag: string; idx: number; depth: number }) => `${e.sel}#${e.idx}@${e.depth}`;

export function parseBreakpoints(conds: string[], containers: string[]): ResponsiveAnalysis["breakpoints"]["source"] {
  const out: ResponsiveAnalysis["breakpoints"]["source"] = [];
  const toPx = (n: string, unit: string) => (unit === "px" ? parseFloat(n) : unit === "em" || unit === "rem" ? parseFloat(n) * 16 : null);
  for (const c of conds) {
    const re = /(min|max)-width:\s*(-?\d*\.?\d+)(px|em|rem)/g;
    let m: RegExpExecArray | null, found = false;
    while ((m = re.exec(c))) { found = true; out.push({ condition: c, kind: `${m[1]}-width` as "min-width", valuePx: toPx(m[2]!, m[3]!) }); }
    const range = c.match(/(\d*\.?\d+)(px|em|rem)\s*(<=|<|>=|>)\s*width|width\s*(<=|<|>=|>)\s*(\d*\.?\d+)(px|em|rem)/);
    if (!found && range) { found = true; out.push({ condition: c, kind: "range", valuePx: range[1] ? toPx(range[1], range[2]!) : toPx(range[5]!, range[6]!) }); }
    if (!found) out.push({ condition: c, kind: "other", valuePx: null });
  }
  for (const c of containers) out.push({ condition: c, kind: "container", valuePx: toPx(c.match(/(\d*\.?\d+)(px|em|rem)/)?.[1] ?? "", c.match(/(\d*\.?\d+)(px|em|rem)/)?.[2] ?? "") });
  return out.filter((b, i, a) => a.findIndex((x) => x.condition === b.condition && x.kind === b.kind && x.valuePx === b.valuePx) === i).sort((a, b) => (a.valuePx ?? 1e9) - (b.valuePx ?? 1e9));
}

export function compareResponsive(snaps: Partial<Record<ViewportName, RawSnapshot>>): ResponsiveAnalysis {
  const names = ORDER.filter((n) => snaps[n]);
  const get = (n: ViewportName) => snaps[n]!;
  const rec = <T>(fn: (n: ViewportName) => T) => Object.fromEntries(names.map((n) => [n, fn(n)])) as Record<string, T>;
  const typo = rec((n) => analyzeTypography(get(n)));
  const sp = rec((n) => analyzeSpacing(get(n)));

  const fontSizes = ["hero-heading", "h1", "h2", "h3", "body", "button", "navigation"].map((role) => {
    const values = rec((n) => typo[n]!.roles.find((r) => r.role === role)?.style?.fontSizePx ?? null);
    const vs = Object.values(values).filter((v): v is number => v !== null);
    return { role, values, changed: new Set(vs).size > 1 };
  }).filter((r) => Object.values(r.values).some((v) => v !== null));

  // match elements across viewports
  const maps = rec((n) => new Map(get(n).elements.map((e) => [key(e), e] as const)));
  const base = names[0]!;
  const baseEls = get(base).elements.filter((e) => e.visible);
  const containers: ResponsiveAnalysis["containers"] = [], gridColumns: ResponsiveAnalysis["gridColumns"] = [], flexDirection: ResponsiveAnalysis["flexDirection"] = [], visibility: ResponsiveAnalysis["visibility"] = [];
  const seenSel = new Set<string>();
  for (const e of get(base).elements) {
    const k = key(e);
    const per = (fn: (el: (typeof e) | undefined, snap: RawSnapshot) => unknown) => rec((n) => fn(maps[n]!.get(k), get(n)));
    const st = (el: typeof e | undefined, s: RawSnapshot) => (el ? s.styles[el.s]! : null);
    if (e.visible && e.depth <= 4 && e.rect[2] > 200 && /^(main|section|div|header|footer|nav)$/.test(e.tag) && !seenSel.has(`c${e.sel}`) && containers.length < 12) {
      const widths = per((el) => (el?.visible ? Math.round(el.rect[2]) : null)) as Record<string, number | null>;
      if (new Set(Object.values(widths)).size > 1) { containers.push({ selector: e.sel, widths }); seenSel.add(`c${e.sel}`); }
    }
    const disp = st(e, get(base));
    if (e.visible && /grid/.test(disp?.display ?? "") && !seenSel.has(`g${e.sel}`) && gridColumns.length < 10) {
      const columns = per((el, s) => (el && /grid/.test(st(el, s)!.display ?? "") ? countTracks(st(el, s)!["grid-template-columns"]) : null)) as Record<string, number | null>;
      if (new Set(Object.values(columns)).size > 1) { gridColumns.push({ selector: e.sel, columns }); seenSel.add(`g${e.sel}`); }
    }
    if (e.visible && /flex/.test(disp?.display ?? "") && !seenSel.has(`f${e.sel}`) && flexDirection.length < 10) {
      const values = per((el, s) => (el && /flex/.test(st(el, s)!.display ?? "") ? st(el, s)!["flex-direction"] ?? null : null)) as Record<string, string | null>;
      if (new Set(Object.values(values)).size > 1) { flexDirection.push({ selector: e.sel, values }); seenSel.add(`f${e.sel}`); }
    }
    if (e.depth <= 5 && e.cc >= 0 && !seenSel.has(`v${e.sel}`) && visibility.length < 15 && (e.t || /^(nav|aside|header|footer|button|img|section|a)$/.test(e.tag))) {
      const vis = per((el) => !!el?.visible) as Record<string, boolean>;
      if (new Set(Object.values(vis)).size > 1) { visibility.push({ selector: e.sel, visible: vis }); seenSel.add(`v${e.sel}`); }
    }
  }
  // navigation
  const visibleLinks = rec((n) => get(n).elements.filter((e) => e.visible && e.tag === "a" && e.landmark === "nav").length);
  const menuBtn = names.find((n) => get(n).elements.some((e) => e.visible && e.tag === "button" && /menu|burger|hamburger|toggle|nav/i.test(`${e.sel} ${e.attrs["aria-label"] ?? ""} ${e.t}`) && (e.landmark === "header" || e.landmark === "nav" || e.depth <= 5)) && !get(base).elements.some((e) => e.visible && e.tag === "button" && /menu|burger|hamburger/i.test(`${e.sel} ${e.attrs["aria-label"] ?? ""}`))) ?? null;
  const baseLinks = visibleLinks[base] ?? 0;
  const minLinks = Math.min(...Object.values(visibleLinks));
  const navSummary = baseLinks === 0 ? "No <nav> links observed." : minLinks < baseLinks ? `Navigation links drop from ${baseLinks} (${base}) to ${minLinks}${menuBtn ? `; a menu button appears at ${menuBtn}` : "; no menu button detected"}.` : "Navigation links stay visible at every sampled viewport.";
  // section order
  const orders = rec((n) => get(n).elements.filter((e) => e.visible && e.depth <= 3 && e.rect[2] >= get(n).viewport.width * 0.8 && e.rect[3] > 40 && /^(section|header|footer|main|div)$/.test(e.tag)).sort((a, b) => a.rect[1] - b.rect[1]).map((e) => e.sel));
  const orderSig = Object.values(orders).map((o) => JSON.stringify(o));
  // component sizing
  const componentSizing = ["button", "input"].map((kind) => ({ kind, heightPx: rec((n) => sp[n]!.componentSizing.find((c) => c.kind === kind)?.heightPx[0]?.px ?? null) })).filter((c) => Object.values(c.heightPx).some((v) => v !== null));

  // observed breakpoints: between adjacent sampled viewports, what changed
  const observed: ResponsiveAnalysis["breakpoints"]["observed"] = [];
  for (let i = 1; i < names.length; i++) {
    const [a, b] = [names[i - 1]!, names[i]!];
    const changes: string[] = [];
    for (const f of fontSizes) if (f.values[a] !== f.values[b] && f.values[a] != null && f.values[b] != null) changes.push(`${f.role} font ${f.values[a]}px → ${f.values[b]}px`);
    for (const g of gridColumns) if (g.columns[a] !== g.columns[b]) changes.push(`${g.selector} grid ${g.columns[a]} → ${g.columns[b]} columns`);
    for (const fl of flexDirection) if (fl.values[a] !== fl.values[b]) changes.push(`${fl.selector} flex-direction ${fl.values[a]} → ${fl.values[b]}`);
    for (const v of visibility) if (v.visible[a] !== v.visible[b]) changes.push(`${v.selector} ${v.visible[a] ? "hidden" : "shown"} at ${b}`);
    if (visibleLinks[a] !== visibleLinks[b]) changes.push(`nav links ${visibleLinks[a]} → ${visibleLinks[b]}`);
    if (changes.length) observed.push({ between: [a, b], changes: changes.slice(0, 20) });
  }
  const anySnap = get(base);
  return {
    viewports: names.map((n) => ({ name: n, width: get(n).viewport.width, height: get(n).viewport.height, documentHeight: get(n).document.height, elements: get(n).analyzedElements })),
    fontSizes,
    spacing: [
      { metric: "grid base unit (px)", values: rec((n) => sp[n]!.grid.baseUnitPx) },
      { metric: "most common section vertical padding (px)", values: rec((n) => sp[n]!.sectionSpacing.verticalPaddingPx[0]?.px ?? null) },
      { metric: "most common gap (px)", values: rec((n) => sp[n]!.spacing.find((s) => s.properties.gap)?.px ?? null) },
    ],
    containers, gridColumns, flexDirection,
    navigation: { visibleLinks, menuButtonAppearsAt: menuBtn, summary: navSummary },
    visibility,
    sectionOrder: { changed: new Set(orderSig).size > 1 && !names.every((n) => orders[n]!.length === 0), orders },
    componentSizing,
    breakpoints: { source: parseBreakpoints([...new Set(names.flatMap((n) => get(n).mediaConditions))], [...new Set(names.flatMap((n) => get(n).containerConditions))]), observed },
    ...(anySnap ? {} : {}),
    methodology: { narrowViewport: "Desktop Chromium resized to each viewport width (no touch, no mobile viewport-meta handling). It is NOT a real mobile device.", deviceEmulation: "not run" },
    deviceEmulation: null,
  };
}

export function compareDeviceVsNarrow(device: RawSnapshot, narrow: RawSnapshot | undefined, profile: string): DeviceEmulation {
  const diffs: string[] = [];
  const lw = device.layoutViewportWidth ?? device.viewport.width;
  const hasMeta = !!device.meta.viewport;
  if (lw !== (narrow?.layoutViewportWidth ?? narrow?.viewport.width ?? 390)) diffs.push(`layout viewport is ${lw}px on the device profile vs ${narrow?.layoutViewportWidth ?? 390}px in the narrow window${hasMeta ? "" : " (page has no viewport meta, so a phone lays it out at desktop-like width)"}`);
  if (narrow) {
    const t = (s: RawSnapshot) => analyzeTypography(s).roles.find((r) => r.role === "h1")?.style?.fontSizePx ?? null;
    const hd = t(device), hn = t(narrow);
    if (hd !== null && hn !== null && hd !== hn) diffs.push(`h1 is ${hd}px on the device profile and ${hn}px in the narrow window`);
    const links = (s: RawSnapshot) => s.elements.filter((e) => e.visible && e.tag === "a" && e.landmark === "nav").length;
    if (links(device) !== links(narrow)) diffs.push(`visible navigation links: ${links(device)} (device) vs ${links(narrow)} (narrow)`);
    if (Math.min(device.document.height, narrow.document.height) > 1100 && Math.abs(device.document.height - narrow.document.height) > 120) // short pages only differ by the emulated viewport height, which is not a layout difference
     diffs.push(`document height ${device.document.height}px (device) vs ${narrow.document.height}px (narrow)`);
    const ov = (s: RawSnapshot) => s.document.width > (s.layoutViewportWidth ?? s.viewport.width) + 2;
    if (ov(device) !== ov(narrow)) diffs.push(`horizontal overflow: ${ov(device) ? "yes" : "no"} (device) vs ${ov(narrow) ? "yes" : "no"} (narrow)`);
  }
  return { profile, layoutViewportWidthPx: lw, nominalWidthPx: device.viewport.width, hasViewportMeta: hasMeta, viewportMeta: device.meta.viewport ?? null, equivalentToNarrowViewport: diffs.length === 0, differences: diffs, note: diffs.length ? "The narrow-viewport results above are not equivalent to a real mobile device for this page; device-profile differences are listed." : "For this page the narrow viewport and the device profile produced the same measured layout (this does not make a resized desktop window a general substitute for a phone)." };
}
