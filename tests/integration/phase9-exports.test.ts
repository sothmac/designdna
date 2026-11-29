import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import sharp from "sharp";
import postcss from "postcss";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runAnalysis } from "@/engines/pipeline";
import { buildExportFiles, buildZip, EXPORT_FILE_NAMES } from "@/engines/export/bundle";
import { estimateTokens, PROFILE_BUDGETS, TOKEN_ESTIMATE_METHOD } from "@/engines/export/profiles";
import { buildReferenceHtml } from "@/engines/reference/sheet";
import { renderReferencePng } from "@/engines/reference/render";
import { AnalysisResultSchema, type AnalysisResult } from "@/schemas/analysis";
import { JobQueue } from "@/lib/job-queue";
import { stagesForMode } from "@/schemas/common";
import { liveSessionCount } from "@/engines/browser/browser-engine";
import { COMPOSITION_PAGE, LINEAR_LIKE, MONO_PAGE } from "../fixtures/semantic";
import { HOSTILE_PAGE } from "../fixtures/pages";
import { startFixtureServer, type FixtureServer } from "../helpers/server";

let srv: FixtureServer; let deep: AnalysisResult, quick: AnalysisResult, lin: AnalysisResult, mono: AnalysisResult, evil: AnalysisResult;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dd-p9-"));
const run = async (p: string, mode: "quick" | "deep", name: string) => {
  const q = new JobQueue(); const id = q.enqueue(stagesForMode(mode), (c) => runAnalysis({ url: srv.origin + p, settings: { mode }, screenshotsDir: path.join(tmp, name), policy: srv.policy }, c));
  const s = await q.wait(id); if (s?.status !== "completed") throw new Error(`${name}: ${s?.error}`); return s.result as AnalysisResult;
};
beforeAll(async () => {
  srv = await startFixtureServer({ "/land": COMPOSITION_PAGE, "/lin": LINEAR_LIKE, "/mono": MONO_PAGE, "/evil": HOSTILE_PAGE });
  deep = await run("/land", "deep", "deep"); quick = await run("/land", "quick", "quick"); lin = await run("/lin", "deep", "lin"); mono = await run("/mono", "quick", "mono"); evil = await run("/evil", "deep", "evil");
}, 240000);
afterAll(async () => { await srv.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

describe("Export package V2", () => {
  it("analysis results carry schema version 2 and the new engines; quick scans include composition/recipes too", () => {
    for (const r of [deep, quick, lin, mono]) { expect(() => AnalysisResultSchema.parse(r)).not.toThrow(); expect(r.schemaVersion).toBe(2); expect(r.semanticColors).not.toBeNull(); expect(r.composition).not.toBeNull(); expect(r.recipes).not.toBeNull(); }
    expect(deep.responsive!.deviceEmulation).toMatchObject({ profile: "iPhone 13" });
    expect(deep.responsive!.methodology.narrowViewport).toMatch(/NOT a real mobile device/);
    expect(deep.composition!.sections.some((s) => s.screenshot)).toBe(true); // section crops captured in deep scans
    expect(liveSessionCount()).toBe(0);
  });
  it("emits every file in the package and the reference PNG goes into the ZIP", async () => {
    const f = buildExportFiles(deep);
    expect(Object.keys(f).sort()).toEqual([...EXPORT_FILE_NAMES].sort());
    for (const n of EXPORT_FILE_NAMES) expect(f[n].length, n).toBeGreaterThan(50);
    const png = fs.readFileSync(path.join(tmp, "deep", "design-reference.png"));
    expect(png.subarray(0, 4).toString("hex")).toBe("89504e47");
    const meta = await sharp(png).metadata(); expect(meta.width).toBeGreaterThanOrEqual(1280); expect(meta.height).toBeGreaterThan(900);
    const zip = await JSZip.loadAsync(await buildZip(deep, path.join(tmp, "deep"), undefined, png));
    const names = Object.keys(zip.files);
    for (const n of [...EXPORT_FILE_NAMES, "design-reference.png"]) expect(names, n).toContain(n);
    expect(names.some((n) => n.startsWith("screenshots/sections/"))).toBe(true);
    expect(names.filter((n) => n === "screenshots/design-reference.png").length).toBe(0); // not duplicated
  });
  it("profiles respect the token budgets (estimated) and nest: compact < standard < complete", () => {
    for (const r of [deep, quick, lin, mono]) {
      const f = buildExportFiles(r);
      const c = estimateTokens(f["DESIGN.compact.md"]), s = estimateTokens(f["DESIGN.md"]), x = estimateTokens(f["DESIGN.complete.md"]);
      expect(c, "compact").toBeLessThanOrEqual(PROFILE_BUDGETS.compact.max!); expect(s, "standard").toBeLessThanOrEqual(PROFILE_BUDGETS.standard.max!);
      expect(c).toBeLessThan(s); expect(s).toBeLessThan(x);
      expect(f["DESIGN.md"]).toContain(TOKEN_ESTIMATE_METHOD);       // the estimate method is always named
      expect(f["DESIGN.md"]).toMatch(/Estimated size: ~\d+ tokens/);
    }
  });
  it("Standard keeps the decision brief first and stays site-specific (different sites → different rules)", () => {
    const a = buildExportFiles(lin)["DESIGN.md"], b = buildExportFiles(deep)["DESIGN.md"], m = buildExportFiles(mono)["DESIGN.md"];
    expect(a.indexOf("## Decision brief")).toBeLessThan(a.indexOf("## Color semantics"));
    expect(a).toContain("Monochrome"); expect(a).not.toMatch(/Brand colour/);
    expect(m).toMatch(/Brand is \*\*monochrome\*\*/);
    const lines = (t: string) => new Set(t.split("\n").filter((l) => /^- \*\*/.test(l)));
    const shared = [...lines(a)].filter((l) => lines(b).has(l));
    expect(shared.length).toBeLessThanOrEqual(1);
    expect(b).toMatch(/Header: sticky|\*\*Header\*\*/); expect(b).toContain("feature-grid");
    expect(b).toMatch(/3 columns, 24px gap/);
  });
  it("monochrome / white-CTA design systems are represented without inventing a brand hue", () => {
    expect(lin.semanticColors!.brandMode).toBe("monochrome");
    const t = (p: string) => lin.tokens.tokens.find((x) => x.path === p)?.css;
    expect(t("color.action.primary.background")).toBe("#e5e5e6");
    expect(t("color.action.primary.foreground")).toBe("#08090a");
    expect(lin.tokens.unresolved.map((u) => u.path)).toEqual(expect.arrayContaining(["color.brand.secondary", "color.brand.accent"]));
    expect(lin.composition!.hierarchy.embeddedRegions).toBe(1);
  });
  it("outputs are consistent: every non-alias token is in JSON, variables.css and tailwind.css; Complete lists them all", () => {
    const f = buildExportFiles(deep); const j = JSON.parse(f["design-tokens.json"]);
    const css = postcss.parse(f["variables.css"]); const vars = new Set<string>(); css.walkDecls((d) => { vars.add(d.prop); });
    for (const t of deep.tokens.tokens) {
      const parts = t.path.split("."); let n = j; for (const p of parts) n = n?.[p]; expect(n?.$value, t.path).toBeDefined();
      if (t.type !== "typography") expect(vars.has(`--${t.path.replace(/\./g, "-")}`), t.path).toBe(true);
      if (!t.alias && !/^(color\.palette\.|gradient\.|typography\.size\.)/.test(t.path)) expect(f["DESIGN.complete.md"], t.path).toContain(`\`${t.path}\``);
    }
    const rj = JSON.parse(f["component-recipes.json"]); expect(rj.recipes.length).toBe(deep.recipes!.recipes.length);
    expect(JSON.parse(f["composition.json"]).sections.length).toBe(deep.composition!.sections.length);
    const hex = deep.semanticColors!.roles.find((r) => r.path === "action.primary.background")!.value;
    for (const n of ["DESIGN.md", "DESIGN.compact.md", "DESIGN.complete.md", "variables.css", "tailwind.css", "design-tokens.json"] as const) expect(f[n].toLowerCase(), n).toContain(hex.toLowerCase());
  });
  it("Turkish profiles are generated and consistent", () => {
    const tr = buildExportFiles(deep, "tr");
    expect(tr["DESIGN.md"]).toContain("## Karar özeti"); expect(tr["DESIGN.compact.md"]).toContain("## Özet"); expect(tr["DESIGN.complete.md"]).toContain("## Sayfa Kompozisyonu");
  });
});

describe("regressions found while reviewing Phase 9 output", () => {
  it("a near-black filled CTA beats a white fill for 'primary' (neutral chroma ties are not decided by float noise)", () => {
    const p = deep.recipes!.recipes.find((r) => r.type === "primary-cta")!;
    expect(p.background).toBe("rgb(17, 17, 17)"); expect(p.instances).toBeGreaterThanOrEqual(5);
    expect(deep.recipes!.recipes.find((r) => r.type === "secondary-cta")!.background).toBe("rgb(255, 255, 255)");
  });
  it("the dark band is the INVERSE surface; the default surface is a light neutral; inverse-legible greys are not 'muted'", () => {
    const v = (p: string) => deep.semanticColors!.roles.find((r) => r.path === p)?.value;
    expect(v("surface.inverse")).toBe("#111111"); expect(v("surface.default")).not.toBe("#111111");
    expect(v("text.muted")).not.toBe("#bbbbbb");
  });
  it("standard/compact print colours as hex (not rgb()) and never show a 0px button gap", () => {
    const f = buildExportFiles(deep);
    expect(f["DESIGN.md"]).not.toMatch(/bg rgb\(/); expect(f["DESIGN.md"]).not.toMatch(/0px between buttons/);
  });
});

describe("Reference sheet", () => {
  it("is static, self-contained and safe: no scripts, no remote references, CSP forbids both", () => {
    const html = buildReferenceHtml(evil);
    expect(html).toContain("Content-Security-Policy"); expect(html).not.toMatch(/<script/i); expect(html).not.toMatch(/\bon[a-z]+\s*=/i);
    expect(html).not.toMatch(/https?:\/\//i); expect(html).not.toContain("evil.test"); expect(html).not.toMatch(/url\s*\(/i);
    const clean = buildReferenceHtml(deep);
    for (const needle of ["Semantic colors", "Typography hierarchy", "Spacing scale", "Radius", "Buttons", "Shadows", "Gradients", "Motion", "Header recipe", "Page composition"]) expect(clean).toContain(needle);
    expect(clean).toContain(deep.semanticColors!.roles.find((r) => r.path === "action.primary.background")!.value);
  });
  it("renders to PNG offline and marks unsupported parts honestly", async () => {
    const png = await renderReferencePng(buildReferenceHtml(mono));
    expect((await sharp(png).metadata()).format).toBe("png");
    expect(buildReferenceHtml(mono)).toMatch(/not detected|no gradients observed|no shadow tokens/);
    expect(liveSessionCount()).toBe(0);
  });
});

describe("compatibility with analyses saved before Phase 9", () => {
  const old = path.resolve("benchmark-phase8/duolingo.com/deep/analysis.json");
  it.skipIf(!fs.existsSync(old))("a Phase 8 analysis.json still parses, defaults the new fields, and exports with an explicit notice", () => {
    const r = AnalysisResultSchema.parse(JSON.parse(fs.readFileSync(old, "utf8")));
    expect(r.schemaVersion).toBe(1); expect(r.semanticColors).toBeNull(); expect(r.composition).toBeNull(); expect(r.recipes).toBeNull();
    const f = buildExportFiles(r);
    expect(f["DESIGN.md"]).toContain("created before Phase 9");
    expect(f["composition.json"]).toContain('"available": false'); expect(f["component-recipes.md"]).toContain("Re-analyze");
    expect(f["DESIGN.md"]).toContain("## Color semantics"); // falls back to the legacy role list
    expect(estimateTokens(f["DESIGN.md"])).toBeLessThanOrEqual(PROFILE_BUDGETS.standard.max!);
  });
});
