import { z } from "zod";
import type { Page } from "playwright";
import type { RawSnapshot } from "@/engines/dom/types";
import type { ComponentAnalysis, ComponentGroup } from "@/engines/components/detect";

const Changes = z.record(z.string(), z.object({ from: z.string(), to: z.string() }));
export const InteractionStateSchema = z.object({
  /** observed: reproduced in a live browser; css-rule: found in stylesheet text only (not exercised) */
  source: z.enum(["observed", "css-rule"]),
  changes: Changes,
  transition: z.string().nullable(),
});
export const InteractionResultSchema = z.object({
  componentId: z.string(),
  type: z.string(),
  selector: z.string(),
  default: z.record(z.string(), z.string()),
  hover: InteractionStateSchema.nullable(),
  focus: InteractionStateSchema.nullable(),
  focusVisible: InteractionStateSchema.nullable(),
  active: InteractionStateSchema.nullable(),
  cssRules: z.array(z.object({ state: z.string(), selector: z.string(), declarations: z.record(z.string(), z.string()) })),
  notes: z.array(z.string()),
});
export const InteractionAnalysisSchema = z.object({
  results: z.array(InteractionResultSchema),
  staticStates: z.array(z.object({ state: z.enum(["disabled", "checked", "selected", "expanded"]), selector: z.string(), type: z.string().nullable(), style: z.record(z.string(), z.string()) })),
  limitations: z.array(z.string()),
});
export type InteractionAnalysis = z.infer<typeof InteractionAnalysisSchema>;
export type InteractionResult = z.infer<typeof InteractionResultSchema>;

const WATCH = ["color", "background-color", "background-image", "border-top-color", "border-top-width", "box-shadow", "transform", "translate", "scale", "opacity", "outline-color", "outline-width", "outline-style", "outline-offset", "text-decoration-line", "filter", "cursor"];

const PROBE = String.raw`async function (arg) {
  var el = window.__ddnaEls && window.__ddnaEls[arg.index];
  if (!el) return null;
  var watch = arg.watch;
  function read() { var cs = getComputedStyle(el), o = {}; watch.forEach(function (p) { o[p] = cs.getPropertyValue(p); }); return o; }
  el.scrollIntoView({ block: 'center', inline: 'center' });
  var r = el.getBoundingClientRect();
  var cs0 = getComputedStyle(el);
  var rules = [];
  arg.rules.forEach(function (rule) {
    var base = rule.selector.replace(/:(hover|focus-visible|focus-within|focus|active|disabled|checked)/gi, '').replace(/\s+$/, '');
    if (!base || /::/.test(base)) return;
    try { if (el.matches(base)) rules.push(rule); } catch (e) {}
  });
  return { rect: { x: r.left, y: r.top, w: r.width, h: r.height }, def: read(), rules: rules.slice(0, 12), focusable: el.tabIndex >= 0 || /^(A|BUTTON|INPUT|SELECT|TEXTAREA|SUMMARY)$/.test(el.tagName), trans: cs0.transitionDuration + '|' + cs0.transitionProperty + '|' + cs0.transitionTimingFunction };
}`;
const READ = String.raw`function (arg) { var el = window.__ddnaEls[arg.index]; var cs = getComputedStyle(el), o = {}; arg.watch.forEach(function (p) { o[p] = cs.getPropertyValue(p); }); return o; }`;
const FOCUS = String.raw`function (arg) { var el = window.__ddnaEls[arg.index]; if (arg.on) { el.focus({ preventScroll: true }); return el.matches(':focus-visible'); } el.blur(); return false; }`;

type Probe = { rect: { x: number; y: number; w: number; h: number }; def: Record<string, string>; rules: { state: string; selector: string; declarations: Record<string, string> }[]; focusable: boolean; trans: string };

function diff(a: Record<string, string>, b: Record<string, string>) {
  const out: Record<string, { from: string; to: string }> = {};
  for (const k of Object.keys(a)) if (a[k] !== b[k]) out[k] = { from: a[k]!, to: b[k]! };
  return out;
}
const maxDuration = (t: string): number => Math.max(0, ...t.split("|")[0]!.split(",").map((d) => (/ms$/.test(d.trim()) ? parseFloat(d) : parseFloat(d) * 1000 || 0)));

/**
 * Safely observe hover / focus / focus-visible on representative components. Never clicks, never submits, never types.
 * :active is NOT exercised (a mouse-up would be a click); it is reported only when present in CSS text.
 */
