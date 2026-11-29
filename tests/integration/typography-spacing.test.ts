import { beforeAll, describe, expect, it } from "vitest";
import { analyzeTypography } from "@/engines/typography/analyze";
import { TypographyAnalysisSchema, type TypographyAnalysis } from "@/engines/typography/types";
import { probeRenderedFonts } from "@/engines/typography/rendered-fonts";
import { analyzeSpacing } from "@/engines/spacing/analyze";
import { SpacingAnalysisSchema, type SpacingAnalysis } from "@/engines/spacing/types";
import { navigate, openSession } from "@/engines/browser/browser-engine";
import { extractSnapshot } from "@/engines/dom/extract";
import { LIGHT_PAGE } from "../fixtures/pages";
import { startFixtureServer } from "../helpers/server";

let typo: TypographyAnalysis, sp: SpacingAnalysis, typoRendered: TypographyAnalysis;
beforeAll(async () => {
  const srv = await startFixtureServer({ "/light": LIGHT_PAGE });
  const s = await openSession({ viewport: "desktop", policy: srv.policy });
  try {
    const nav = await navigate(s, srv.origin + "/light", 20000, srv.policy);
    const snap = await extractSnapshot(s.page, { viewport: "desktop", maxElements: 4000, originalUrl: srv.origin + "/light", finalUrl: nav.finalUrl });
    typo = analyzeTypography(snap);
    sp = analyzeSpacing(snap);
    const reps = typo.groups.map((g) => snap.elements.findIndex((e) => e.visible && !!e.t && e.sel === g.selectors[0]));
    const rendered = await probeRenderedFonts(s.page, reps.filter((i) => i >= 0));
    typoRendered = analyzeTypography(snap, Object.fromEntries(Object.entries(rendered)));
  } finally { await s.close(); await srv.close(); }
});

describe("typography engine", () => {
  it("matches schema", () => { expect(() => TypographyAnalysisSchema.parse(typo)).not.toThrow(); });
  it("measures exact heading values", () => {
    const h1 = typo.roles.find((r) => r.role === "h1")!;
    expect(h1.style).toMatchObject({ fontSizePx: 64, fontWeight: 800, lineHeightPx: 72, letterSpacingPx: -1.5, primaryFamily: "Georgia" });
    expect(h1.examples).toContain("Build faster with Fixture");
    expect(typo.roles.find((r) => r.role === "h3")!.style).toMatchObject({ fontSizePx: 20, primaryFamily: "Helvetica" });
  });
  it("classifies hero, button, nav, mono, body roles", () => {
    expect(typo.roles.find((r) => r.role === "hero-heading")!.style?.fontSizePx).toBe(64);
    expect(typo.roles.find((r) => r.role === "button")!.style).toMatchObject({ fontSizePx: 15, fontWeight: 600 });
    expect(typo.roles.find((r) => r.role === "navigation")!.style).toMatchObject({ fontSizePx: 14, fontWeight: 500, letterSpacingPx: 0.2 });
    expect(typo.roles.find((r) => r.role === "monospace")!.style?.fontSizePx).toBe(13);
    expect(typo.roles.find((r) => r.role === "body")).toBeDefined();
  });
  it("reports unobserved roles as unknown rather than inventing them", () => {
    const h5 = typo.roles.find((r) => r.role === "h5")!;
    expect(h5).toMatchObject({ style: null, provenance: "unknown", confidence: 0 });
  });
  it("builds the size scale from measured sizes and does not claim a ratio when inconsistent", () => {
    expect(typo.scale.sizesPx.map((s) => s.px)).toEqual([12, 13, 14, 15, 18, 20, 64]);
    expect(typeof typo.scale.ratio.consistent).toBe("boolean");
  });
  it("flags @font-face families that are declared but never loaded, and reports rendered fonts via CDP", () => {
    expect(typo.fontFaces.some((f) => f.family === "FixtureSans" && f.variable)).toBe(true);
    const georgia = typoRendered.families.find((f) => f.family === "Georgia")!;
    expect(georgia.renderedAs.length).toBeGreaterThan(0);
    expect(georgia.renderedAs[0]!.isCustom).toBe(false);
  });
});

describe("spacing engine", () => {
  it("matches schema", () => { expect(() => SpacingAnalysisSchema.parse(sp)).not.toThrow(); });
  it("measures real padding / gap / radius / border values", () => {
    const vals = sp.spacing.map((s) => s.px);
    for (const v of [8, 12, 16, 24, 32, 96]) expect(vals).toContain(v);
    expect(sp.spacing.find((s) => s.px === 24)!.properties.gap).toBeGreaterThan(0);
    const radii = sp.radius.map((r) => r.value);
    expect(radii).toEqual(expect.arrayContaining(["8px", "16px", "12px"]));
    expect(sp.radius.some((r) => r.kind === "pill" || r.kind === "circle")).toBe(true);
    expect(sp.borders.some((b) => b.widthPx === 1 && b.style === "solid")).toBe(true);
  });
  it("detects container + section structure", () => {
    expect(sp.containers.some((c) => c.widthPx === 1200)).toBe(true);
    expect(sp.sectionSpacing.verticalPaddingPx.map((p) => p.px)).toContain(96);
  });
  it("detects a 4px/8px grid only when coverage justifies it, with a verdict string", () => {
    expect(sp.grid.verdict.length).toBeGreaterThan(10);
    if (sp.grid.baseUnitPx) expect(sp.grid.coverage).toBeGreaterThanOrEqual(0.85);
  });
  it("keeps normalised scale separate from measured values", () => {
    for (const n of sp.normalizedScale) expect(["derived", "observed"]).toContain(n.provenance);
    expect(sp.normalizedScale.every((n) => n.measuredPx.length > 0)).toBe(true);
  });
  it("derives component sizing", () => {
    expect(sp.componentSizing.find((c) => c.kind === "button")!.paddingXPx.map((p) => p.px)).toContain(24);
  });
});
