import { beforeAll, describe, expect, it } from "vitest";
import { analyzeLayout, LayoutAnalysisSchema } from "@/engines/layout/analyze";
import { analyzeEffects, EffectsAnalysisSchema } from "@/engines/effects/analyze";
import { analyzeMotion, MotionAnalysisSchema } from "@/engines/motion/analyze";
import { ComponentAnalysisSchema, detectComponents, type ComponentAnalysis } from "@/engines/components/detect";
import { InteractionAnalysisSchema, observeInteractions, type InteractionAnalysis } from "@/engines/interactions/observe";
import { compareResponsive, ResponsiveAnalysisSchema } from "@/engines/responsive/compare";
import { navigate, openSession } from "@/engines/browser/browser-engine";
import { extractSnapshot } from "@/engines/dom/extract";
import type { RawSnapshot } from "@/engines/dom/types";
import { COMPONENTS_PAGE, LIGHT_PAGE } from "../fixtures/pages";
import { startFixtureServer, type FixtureServer } from "../helpers/server";
import type { ViewportName } from "@/schemas/common";

let srv: FixtureServer;
let light: RawSnapshot, comp: RawSnapshot, comps: ComponentAnalysis, inter: InteractionAnalysis;
const vps: Partial<Record<ViewportName, RawSnapshot>> = {};

async function snap(path: string, vp: ViewportName, after?: (s: Awaited<ReturnType<typeof openSession>>, r: RawSnapshot) => Promise<void>) {
  const s = await openSession({ viewport: vp, policy: srv.policy });
  try {
    const nav = await navigate(s, srv.origin + path, 20000, srv.policy);
    const r = await extractSnapshot(s.page, { viewport: vp, maxElements: 4000, originalUrl: path, finalUrl: nav.finalUrl });
    await after?.(s, r);
    return r;
  } finally { await s.close(); }
}

beforeAll(async () => {
  srv = await startFixtureServer({ "/light": LIGHT_PAGE, "/comp": COMPONENTS_PAGE });
  for (const vp of ["desktop", "laptop", "tablet", "mobile"] as ViewportName[]) vps[vp] = await snap("/light", vp);
  light = vps.desktop!;
  comp = await snap("/comp", "desktop", async (s, r) => { comps = detectComponents(r); inter = await observeInteractions(s.page, r, comps); });
}, 120000);

describe("layout engine", () => {
  it("matches schema and finds structure", () => {
    const l = analyzeLayout(light);
    expect(() => LayoutAnalysisSchema.parse(l)).not.toThrow();
    expect(l.header.present).toBe(true);
    expect(l.header.layout).toContain("flex");
    expect(l.footer.present).toBe(true);
    expect(l.grids.find((g) => g.columns === 3)?.gapPx).toBe("24px");
    const names = l.patterns.map((p) => p.pattern);
    expect(names).toContain("three-column-card-grid");
    expect(names).toContain("centered-content");
  });
  it("detects sticky header, z-index, sidebar", () => {
    const l = analyzeLayout(comp);
    expect(l.sticky.some((s) => s.position === "sticky" && s.zIndex === "50")).toBe(true);
    expect(l.zIndex.map((z) => z.value)).toContain(50);
    expect(l.sidebar).toMatchObject({ present: true, widthPx: 240, side: "left" });
    expect(l.patterns.some((p) => p.pattern === "sidebar-layout")).toBe(true);
  });
});

describe("effects engine", () => {
  it("parses multi-layer shadows, filters and classifies", () => {
    const e = analyzeEffects(light);
    expect(() => EffectsAnalysisSchema.parse(e)).not.toThrow();
    const btn = e.shadows.find((s) => s.layers.length === 2)!;
    expect(btn.layers[1]).toMatchObject({ x: 0, y: 4, blur: 12, colorHex: "#3b82f659" });
    expect(e.shadows.some((s) => s.css.includes("rgba(15, 23, 42, 0.08)"))).toBe(true);
    const e2 = analyzeEffects(comp);
    expect(e2.shadows.length).toBeGreaterThan(0);
  });
});

