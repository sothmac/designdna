import { describe, expect, it } from "vitest";
import { analyzeTypography } from "@/engines/typography/analyze";
import { analyzeSpacing } from "@/engines/spacing/analyze";
import { compareDeviceVsNarrow, compareResponsive, ResponsiveAnalysisSchema } from "@/engines/responsive/compare";
import { openSession, navigate } from "@/engines/browser/browser-engine";
import { extractSnapshot } from "@/engines/dom/extract";
import { LINEAR_LIKE, COMPOSITION_PAGE } from "../fixtures/semantic";
import { startFixtureServer } from "../helpers/server";
import { withFixtures } from "../helpers/snapshots";

const NO_META = `<!doctype html><title>x</title><style>body{margin:0;font:16px system-ui}.c{width:900px;height:100px;background:#eee}h1{font-size:48px}@media(max-width:700px){h1{font-size:24px}}</style><h1>Hello</h1><div class="c"></div>`;
const WITH_META = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><title>x</title><style>body{margin:0;font:16px system-ui}h1{font-size:48px}@media(max-width:700px){h1{font-size:24px}}</style><h1>Hello</h1>`;

describe("typography & spacing context separation", () => {
  it("embedded mock-up text never shapes page typography or the spacing scale", async () => {
    await withFixtures({ "/l": LINEAR_LIKE }, async (take) => {
      const snap = await take("/l");
      const t = analyzeTypography(snap);
      expect(t.embedded.regions).toBe(1);
      expect(t.embedded.textElements).toBeGreaterThan(20);
      expect(t.scale.sizesPx.some((s) => s.px === 12 || s.px === 11)).toBe(false); // the mock-up's 11/12px text
      expect(t.scale.baseSizePx).not.toBe(12);
      const emb = t.contexts.find((c) => c.context === "embedded")!;
      expect(emb.elements).toBeGreaterThan(0); expect(emb.sizesPx).toEqual(expect.arrayContaining([11, 12]));
      expect(t.contexts.find((c) => c.context === "navigation")!.dominant?.fontSizePx).toBe(14);
      const sp = analyzeSpacing(snap);
      expect(sp.stats.embeddedExcluded).toBeGreaterThan(20);
      expect(sp.byContext.navigation?.length).toBeGreaterThan(0);
    });
  });
  it("keeps measured values next to any normalised scale", async () => {
    await withFixtures({ "/c": COMPOSITION_PAGE }, async (take) => {
      const sp = analyzeSpacing(await take("/c"));
      for (const n of sp.normalizedScale) expect(n.measuredPx.length).toBeGreaterThan(0);
      expect(sp.spacing.map((s) => s.px)).toEqual(expect.arrayContaining([24, 96]));
    });
  });
});

describe("Responsive V2: narrow viewport vs real device emulation", () => {
  it("separates the two and does not claim equivalence when a page lacks a viewport meta", async () => {
    const srv = await startFixtureServer({ "/nometa": NO_META, "/meta": WITH_META });
    const s = await openSession({ viewport: "desktop", policy: srv.policy });
    try {
      const out: Record<string, ReturnType<typeof compareDeviceVsNarrow>> = {};
      for (const p of ["/nometa", "/meta"]) {
        await navigate(s, srv.origin + p, 15000, srv.policy);
        await s.page.setViewportSize({ width: 390, height: 844 }); await s.page.waitForTimeout(200);
        const narrow = await extractSnapshot(s.page, { viewport: "mobile", maxElements: 2000, originalUrl: p, finalUrl: s.page.url() });
        const dev = await s.openDeviceContext("iPhone 13");
        try {
          await dev.page.goto(srv.origin + p); await dev.page.waitForTimeout(300);
          const dsnap = await extractSnapshot(dev.page, { viewport: "mobile", maxElements: 2000, originalUrl: p, finalUrl: dev.page.url(), emulation: "device" });
          expect(dsnap.emulation).toBe("device"); expect(narrow.emulation).toBe("narrow-viewport");
          out[p] = compareDeviceVsNarrow(dsnap, narrow, dev.profile);
        } finally { await dev.close(); }
      }
      expect(out["/nometa"]).toMatchObject({ hasViewportMeta: false, equivalentToNarrowViewport: false, layoutViewportWidthPx: 980 });
      expect(out["/nometa"]!.differences.join()).toMatch(/980px on the device profile vs 390px/);
      expect(out["/nometa"]!.differences.join()).toMatch(/h1 is 48px on the device profile and 24px in the narrow window/);
      expect(out["/meta"]).toMatchObject({ hasViewportMeta: true, layoutViewportWidthPx: 390, equivalentToNarrowViewport: true });
      expect(out["/meta"]!.note).toMatch(/does not make a resized desktop window a general substitute/);
    } finally { await s.close(); await srv.close(); }
  });
  it("compareResponsive carries an explicit methodology note and stays schema-valid", async () => {
    await withFixtures({ "/c": COMPOSITION_PAGE }, async (take) => {
      const r = compareResponsive({ desktop: await take("/c"), mobile: await take("/c", "mobile") });
      expect(() => ResponsiveAnalysisSchema.parse(r)).not.toThrow();
      expect(r.methodology.narrowViewport).toMatch(/NOT a real mobile device/);
    });
  });
});
