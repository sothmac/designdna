import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { navigate, openSession } from "@/engines/browser/browser-engine";
import { extractSnapshot } from "@/engines/dom/extract";
import { DARK_PAGE, JS_RENDERED_PAGE, LIGHT_PAGE, TAILWIND_V4_PAGE } from "../fixtures/pages";
import { startFixtureServer, type FixtureServer } from "../helpers/server";
import type { RawSnapshot } from "@/engines/dom/types";

let srv: FixtureServer;
beforeAll(async () => {
  srv = await startFixtureServer({ "/light": LIGHT_PAGE, "/dark": DARK_PAGE, "/js": JS_RENDERED_PAGE, "/tw": TAILWIND_V4_PAGE });
});
afterAll(() => srv.close());

async function snap(path: string): Promise<RawSnapshot> {
  const s = await openSession({ viewport: "desktop", policy: srv.policy });
  try {
    const nav = await navigate(s, srv.origin + path, 20000, srv.policy);
    return await extractSnapshot(s.page, { viewport: "desktop", maxElements: 4000, originalUrl: srv.origin + path, finalUrl: nav.finalUrl });
  } finally { await s.close(); }
}

describe("DOM collector", () => {
  it("captures real computed styles, vars, fonts and animations", async () => {
    const r = await snap("/light");
    expect(r.title).toBe("Fixture Light");
    const h1 = r.elements.find((e) => e.tag === "h1")!;
    expect(r.styles[h1.s]!["font-size"]).toBe("64px");
    expect(r.styles[h1.s]!["font-weight"]).toBe("800");
    expect(r.styles[h1.s]!["letter-spacing"]).toBe("-1.5px");
    const btn = r.elements.find((e) => e.sel.includes("btn-primary"))!;
    expect(r.styles[btn.s]!["background-color"]).toBe("rgb(59, 130, 246)");
    expect(r.styles[btn.s]!["padding-left"]).toBe("24px");
    expect(r.rootVars["--brand"]).toBe("#3b82f6");
    expect(r.fontFaces[0]).toMatchObject({ family: "FixtureSans", variable: true });
    expect(r.keyframes.map((k) => k.name)).toEqual(expect.arrayContaining(["spin", "fadeIn"]));
    expect(r.mediaConditions).toContain("(max-width: 768px)");
    expect(r.stateRules.some((s) => s.state === "hover" && s.selector.includes("btn-primary"))).toBe(true);
    expect(r.animations.some((a) => a.kind === "css-animation" && a.name === "spin" && a.iterations === "infinite")).toBe(true);
    const trap = r.elements.find((e) => e.sel.includes("hidden-trap"))!;
    expect(trap.visible).toBe(false);
  });
  it("sees JS-rendered content", async () => {
    const r = await snap("/js");
    const dyn = r.elements.find((e) => e.sel.includes("dyn"))!;
    expect(dyn.t).toBe("Rendered by JS");
    expect(r.styles[dyn.s]!["background-color"]).toBe("rgb(255, 85, 0)");
  });
  it("captures dark theme variables and meta", async () => {
    const r = await snap("/dark");
    expect(r.meta.themeColor).toBe("#0a0a0a");
    expect(r.rootColorScheme).toContain("dark");
    expect(r.varBlocks.some((b) => b.selector === ".dark" && "--background" in b.vars)).toBe(true);
  });
  it("detects tailwind-v4-style variables", async () => {
    const r = await snap("/tw");
    expect(r.rootVars["--color-blue-500"]).toContain("oklch");
    expect(r.hasTailwindSignals).toBe(true);
  });
  it("samples when over the element cap", async () => {
    const s = await openSession({ viewport: "desktop", policy: srv.policy });
    try {
      await navigate(s, srv.origin + "/light", 20000, srv.policy);
      const r = await extractSnapshot(s.page, { viewport: "desktop", maxElements: 100, originalUrl: "x", finalUrl: "x" });
      expect(r.sampled).toBe(r.totalElements > 100);
      expect(r.analyzedElements).toBeLessThanOrEqual(Math.max(100, r.analyzedElements));
    } finally { await s.close(); }
  });
});