describe("motion engine", () => {
  it("extracts transitions, animations, keyframes, tokens", () => {
    const m = analyzeMotion(light);
    expect(() => MotionAnalysisSchema.parse(m)).not.toThrow();
    const t = m.transitions.find((x) => x.durationMs === 200)!;
    expect(t).toMatchObject({ easing: "ease-out", properties: ["background-color"] });
    expect(m.transitions.some((x) => x.durationMs === 150 && x.properties.includes("transform"))).toBe(true);
    const spin = m.animations.find((a) => a.name === "spin")!;
    expect(spin).toMatchObject({ durationMs: 1000, iterations: "infinite", category: "loading", easing: "linear" });
    const fade = m.animations.find((a) => a.name === "fadeIn")!;
    expect(fade).toMatchObject({ durationMs: 600, category: "entrance", easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
    expect(fade.animatedProperties).toEqual(expect.arrayContaining(["opacity", "transform"]));
    expect(m.tokens.durationsMs.map((d) => d.ms)).toEqual(expect.arrayContaining([150, 200, 600, 1000]));
  });
});

describe("component engine", () => {
  it("detects and groups components without duplicating", () => {
    expect(() => ComponentAnalysisSchema.parse(comps)).not.toThrow();
    const t = comps.totals;
    expect(t["primary-button"]).toBe(3); // Sign up, Save, Publish
    expect(comps.groups.filter((g) => g.type === "primary-button").length).toBeLessThanOrEqual(2); // grouped, not 3 separate
    for (const k of ["secondary-button", "ghost-button", "icon-button", "text-link", "card", "input", "textarea", "select", "checkbox", "radio", "badge", "navigation", "header", "footer", "sidebar", "alert", "table", "tabs", "avatar", "divider", "accordion", "search-field", "list"]) expect(t[k], k).toBeGreaterThan(0);
    expect(t.card).toBe(3);
    expect(comps.notDetected).toContain("modal");
    expect(comps.notDetected).toContain("tooltip");
  });
  it("records measured style of a component", () => {
    const g = comps.groups.find((x) => x.type === "primary-button")!;
    expect(g.style).toMatchObject({ background: "rgb(17, 24, 39)", borderRadius: "6px", fontWeight: "600", padding: "10px 20px 10px 20px" });
    expect(g.dimensions.heightPx).toBeGreaterThan(30);
  });
});

describe("interaction engine", () => {
  it("observes real hover/focus changes and reports css-only active", () => {
    expect(() => InteractionAnalysisSchema.parse(inter)).not.toThrow();
    const p = inter.results.find((r) => r.type === "primary-button")!;
    expect(p.hover?.source).toBe("observed");
    expect(p.hover?.changes["background-color"]).toEqual({ from: "rgb(17, 24, 39)", to: "rgb(55, 65, 81)" });
    expect(p.focusVisible?.changes["outline-style"]).toBeDefined();
    expect(p.focusVisible?.changes["outline-color"]?.to).toBe("rgb(99, 102, 241)");
    expect(p.active).toMatchObject({ source: "css-rule" });
    const inp = inter.results.find((r) => r.type === "input")!;
    expect(inp.focus?.changes["border-top-color"]?.to).toBe("rgb(99, 102, 241)");
    expect(inp.hover?.changes ?? {}).not.toHaveProperty("background-color");
    const card = inter.results.find((r) => r.type === "card")!;
    expect(card.hover?.changes["box-shadow"]).toBeDefined();
  });
  it("reports static disabled/checked states", () => {
    expect(inter.staticStates.some((s) => s.state === "disabled")).toBe(true);
    expect(inter.staticStates.some((s) => s.state === "checked")).toBe(true);
    expect(inter.staticStates.some((s) => s.state === "selected")).toBe(true);
  });
});

describe("responsive engine", () => {
  it("compares viewports and separates source vs observed breakpoints", () => {
    const r = compareResponsive(vps);
    expect(() => ResponsiveAnalysisSchema.parse(r)).not.toThrow();
    expect(r.viewports.map((v) => v.name)).toEqual(["desktop", "laptop", "tablet", "mobile"]);
    const h1 = r.fontSizes.find((f) => f.role === "h1")!;
    expect(h1.values).toMatchObject({ desktop: 64, laptop: 64, tablet: 40, mobile: 40 });
    expect(h1.changed).toBe(true);
    expect(r.gridColumns[0]!.columns).toMatchObject({ desktop: 3, tablet: 1, mobile: 1 });
    expect(r.navigation.visibleLinks).toMatchObject({ desktop: 3, tablet: 0, mobile: 0 });
    expect(r.breakpoints.source.some((b) => b.kind === "max-width" && b.valuePx === 768)).toBe(true);
    const bracket = r.breakpoints.observed.find((o) => o.between[0] === "laptop" && o.between[1] === "tablet")!;
    expect(bracket.changes.some((c) => c.includes("h1"))).toBe(true);
  });
});
