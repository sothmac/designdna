import { describe, expect, it } from "vitest";
import { analyzeCssVariables, CssVariablesSchema } from "@/engines/stylesheets/variables";
import { captureScreenshot } from "@/engines/browser/screenshots";
import { navigate, openSession } from "@/engines/browser/browser-engine";
import { DARK_PAGE, LIGHT_PAGE, TAILWIND_V4_PAGE } from "../fixtures/pages";
import { withFixtures } from "../helpers/snapshots";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startFixtureServer } from "../helpers/server";

describe("CSS variable extraction", () => {
  it("extracts authored + resolved values, kinds, themes and tailwind v4 signals", async () => {
    await withFixtures({ "/l": LIGHT_PAGE, "/d": DARK_PAGE, "/t": TAILWIND_V4_PAGE }, async (take) => {
      const l = analyzeCssVariables(await take("/l"));
      expect(() => CssVariablesSchema.parse(l)).not.toThrow();
      const brand = l.variables.find((v) => v.name === "--brand")!;
      expect(brand).toMatchObject({ authored: "#3b82f6", resolved: "#3b82f6", kind: "color", hex: "#3b82f6", mode: "default" });
      expect(l.variables.find((v) => v.name === "--radius")).toMatchObject({ kind: "length", resolved: "12px" });
      expect(l.variables.find((v) => v.name === "--font-sans")!.kind).toBe("font-family");
      expect(l.tailwindV4.detected).toBe(false);

      const d = analyzeCssVariables(await take("/d"));
      expect(d.themes.dark).toContain("--background");
      expect(d.themes.darkSelectors).toContain(".dark");
      expect(d.variables.find((v) => v.name === "--background" && v.mode === "dark")!.kind).toBe("color");

      const t = analyzeCssVariables(await take("/t"));
      expect(t.tailwindV4.detected).toBe(true);
      expect(t.tailwindV4.namespaces).toEqual(expect.arrayContaining(["color", "spacing", "radius"]));
    });
  });
});

describe("screenshots", () => {
  it("writes an optimised WebP to disk (not a DB blob)", async () => {
    const srv = await startFixtureServer({ "/": LIGHT_PAGE });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dd-shot-"));
    const s = await openSession({ viewport: "desktop", policy: srv.policy });
    try {
      await navigate(s, srv.origin + "/", 20000, srv.policy);
      const r = await captureScreenshot(s.page, dir, "desktop", "viewport");
      expect(fs.existsSync(r.file)).toBe(true);
      expect(r.file.endsWith(".webp")).toBe(true);
      expect(r.width).toBe(1440);
      expect(r.bytes).toBeLessThan(400_000);
    } finally { await s.close(); await srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
  });
});
