import { beforeAll, describe, expect, it } from "vitest";
import { analyzeComposition } from "@/engines/composition/analyze";
import { buildBlueprintMd } from "@/engines/composition/blueprint";
import { CompositionSchema, type Composition } from "@/engines/composition/types";
import { detectComponents } from "@/engines/components/detect";
import { COMPOSITION_PAGE, LINEAR_LIKE, MONO_PAGE } from "../fixtures/semantic";
import { withFixtures } from "../helpers/snapshots";

let c: Composition, mono: Composition, lin: Composition;
beforeAll(async () => {
  await withFixtures({ "/c": COMPOSITION_PAGE, "/m": MONO_PAGE, "/l": LINEAR_LIKE }, async (take) => {
    const snaps = { desktop: await take("/c"), laptop: await take("/c", "laptop"), tablet: await take("/c", "tablet"), mobile: await take("/c", "mobile") };
    c = analyzeComposition({ snaps, components: detectComponents(snaps.desktop) });
    const m = await take("/m"); mono = analyzeComposition({ snaps: { desktop: m }, components: detectComponents(m) });
    const l = await take("/l"); lin = analyzeComposition({ snaps: { desktop: l }, components: detectComponents(l) });
  });
}, 120000);

describe("Composition Engine", () => {
  it("is schema-valid", () => { expect(() => CompositionSchema.parse(c)).not.toThrow(); expect(() => CompositionSchema.parse(mono)).not.toThrow(); });
  it("detects each section type present, in order, with evidence", () => {
    const types = c.sections.map((s) => s.type);
    expect(types).toEqual(["header", "hero", "logo-strip", "feature-grid", "statistics", "pricing", "faq", "cta-section", "footer"]);
    for (const s of c.sections) { expect(s.evidence.length).toBeGreaterThan(0); expect(s.provenance).toBe("inferred"); expect(s.confidence).toBeGreaterThan(0.3); }
    expect(c.map).toBe(types.join(" → "));
    expect(c.pageKind.kind).toBe("landing");
  });
  it("measures section geometry exactly", () => {
    const hero = c.sections.find((s) => s.type === "hero")!;
    expect(hero.heading).toMatchObject({ tag: "h1", fontSizePx: 60, widthPx: 760 });
    expect(hero.align.heading).toBe("center"); expect(hero.align.content).toBe("center");
    expect(hero.paddingTopPx).toBe(120); expect(hero.textWidthPx).toBe(560);
    const feat = c.sections.find((s) => s.type === "feature-grid")!;
    expect(feat.grid).toMatchObject({ kind: "grid", columns: 3, gapPx: 24 }); expect(feat.contentMaxWidthPx).toBe(1152);
    expect(c.sections.find((s) => s.type === "statistics")!.background).toMatchObject({ css: "#111111", kind: "solid", differsFromPage: true });
    expect(c.sections.find((s) => s.type === "statistics")!.fullWidthBackground).toBe(true); // full-width background, constrained content
    expect(c.sections.find((s) => s.type === "footer")!.grid.columns).toBe(4);
    expect(c.sections.find((s) => s.type === "faq")!.evidence.join()).toMatch(/3 <details>/);
  });
  it("detects the header: sticky, 64px, logo left, nav centre, CTA right, bottom border; mobile hides nav and the menu is unknown", () => {
    const h = c.header;
    expect(h).toMatchObject({ present: true, heightPx: 64, position: "sticky", containerWidthPx: 1152 });
    expect(h.logo!.placement).toBe("left"); expect(h.navigation!).toMatchObject({ placement: "center", itemCount: 3, itemGapPx: 24, fontSizePx: 14 });
    expect(h.cta!.placement).toBe("right"); expect(h.borderBottom).toMatch(/^1px solid #e5e5e5/);
    expect(h.mobile).toMatchObject({ analysed: true, navLinksVisible: 0, menuContent: "unknown" });
  });
  it("derives semantic responsive transformations", () => {
    const t = c.transformations.map((x) => `${x.viewport}|${x.scope}|${x.change}`).join("\n");
    expect(t).toMatch(/mobile\|feature-grid\|3-column layout becomes a single column/);
    expect(t).toMatch(/mobile\|hero\|heading shrinks from 60px to 36px/);
    expect(t).toMatch(/mobile\|header\|desktop navigation links are no longer laid out/);
    expect(t).toMatch(/mobile\|hero\|vertical padding changes from 120px to 64px/);
    expect(t).toMatch(/mobile\|page\|page gutters become narrower/);
    expect(c.sections.find((s) => s.type === "feature-grid")!.responsive.some((r) => r.startsWith("mobile:"))).toBe(true);
  });
  it("does not assume SaaS patterns: a minimal page gets honest, low-evidence sections", () => {
    expect(mono.sections.every((s) => s.type !== "pricing" && s.type !== "feature-grid" && s.type !== "testimonial")).toBe(true);
    expect(mono.pageKind.kind).not.toBe("storefront");
  });
  it("embedded product UI is a visual anchor, not a feature grid or brand", () => {
    expect(lin.hierarchy.embeddedRegions).toBe(1);
    expect(lin.hierarchy.visualAnchors[0]!.kind).toBe("embedded-product-ui");
    expect(lin.sections.some((s) => s.type === "product-showcase")).toBe(true);
    expect(lin.hierarchy.dominantHeading!.fontSizePx).toBe(64);
  });
  it("blueprint describes structure from measurements and carries no page text", () => {
    const md = buildBlueprintMd(c);
    expect(md).toContain("Sticky".toLowerCase().slice(0, 0) + "sticky positioning, 64px height, 1152px content container");
    expect(md).toContain("centre".slice(0, 0) + "center-aligned H1 at 60px, 760px wide");
    expect(md).toContain("3-column grid, 24px gap");
    expect(md).not.toMatch(/Build calmer software|Everything you need/);
  });
});

describe("framework-style wrappers (found on real sites)", () => {
  it("sections are found through display:contents wrappers and a single tall app wrapper", async () => {
    const page = `<!doctype html><html><head><style>body{margin:0;font:16px system-ui}.w{display:contents}main{display:block}section{padding:260px 24px}h2{font-size:40px;margin:0}.alt{background:#f5f5f5}</style></head>
<body><div id="__next" class="w"><div class="w"><header style="position:fixed;top:0;left:0;right:0;height:64px;background:#fff;display:flex;align-items:center;padding:0 24px"><a href="/a">One</a><a href="/b">Two</a></header>
<main style="margin-top:120px"><div class="w"><section><h1 style="font-size:60px;margin:0">Hero</h1><p>copy copy copy copy copy copy</p><button>Go</button></section></div><section class="alt"><h2>Features</h2><p>copy copy copy copy copy copy copy</p></section><section><h2>More</h2><p>copy copy copy copy copy copy copy copy</p></section></main>
<footer style="background:#111;color:#ccc;padding:40px"><a href="/1">1</a><a href="/2">2</a><a href="/3">3</a><a href="/4">4</a><a href="/5">5</a><a href="/6">6</a><a href="/7">7</a><a href="/8">8</a></footer></div></div></body></html>`;
    await withFixtures({ "/w": page }, async (take) => {
      const s = await take("/w");
      const out = analyzeComposition({ snaps: { desktop: s }, components: detectComponents(s) });
      expect(out.sections.length).toBeGreaterThanOrEqual(4);
      expect(out.sections.map((x) => x.type)).toEqual(expect.arrayContaining(["hero", "footer"]));
      expect(out.header.present).toBe(true);
    });
  });
});