export async function observeInteractions(page: Page, snap: RawSnapshot, comps: ComponentAnalysis, opts: { maxTargets?: number; signal?: AbortSignal } = {}): Promise<InteractionAnalysis> {
  const interactiveTypes = new Set(["primary-button", "secondary-button", "ghost-button", "icon-button", "text-link", "input", "textarea", "select", "search-field", "card", "tabs", "toggle", "checkbox", "radio", "accordion", "dropdown"]);
  const targets = comps.groups.filter((g) => interactiveTypes.has(g.type) && g.visible).slice(0, opts.maxTargets ?? 24);
  const results: InteractionResult[] = [];
  const startUrl = page.url();
  await page.keyboard.press("Shift").catch(() => undefined); // keyboard modality => :focus-visible applies to programmatic focus
  const deadline = Date.now() + 25_000;
  for (const t of targets) {
    if (opts.signal?.aborted || Date.now() > deadline) break;
    const notes: string[] = [];
    let probe: Probe | null = null;
    try { probe = (await page.evaluate(`(${PROBE})(${JSON.stringify({ index: t.representative, watch: WATCH, rules: snap.stateRules })})`)) as Probe | null; } catch { /* element gone */ }
    if (!probe) { notes.push("element could not be addressed in the live page"); results.push(emptyResult(t, notes)); continue; }
    const wait = Math.min(600, maxDuration(probe.trans) + 60);
    let hover: InteractionResult["hover"] = null, focus: InteractionResult["focus"] = null, fv: InteractionResult["focusVisible"] = null;
    // hover
    try {
      const cx = probe.rect.x + probe.rect.w / 2, cy = probe.rect.y + Math.min(probe.rect.h / 2, 40);
      if (probe.rect.w > 0 && cy > 0 && cy < (page.viewportSize()?.height ?? 900)) {
        await page.mouse.move(cx, cy, { steps: 2 });
        await page.waitForTimeout(wait);
        const after = (await page.evaluate(`(${READ})(${JSON.stringify({ index: t.representative, watch: WATCH })})`)) as Record<string, string>;
        const ch = diff(probe.def, after);
        hover = { source: "observed", changes: ch, transition: maxDuration(probe.trans) > 0 ? probe.trans.split("|").join(" ") : null };
        await page.mouse.move(2, 2);
        await page.waitForTimeout(Math.min(wait, 250));
      } else notes.push("not in viewport after scroll — hover not observed");
    } catch { notes.push("hover could not be performed"); }
    // focus
    if (probe.focusable) {
      try {
        const matched = (await page.evaluate(`(${FOCUS})(${JSON.stringify({ index: t.representative, on: true })})`)) as boolean;
        await page.waitForTimeout(wait);
        const after = (await page.evaluate(`(${READ})(${JSON.stringify({ index: t.representative, watch: WATCH })})`)) as Record<string, string>;
        const ch = diff(probe.def, after);
        focus = { source: "observed", changes: ch, transition: null };
        if (matched) fv = { source: "observed", changes: ch, transition: null };
        else notes.push(":focus-visible did not match under keyboard modality");
        await page.evaluate(`(${FOCUS})(${JSON.stringify({ index: t.representative, on: false })})`);
      } catch { notes.push("focus could not be performed"); }
    } else notes.push("element is not focusable");
    const activeRule = probe.rules.filter((r) => r.state === "active");
    const active = activeRule.length ? { source: "css-rule" as const, changes: Object.fromEntries(activeRule.flatMap((r) => Object.entries(r.declarations).map(([k, v]) => [k, { from: "(default)", to: v }]))), transition: null } : null;
    results.push({ componentId: t.id, type: t.type, selector: t.selector, default: probe.def, hover, focus, focusVisible: fv, active, cssRules: probe.rules, notes });
  }
  if (page.url() !== startUrl) { await page.goBack().catch(() => undefined); }
  await page.evaluate("window.scrollTo(0,0)").catch(() => undefined);

  const staticStates: InteractionAnalysis["staticStates"] = [];
  const typeOfEl = new Map(comps.groups.map((g) => [g.representative, g.type] as const));
  for (const e of snap.elements) {
    if (!e.visible) continue;
    const pick = (state: InteractionAnalysis["staticStates"][number]["state"]) => { if (staticStates.filter((s) => s.state === state).length < 3) staticStates.push({ state, selector: e.sel, type: typeOfEl.get(e.i) ?? null, style: Object.fromEntries(["color", "background-color", "border-top-color", "opacity", "cursor", "box-shadow"].map((p) => [p, snap.styles[e.s]![p] ?? ""])) }); };
    if ("disabled" in e.attrs) pick("disabled");
    if ("checked" in e.attrs || e.attrs["aria-checked"] === "true") pick("checked");
    if (e.attrs["aria-selected"] === "true") pick("selected");
    if (e.attrs["aria-expanded"] === "true") pick("expanded");
  }
  return {
    results, staticStates,
    limitations: [":active is never exercised live (releasing the mouse would click); it is reported only from stylesheet rules.", "Hover/focus are observed on one representative per component group; state changes triggered by JavaScript on click are not explored."],
  };
}

function emptyResult(t: ComponentGroup, notes: string[]): InteractionResult {
  return { componentId: t.id, type: t.type, selector: t.selector, default: {}, hover: null, focus: null, focusVisible: null, active: null, cssRules: [], notes };
}
