import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runAnalysis } from "@/engines/pipeline";
import { buildExportFiles, buildZip, EXPORT_FILE_NAMES } from "@/engines/export/bundle";
import { AnalysisResultSchema, type AnalysisResult } from "@/schemas/analysis";
import { JobQueue } from "@/lib/job-queue";
import { stagesForMode } from "@/schemas/common";
import { liveSessionCount } from "@/engines/browser/browser-engine";
import { COMPONENTS_PAGE, DARK_PAGE, LIGHT_PAGE } from "../fixtures/pages";
import { startFixtureServer, type FixtureServer } from "../helpers/server";

let srv: FixtureServer;
let deep: AnalysisResult, quick: AnalysisResult, dark: AnalysisResult;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dd-pipe-"));

async function run(p: string, mode: "quick" | "deep", name: string) {
  const q = new JobQueue();
  const id = q.enqueue(stagesForMode(mode), (ctx) => runAnalysis({ url: srv.origin + p, settings: { mode }, screenshotsDir: path.join(tmp, name), policy: srv.policy }, ctx));
  const snap = await q.wait(id);
  if (snap?.status !== "completed") throw new Error(`analysis ${name} ${snap?.status}: ${snap?.error}`);
  return { result: snap.result as AnalysisResult, snap };
}

beforeAll(async () => {
  srv = await startFixtureServer({ "/light": LIGHT_PAGE, "/comp": COMPONENTS_PAGE, "/dark": DARK_PAGE, "/slow": (_q, r) => { setTimeout(() => { r.writeHead(200); r.end("x"); }, 20000); }, "/err": (_q, r) => { r.writeHead(500); r.end("boom"); } });
  deep = (await run("/light", "deep", "deep")).result;
  quick = (await run("/comp", "quick", "quick")).result;
  dark = (await run("/dark", "quick", "dark")).result;
}, 180000);
afterAll(async () => { await srv.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

describe("pipeline", () => {
  it("produces schema-valid results and cleans up the browser", () => {
    expect(() => AnalysisResultSchema.parse(deep)).not.toThrow();
    expect(liveSessionCount()).toBe(0);
    expect(deep.meta.viewportsAnalyzed).toEqual(["desktop", "laptop", "tablet", "mobile"]);
    expect(deep.screenshots.map((s) => s.viewport)).toEqual(["desktop", "laptop", "tablet", "mobile"]);
    for (const s of deep.screenshots) expect(fs.existsSync(path.join(tmp, "deep", s.file))).toBe(true);
  });
  it("quick mode skips deep engines and says so honestly", () => {
    expect(quick.layout).toBeNull(); expect(quick.components).toBeNull(); expect(quick.responsive).toBeNull(); expect(quick.motion).toBeNull();
    expect(quick.meta.viewportsAnalyzed).toEqual(["desktop"]);
    const md = buildExportFiles(quick)["DESIGN.complete.md"];
    expect(md).toContain("not analysed in Quick Scan");
    expect(quick.tokens.unresolved.some((u) => u.path === "motion.*")).toBe(true);
  });
  it("reports real stage progress", async () => {
    const q = new JobQueue();
    const id = q.enqueue(stagesForMode("quick"), (ctx) => runAnalysis({ url: srv.origin + "/light", settings: { mode: "quick" }, screenshotsDir: path.join(tmp, "p"), policy: srv.policy }, ctx));
    const seen: number[] = [];
    q.subscribe((s) => { if (s.id === id) seen.push(s.progress.fraction); });
    const snap = await q.wait(id);
    expect(snap?.progress.completed).toEqual(stagesForMode("quick"));
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    expect(new Set(seen).size).toBeGreaterThanOrEqual(8);
  });
  it("collects component crops", () => {
    const crops = Object.values(quick.componentCrops);
    expect(crops.length).toBe(0); // quick has none
    expect(deep.componentCrops).toBeDefined();
  });
});

describe("token generation", () => {
  const get = (r: AnalysisResult, p: string) => r.tokens.tokens.find((t) => t.path === p);
  it("creates semantic tokens with provenance and traceable sources", () => {
    expect(get(deep, "color.brand.primary")).toMatchObject({ css: "#3b82f6", provenance: "inferred" });
    expect(get(deep, "color.background.default")?.css).toBe("#ffffff");
    expect(get(deep, "typography.heading.h1")).toMatchObject({ type: "typography", value: expect.objectContaining({ fontSize: "64px", fontWeight: 800, letterSpacing: "-1.5px" }) });
    expect(get(deep, "motion.duration.normal")?.css ?? get(deep, "motion.duration.fast")?.css).toBeDefined();
    expect(get(deep, "radius.card")?.css).toBe("16px");
    expect(get(deep, "radius.button")?.css).toBe("8px");
    expect(get(deep, "shadow.card")?.css).toContain("rgba(15, 23, 42, 0.08)");
    expect(get(deep, "breakpoint.md")?.css).toBe("48rem");
    for (const t of deep.tokens.tokens) { expect(t.source.engine).toBeTruthy(); expect(["observed", "derived", "inferred", "unknown"]).toContain(t.provenance); }
  });
  it("lists unresolved tokens instead of inventing them", () => {
    const paths = deep.tokens.unresolved.map((u) => u.path);
    expect(paths).toEqual(expect.arrayContaining(["color.status.info"]));
    expect(get(deep, "color.status.info")).toBeUndefined();
  });
  it("derives dark-mode variants from the site's own CSS variables", () => {
    const bg = get(dark, "color.background.default");
    expect(bg?.css).toBe("#0a0a0a");
    expect(bg?.modes?.light).toBeDefined();
    expect(dark.tokens.theme.hasDarkVariant).toBe(true);
  });
});

describe("exports", () => {
  const files = () => buildExportFiles(deep);
  it("produces all files", () => { expect(Object.keys(files()).sort()).toEqual([...EXPORT_FILE_NAMES].sort()); });
  it("DESIGN.complete.md (full profile) contains every required section, tables, code blocks and tokens", () => {
    const md = files()["DESIGN.complete.md"];
    for (const h of ["Design System", "Overview", "Source & Analysis Metadata", "Design Principles", "Visual Identity", "Color Palette", "Semantic Colors", "Typography", "Typography Scale", "Spacing & Shape", "Layout & Grid", "Responsive Design", "Borders & Shadows", "Gradients & Visual Effects", "Components", "Component Variants", "Interaction States", "Iconography", "Motion & Animation", "Accessibility Observations", "Guidelines", "Do", "Don't", "Design Tokens", "CSS Variables", "Tailwind CSS v4", "Implementation Guidelines", "AI Coding Instructions", "Data Provenance", "Analysis Limitations"]) expect(md, h).toMatch(new RegExp(`^#{1,3} ${h.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "m"));
    expect(md).toContain("```css"); expect(md).toContain("| Role |"); expect(md).toContain("`color.brand.primary`");
    expect(md).toContain("#3b82f6");
    expect(md).toMatch(/Major sections use 96px vertical padding/);
    expect(md).not.toMatch(/undefined|NaN|\[object Object\]/);
  });
  it("does not describe features that were not detected", () => {
    const md = files()["DESIGN.complete.md"];
    expect(md).toContain("No coloured glow shadows (none observed)");
    expect(md).not.toContain("Frosted-glass");
    expect(md).toMatch(/modal|tooltip/); // listed under "Not detected"
  });
  it("Turkish output is generated on request", () => {
    const tr = buildExportFiles(deep, "tr")["DESIGN.complete.md"];
    expect(tr).toContain("## Renk Paleti"); expect(tr).toContain("## Yapmayın".replace("## ", "### ")); expect(tr).toContain("Tasarım Sistemi");
  });
  it("design-tokens.json follows the DTCG structure", () => {
    const j = JSON.parse(files()["design-tokens.json"]);
    expect(j.color.brand.primary).toMatchObject({ $type: "color", $value: "#3b82f6" });
    expect(j.color.brand.primary.$extensions.designdna).toMatchObject({ provenance: "inferred", source: { engine: "colors" } });
    expect(j.typography.heading.h1.$type).toBe("typography");
    expect(j.typography.heading.h1.$value).toMatchObject({ fontSize: "64px" });
    expect(j.shadow.card.$type).toBe("shadow");
    expect(j.motion.easing).toBeDefined();
    const walk = (n: Record<string, unknown>, path: string[] = []): string[] => Object.entries(n).flatMap(([k, v]) => k.startsWith("$") ? [] : v && typeof v === "object" && "$value" in (v as object) ? [[...path, k].join(".")] : walk(v as Record<string, unknown>, [...path, k]));
    expect(walk(j).sort()).toEqual(deep.tokens.tokens.map((t) => t.path).sort());
  });
  it("all outputs agree: every token value appears in JSON, CSS and DESIGN.md", () => {
    const f = files();
    for (const t of deep.tokens.tokens) {
      expect(f["variables.css"], t.path).toContain(t.css.split(" ").slice(t.type === "typography" ? 2 : 0).join(" ").slice(0, 40).split("\n")[0]!);
      if (!/^(color\.palette\.|gradient\.|typography\.size\.)/.test(t.path)) expect(f["DESIGN.complete.md"], t.path).toContain(`\`${t.path}\``);
    }
    // DESIGN.md carries excerpts of the CSS, every excerpt line must exist verbatim in the full files
    const lines = (md: string, lang: string) => [...md.matchAll(new RegExp("```" + lang + "\\n([\\s\\S]*?)```", "g"))].flatMap((m) => m[1]!.split("\n")).map((l) => l.trim()).filter((l) => l.startsWith("--"));
    for (const l of lines(f["DESIGN.complete.md"], "css")) expect(f["variables.css"] + f["tailwind.css"], l).toContain(l);
  });
  it("tailwind.css is Tailwind v4 CSS-first and really compiles", async () => {
    const css = files()["tailwind.css"];
    expect(css).toContain('@import "tailwindcss";'); expect(css).toContain("@theme {"); expect(css).not.toMatch(/module\.exports|tailwind\.config/);
    const inline = `@source inline("bg-brand-primary text-text-primary bg-background-default rounded-card shadow-card font-body text-lg p-section");\n`;
    const dir = path.resolve("tests/.tmp"); fs.mkdirSync(dir, { recursive: true });
    const from = path.join(dir, "in.css");
    const out = await postcss([tailwind()]).process(css + "\n" + inline, { from });
    fs.rmSync(dir, { recursive: true, force: true });
    expect(out.css).toContain("--color-brand-primary: #3b82f6");
    expect(out.css).toMatch(/\.bg-brand-primary\s*\{[^}]*background-color:\s*var\(--color-brand-primary\)/);
    expect(out.css).toMatch(/\.rounded-card\s*\{[^}]*border-radius:\s*var\(--radius-card\)/);
    expect(out.css).toMatch(/\.shadow-card/);
    expect(out.css).toMatch(/\.text-text-primary/);
  });
  it("dark/light themes compile via @theme inline", async () => {
    const css = buildExportFiles(dark)["tailwind.css"];
    expect(css).toContain("@theme inline {"); expect(css).toContain("@custom-variant");
    const dir = path.resolve("tests/.tmp2"); fs.mkdirSync(dir, { recursive: true });
    const out = await postcss([tailwind()]).process(css + `\n@source inline("bg-background-default");`, { from: path.join(dir, "in.css") });
    fs.rmSync(dir, { recursive: true, force: true });
    expect(out.css).toMatch(/\.bg-background-default\s*\{[^}]*var\(--dd-color-background-default\)/);
    expect(out.css).toMatch(/--dd-color-background-default/);
  });
  it("ZIP contains every file and screenshots, with safe names", async () => {
    const buf = await buildZip(deep, path.join(tmp, "deep"));
    const zip = await JSZip.loadAsync(buf);
    const names = Object.keys(zip.files);
    for (const n of EXPORT_FILE_NAMES) expect(names).toContain(n);
    expect(names.filter((n) => n.startsWith("screenshots/") && n.endsWith(".webp")).length).toBeGreaterThanOrEqual(4);
    expect(names.every((n) => !n.includes("..") && !n.startsWith("/"))).toBe(true);
    expect(await zip.file("DESIGN.md")!.async("string")).toBe(files()["DESIGN.md"]);
  });
});

describe("failure handling", () => {
  it("blocks private targets before any browser starts", async () => {
    const q = new JobQueue();
    const id = q.enqueue(stagesForMode("quick"), (ctx) => runAnalysis({ url: "http://169.254.169.254/", screenshotsDir: path.join(tmp, "x") }, ctx));
    const s = await q.wait(id);
    expect(s?.status).toBe("failed"); expect(s?.error).toMatch(/blocked/i);
    expect(liveSessionCount()).toBe(0);
  });
  it("fails with a clear message on timeout and cleans up", async () => {
    const q = new JobQueue();
    const id = q.enqueue(stagesForMode("quick"), (ctx) => runAnalysis({ url: srv.origin + "/slow", settings: { timeoutMs: 5000 }, screenshotsDir: path.join(tmp, "t"), policy: srv.policy }, ctx));
    const s = await q.wait(id);
    expect(s?.status).toBe("failed"); expect(s?.error).toMatch(/timeout/i);
    expect(liveSessionCount()).toBe(0);
  }, 60000);
  it("handles HTTP errors without crashing", async () => {
    const q = new JobQueue();
    const id = q.enqueue(stagesForMode("quick"), (ctx) => runAnalysis({ url: srv.origin + "/err", screenshotsDir: path.join(tmp, "e"), policy: srv.policy }, ctx));
    const s = await q.wait(id);
    expect(["completed", "failed"]).toContain(s?.status);
    expect(liveSessionCount()).toBe(0);
  });
  it("cancels a running analysis and releases the browser", async () => {
    const q = new JobQueue();
    const id = q.enqueue(stagesForMode("deep"), (ctx) => runAnalysis({ url: srv.origin + "/light", settings: { mode: "deep" }, screenshotsDir: path.join(tmp, "c"), policy: srv.policy }, ctx));
    await new Promise((r) => setTimeout(r, 1500));
    q.cancel(id);
    const s = await q.wait(id);
    expect(s?.status).toBe("cancelled");
    await new Promise((r) => setTimeout(r, 500));
    expect(liveSessionCount()).toBe(0);
  }, 60000);
});
