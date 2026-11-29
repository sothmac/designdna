import { describe, expect, it } from "vitest";
import { analyzeColors } from "@/engines/colors/analyze";
import { analyzeTypography } from "@/engines/typography/analyze";
import { detectComponents } from "@/engines/components/detect";
import { BRAND_TRAPS_PAGE, LIGHT_PAGE } from "../fixtures/pages";
import { withFixtures } from "../helpers/snapshots";

const hex = (a: ReturnType<typeof analyzeColors>, role: string) => a.palette.find((p) => p.id === a.roles.find((r) => r.role === role)?.colorId)?.hex;

describe("regressions found by the real-site benchmark", () => {
  it("does not pick a near-transparent fill, a product-mockup dot or footer link colour as brand", async () => {
    await withFixtures({ "/t": BRAND_TRAPS_PAGE }, async (take) => {
      const snap = await take("/t");
      const c = analyzeColors(snap);
      expect(hex(c, "primary")).toBe("#f4f4f5"); // the solid <a> pill button — not #ffffff05, not the yellow dots (#e4f222), not footer green (#a5ed6e)
      expect(hex(c, "primary")).not.toBe("#e4f222");
      const comps = detectComponents(snap);
      expect(comps.groups.some((g) => /button/.test(g.type) && g.text === "Sign up")).toBe(true);
      expect(comps.groups.some((g) => /button/.test(g.type) && g.text === "Fixed height")).toBe(true); // 0 vertical padding, fixed 32px height
      expect(c.palette.find((p) => p.id === c.roles.find((r) => r.role === "primary")?.colorId)!.alpha).toBeGreaterThanOrEqual(0.6); // <a> link-button without a btn class
    });
  });
  it("foreground exists as a palette entry and matches <body>'s real colour", async () => {
    await withFixtures({ "/l": LIGHT_PAGE }, async (take) => {
      const c = analyzeColors(await take("/l"));
      expect(hex(c, "foreground")).toBe("#0f172a");
      expect(c.roles.find((r) => r.role === "foreground")!.provenance).toBe("observed");
    });
  });
  it("assigns h1 even when the text sits in a child span, and keeps sub-pixel letter-spacing", async () => {
    const page = `<!doctype html><body style="margin:0;font:16px system-ui"><h1 style="font-size:60px;letter-spacing:-1.408px;font-weight:600;margin:0"><span>Wrapped heading</span></h1><p>Body text paragraph with enough characters to count as body copy in the main area of the page, definitely.</p><footer style="font-size:11px">Legal legal legal legal legal legal legal legal legal legal legal legal legal legal legal legal legal legal legal legal legal legal legal legal</footer></body>`;
    await withFixtures({ "/h": page }, async (take) => {
      const t = analyzeTypography(await take("/h"));
      const h1 = t.roles.find((r) => r.role === "h1")!;
      expect(h1.style).toMatchObject({ fontSizePx: 60, fontWeight: 600, letterSpacingPx: -1.408 });
      expect(t.scale.baseSizePx).toBe(16); // footer legalese must not define the body size
    });
  });
});
