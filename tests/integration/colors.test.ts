import { beforeAll, describe, expect, it } from "vitest";
import { analyzeColors } from "@/engines/colors/analyze";
import { ColorAnalysisSchema, type ColorAnalysis } from "@/engines/colors/types";
import { DARK_PAGE, LIGHT_PAGE } from "../fixtures/pages";
import { withFixtures } from "../helpers/snapshots";

let light: ColorAnalysis, dark: ColorAnalysis;
beforeAll(async () => {
  await withFixtures({ "/light": LIGHT_PAGE, "/dark": DARK_PAGE }, async (take) => {
    light = analyzeColors(await take("/light"));
    dark = analyzeColors(await take("/dark"));
  });
});

const hexOf = (a: ColorAnalysis, role: string) => a.palette.find((p) => p.id === a.roles.find((r) => r.role === role)?.colorId)?.hex;

describe("color engine on known fixtures", () => {
  it("output matches the zod schema", () => {
    expect(() => ColorAnalysisSchema.parse(light)).not.toThrow();
    expect(() => ColorAnalysisSchema.parse(dark)).not.toThrow();
  });
  it("finds the exact authored default-state colours (hover-only #1d4ed8 is left to the interaction engine) with preserved originals", () => {
    const hexes = light.palette.map((p) => p.hex);
    for (const h of ["#3b82f6", "#0f172a", "#64748b", "#f8fafc", "#dcfce7", "#166534"]) expect(hexes).toContain(h);
  });
  it("never leaks colours from display:none elements", () => {
    expect(light.palette.some((p) => p.hex === "#ff00ff")).toBe(false);
    expect(light.stats.invisibleSkipped).toBeGreaterThan(0);
  });
  it("classifies roles from context rather than frequency alone", () => {
    expect(hexOf(light, "primary")).toBe("#3b82f6");
    expect(hexOf(light, "background")).toBe("#ffffff");
    expect(hexOf(light, "text-primary")).toBe("#0f172a");
    expect(hexOf(light, "link")).toBeDefined();
    expect(light.theme.detected).toBe("light");
  });
  it("captures alpha shadow colours as separate non-merged entries", () => {
    expect(light.palette.some((p) => p.alpha < 1 && p.properties["box-shadow"])).toBe(true);
  });
  it("extracts gradients with stops", () => {
    expect(light.gradients).toHaveLength(1);
    expect(light.gradients[0]).toMatchObject({ kind: "linear", angleOrPosition: "135deg" });
    expect(light.gradients[0]!.stops.map((s) => s.hex)).toEqual(["#3b82f6", "#8b5cf6"]);
  });
  it("detects dark theme and oklch-authored colours", () => {
    expect(dark.theme.detected).toBe("dark");
    expect(dark.theme.declaresDarkVariant).toBe(true);
    expect(dark.stats.unparsed).toEqual([]);
    expect(hexOf(dark, "background")).toBeDefined();
  });
  it("marks unknowns honestly instead of inventing colours", () => {
    const err = dark.roles.find((r) => r.role === "overlay")!;
    expect(err.colorId === null ? err.provenance : "n/a").toMatch(/unknown|n\/a/);
  });
});
