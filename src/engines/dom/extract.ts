import type { Page } from "playwright";
import { COLLECTOR, STYLE_PROPS } from "./collector-script";
import type { RawSnapshot } from "./types";
import { isSafeCssValue, isSafeIdent, isSafeVarName, untrustedCondition, untrustedIdent, untrustedText } from "@/engines/export/sanitize";
import { VIEWPORTS, type ViewportName } from "@/schemas/common";

export interface ExtractOptions {
  viewport: ViewportName;
  maxElements: number;
  /** Bound on scroll steps used to trigger lazy content (infinite scroll protection). */
  maxScrollSteps?: number;
  originalUrl: string;
  finalUrl: string;
  emulation?: "narrow-viewport" | "device";
}

async function scrollForLazyContent(page: Page, maxSteps: number): Promise<void> {
  const vh = page.viewportSize()?.height ?? 900;
  for (let step = 1; step <= maxSteps; step++) {
    const reachedEnd = await page.evaluate(
      ([y, limit]) => {
        window.scrollTo(0, y as number);
        const h = Math.max(document.body?.scrollHeight ?? 0, document.documentElement.scrollHeight);
        return (y as number) + window.innerHeight >= h || (y as number) >= (limit as number);
      },
      [step * vh * 0.9, maxSteps * vh * 0.9] as const,
    );
    await page.waitForTimeout(120);
    if (reachedEnd) break;
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
}

/**
 * Single choke point for hostile page data: after this runs, strings that will be exported (text, selectors, names, font
 * families, CSS variables, keyframes) are inert. Anything that cannot be made safe is dropped, never "fixed up" into a guess.
 */
export function sanitizeSnapshot(s: RawSnapshot): RawSnapshot {
  // Build-tool hashed class names (e.g. `_2V6ug`, `DBt7hq_spacer`) carry no design meaning and only add noise to the exports.
  const hashed = (c: string) => /^_/.test(c) || /_[A-Za-z0-9]{4,8}$/.test(c) || (/\d/.test(c) && /[A-Z]/.test(c) && /[a-z]/.test(c) && !/-/.test(c) && c.length <= 10);
  const cleanSel = (sel: string, tag: string) => { const [head = tag, ...cls] = sel.split("."); return [head.replace(/#.*/, (m) => m), ...cls.filter((c) => !hashed(c))].join(".") || tag; };
  for (const e of s.elements) { e.t = untrustedText(e.t, 48); e.sel = cleanSel(untrustedIdent(e.sel, 80) || e.tag, e.tag); }
  for (const st of s.styles) if (st["font-family"] && !isSafeCssValue(st["font-family"])) st["font-family"] = "sans-serif";
  s.title = untrustedText(s.title, 120); s.lang = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(s.lang) ? s.lang : "";
  for (const k of Object.keys(s.rootVars)) if (!isSafeVarName(k) || !isSafeCssValue(s.rootVars[k]!)) delete s.rootVars[k];
  s.varBlocks = s.varBlocks.map((b) => ({ selector: untrustedIdent(b.selector, 120), condition: b.condition ? untrustedCondition(b.condition, 200) : null, vars: Object.fromEntries(Object.entries(b.vars).filter(([k, v]) => isSafeVarName(k) && isSafeCssValue(v))) })).filter((b) => Object.keys(b.vars).length);
  s.fontFaces = s.fontFaces.map((f) => ({ ...f, family: untrustedIdent(f.family, 60), sources: f.sources.map((x) => ({ ...x, value: untrustedIdent(x.value, 80), format: untrustedIdent(x.format, 20) })) })).filter((f) => f.family);
  s.loadedFonts = s.loadedFonts.map((f) => ({ ...f, family: untrustedIdent(f.family, 60) })).filter((f) => f.family);
  s.keyframes = s.keyframes.filter((k) => isSafeIdent(k.name)).map((k) => ({ name: k.name, frames: k.frames.map((f) => ({ offset: /^(from|to|\d+(\.\d+)?%)$/.test(f.offset) ? f.offset : "0%", props: f.props.filter((p) => isSafeCssValue(p) && /^[a-z-]+:/.test(p)) })) }));
  s.animations = s.animations.map((a) => ({ ...a, name: untrustedIdent(a.name, 60), target: untrustedIdent(a.target, 80) }));
  s.stateRules = s.stateRules.map((r) => ({ ...r, selector: untrustedIdent(r.selector, 160), declarations: Object.fromEntries(Object.entries(r.declarations).filter(([k, v]) => /^[a-z-]+$/.test(k) && isSafeCssValue(v))) }));
  s.mediaConditions = s.mediaConditions.map((c) => untrustedCondition(c)).filter(Boolean);
  s.containerConditions = s.containerConditions.map((c) => untrustedCondition(c)).filter(Boolean);
  s.inaccessibleStylesheets = s.inaccessibleStylesheets.map((x) => ({ href: untrustedIdent(x.href, 160), reason: untrustedIdent(x.reason, 80) }));
  s.pseudos = s.pseudos.map((p) => ({ ...p, content: "" }));
  s.meta = { viewport: s.meta.viewport ? untrustedCondition(s.meta.viewport, 120) : null, themeColor: s.meta.themeColor && isSafeCssValue(s.meta.themeColor) ? untrustedIdent(s.meta.themeColor, 40) : null, colorScheme: s.meta.colorScheme ? untrustedIdent(s.meta.colorScheme, 40) : null, generator: s.meta.generator ? untrustedText(s.meta.generator, 40) : null };
  return s;
}

/**
 * Many design systems paint a control's fill on an absolutely positioned ::before/::after layer (3-D buttons, gradients, hover plates).
 * When an element has no fill of its own but such a pseudo-layer covers most of its box with a solid colour, that colour (and its
 * radius/shadow) is the element's effective fill. Styles are copied, never mutated in place, because the style table is shared.
 */
export function applyPseudoFills(s: RawSnapshot): RawSnapshot {
  const done = new Set<number>();
  for (const p of s.pseudos) {
    const el = s.elements[p.el];
    if (!el || !el.visible || done.has(el.i)) continue;
    const st = s.styles[el.s]!;
    const own = /^rgba\(\d+, \d+, \d+, 0\)$|^transparent$/.test(st["background-color"] ?? "transparent") || !st["background-color"];
    const m = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(p.style["background-color"] ?? "");
    if (!own || !m || (m[4] !== undefined && +m[4] < 0.6) || p.style.position !== "absolute") continue;
    const w = parseFloat(p.style.width ?? ""), h = parseFloat(p.style.height ?? "");
    if (!(w >= el.rect[2] * 0.85 && h >= el.rect[3] * 0.8)) continue;
    const next = { ...st, "background-color": p.style["background-color"]!, ...(p.style["border-radius"] ? { "border-top-left-radius": p.style["border-radius"], "border-top-right-radius": p.style["border-radius"], "border-bottom-right-radius": p.style["border-radius"], "border-bottom-left-radius": p.style["border-radius"] } : {}), ...((st["box-shadow"] ?? "none") === "none" && p.style["box-shadow"] ? { "box-shadow": p.style["box-shadow"] } : {}) };
    s.styles.push(next); el.s = s.styles.length - 1; done.add(el.i);
  }
  return s;
}

/** Buttons/links often wrap their label in a <span>; record it as `lt` so button heuristics can see the label without double-counting text. */
export function applyLabels(s: RawSnapshot): RawSnapshot {
  for (const e of s.elements) {
    if ((e.tag !== "a" && e.tag !== "button") || e.t || !e.visible || e.cc === 0) continue;
    const kid = s.elements.find((k) => k.p === e.i && k.visible && k.t);
    if (kid) e.lt = kid.t;
  }
  return s;
}

export async function extractSnapshot(page: Page, opts: ExtractOptions): Promise<RawSnapshot> {
  const maxScrollSteps = opts.maxScrollSteps ?? 8;
  await scrollForLazyContent(page, maxScrollSteps);
  await page.evaluate(() => document.fonts?.ready).catch(() => undefined);
  const result = (await page.evaluate(
    `(${COLLECTOR})(${JSON.stringify({ props: STYLE_PROPS, maxElements: opts.maxElements, maxScrollSteps })})`,
  )) as { snapshot: Omit<RawSnapshot, "url" | "finalUrl" | "capturedAt" | "viewport"> & { viewport: { width: number; height: number }; url: string } };
  const s = result.snapshot;
  return applyLabels(applyPseudoFills(sanitizeSnapshot({
    ...s,
    url: opts.originalUrl,
    finalUrl: opts.finalUrl,
    capturedAt: new Date().toISOString(),
    viewport: { ...VIEWPORTS[opts.viewport], name: opts.viewport },
    layoutViewportWidth: s.viewport.width,
    emulation: opts.emulation ?? "narrow-viewport",
  })));
}
