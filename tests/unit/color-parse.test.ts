import { describe, expect, it } from "vitest";
import { contrastRatio, deltaE, findColorTokens, fmtOklch, over, parseColor, toHex } from "@/engines/colors/parse";

describe("color normalization", () => {
  it("parses hex, rgb, rgba, hsl and keeps original + alpha", () => {
    expect(toHex(parseColor("#3b82f6")!)).toBe("#3b82f6");
    expect(toHex(parseColor("#fff")!)).toBe("#ffffff");
    const c = parseColor("rgba(59, 130, 246, 0.35)")!;
    expect(c.a).toBeCloseTo(0.35);
    expect(c.original).toBe("rgba(59, 130, 246, 0.35)");
    expect(toHex(c)).toBe("#3b82f659");
    expect(toHex(parseColor("hsl(0 100% 50%)")!)).toBe("#ff0000");
    expect(toHex(parseColor("hsl(120, 100%, 25%)")!)).toBe("#008000");
    expect(toHex(parseColor("rgb(59 130 246 / 50%)")!).slice(0, 7)).toBe("#3b82f6");
  });
  it("converts oklch / oklab / lab / display-p3 correctly", () => {
    expect(toHex(parseColor("oklch(1 0 0)")!)).toBe("#ffffff");
    expect(toHex(parseColor("oklch(0 0 0)")!)).toBe("#000000");
    const blue = parseColor("oklch(0.623 0.214 259.815)")!; // tailwind blue-500
    expect(Math.abs(blue.r - 43)).toBeLessThan(6); // ~#2b7fff
    expect(blue.b).toBeGreaterThan(240);
    expect(toHex(parseColor("lab(100 0 0)")!)).toBe("#ffffff");
    expect(toHex(parseColor("color(srgb 1 0 0)")!)).toBe("#ff0000");
    const p3 = parseColor("color(display-p3 1 0 0)")!;
    expect(p3.outOfGamut).toBe(true);
    expect(p3.r).toBe(255);
  });
  it("round-trips oklch of a known sRGB colour", () => {
    const c = parseColor("#3b82f6")!;
    expect(c.oklch.L).toBeCloseTo(0.623, 2);
    expect(c.oklch.h).toBeCloseTo(259.8, 0);
    expect(fmtOklch(c)).toMatch(/^oklch\(62\.\d% 0\.18\d 25\d\.\d\)$/);
  });
  it("handles named, transparent and invalid values", () => {
    expect(toHex(parseColor("rebeccapurple")!)).toBe("#663399");
    expect(parseColor("transparent")!.a).toBe(0);
    expect(parseColor("currentcolor")).toBeNull();
    expect(parseColor("not-a-color")).toBeNull();
  });
  it("computes perceptual distance and contrast", () => {
    expect(deltaE(parseColor("#3b82f6")!, parseColor("#3b83f6")!)).toBeLessThan(0.01);
    expect(deltaE(parseColor("#3b82f6")!, parseColor("#ef4444")!)).toBeGreaterThan(0.2);
    expect(contrastRatio(parseColor("#000")!, parseColor("#fff")!)).toBeCloseTo(21, 0);
    expect(toHex(over(parseColor("rgba(0,0,0,0.5)")!, parseColor("#fff")!))).toBe("#808080");
  });
  it("finds colour tokens inside shadows and gradients", () => {
    expect(findColorTokens("0 1px 2px rgba(0, 0, 0, 0.12), 0 4px 12px rgb(59 130 246 / 0.35)")).toEqual(["rgba(0, 0, 0, 0.12)", "rgb(59 130 246 / 0.35)"]);
    expect(findColorTokens("linear-gradient(135deg, #3b82f6 0%, oklch(0.5 0.2 300) 100%)")).toEqual(["#3b82f6", "oklch(0.5 0.2 300)"]);
  });
});
