import { beforeAll, describe, expect, it } from "vitest";
import { buildRecipes, RecipeSetSchema, type RecipeSet } from "@/engines/components/recipes";
import { buildRecipesMd } from "@/engines/export/recipes-md";
import { analyzeComposition } from "@/engines/composition/analyze";
import { detectComponents } from "@/engines/components/detect";
import { observeInteractions } from "@/engines/interactions/observe";
import { openSession, navigate } from "@/engines/browser/browser-engine";
import { extractSnapshot } from "@/engines/dom/extract";
import { COMPONENTS_PAGE } from "../fixtures/pages";
import { COMPOSITION_PAGE } from "../fixtures/semantic";
import { startFixtureServer } from "../helpers/server";
import postcss from "postcss";

let comp: RecipeSet, land: RecipeSet, noisy: RecipeSet;
const NOISY = `<!doctype html><html><head><title>N</title><style>body{margin:0;font:16px system-ui}.btn{padding:10px 20px;border-radius:6px;background:#111;color:#fff;border:0}.grecaptcha-badge{width:70px;height:60px;border-radius:8px;box-shadow:0 0 5px #000;background:#fff;display:inline-block}#cookie-consent .btn{background:#06c}</style></head>
<body><button class="btn">Go</button> <button class="btn">Go</button><div class="grecaptcha-badge">protected <button class="btn" style="background:#444">Verify</button></div><div id="cookie-consent"><button class="btn">Accept</button></div></body></html>`;

beforeAll(async () => {
  const srv = await startFixtureServer({ "/comp": COMPONENTS_PAGE, "/land": COMPOSITION_PAGE, "/noisy": NOISY });
  const grab = async (path: string, vp: "desktop" | "mobile" = "desktop", fn?: (s: Awaited<ReturnType<typeof openSession>>, r: Awaited<ReturnType<typeof extractSnapshot>>) => Promise<void>) => {
    const s = await openSession({ viewport: vp, policy: srv.policy });
    try { const nav = await navigate(s, srv.origin + path, 20000, srv.policy); const r = await extractSnapshot(s.page, { viewport: vp, maxElements: 4000, originalUrl: path, finalUrl: nav.finalUrl }); await fn?.(s, r); return r; } finally { await s.close(); }
  };
  let ix: Awaited<ReturnType<typeof observeInteractions>> | null = null;
  const dc = await grab("/comp", "desktop", async (s, r) => { ix = await observeInteractions(s.page, r, detectComponents(r)); });
  const mc = await grab("/comp", "mobile");
  const cc = detectComponents(dc);
  comp = buildRecipes({ snap: dc, mobile: mc, components: cc, interactions: ix, composition: analyzeComposition({ snaps: { desktop: dc, mobile: mc }, components: cc }) });
  const ld = await grab("/land"), lm = await grab("/land", "mobile"), lcc = detectComponents(ld);
  land = buildRecipes({ snap: ld, mobile: lm, components: lcc, composition: analyzeComposition({ snaps: { desktop: ld, mobile: lm }, components: lcc }) });
  const nd = await grab("/noisy"); noisy = buildRecipes({ snap: nd, components: detectComponents(nd) });
  await srv.close();
}, 180000);

const get = (s: RecipeSet, type: string) => s.recipes.find((r) => r.type === type)!;
describe("Component Recipe Engine", () => {
  it("is schema-valid", () => { for (const s of [comp, land, noisy]) expect(() => RecipeSetSchema.parse(s)).not.toThrow(); });
  it("primary CTA recipe carries exact measured values, observed hover/focus, and sufficient CSS", () => {
    const r = get(comp, "primary-cta");
    expect(r).toMatchObject({ padding: "10px 20px 10px 20px", radius: "6px", foreground: "rgb(255, 255, 255)", background: "rgb(17, 24, 39)" });
    expect(r.typography).toMatchObject({ sizePx: 14, weight: 600 });
    expect(r.states.hover!.changes["background-color"]).toEqual({ from: "rgb(17, 24, 39)", to: "rgb(55, 65, 81)" });
    expect(r.states.focus!.changes["outline-color"]?.to).toBe("rgb(99, 102, 241)");
    expect(r.states.active).toMatchObject({ source: "css-rule" });
    expect(r.transition).toContain("150ms");
    expect(r.size.heightPx).toBeGreaterThan(30);
    const css = postcss.parse(r.css); const props: string[] = []; css.walkDecls((d) => { props.push(d.prop); });
    expect(props).toEqual(expect.arrayContaining(["padding", "background", "color", "border-radius", "font", "transition"]));
    expect(r.css).toContain(":hover"); expect(r.css).toContain(":focus-visible");
  });
  it("secondary/ghost/icon buttons, badge, input and cards are separate recipes with their own anatomy", () => {
    expect(get(comp, "secondary-cta").border).toMatch(/1px solid/);
    expect(get(comp, "ghost-button").background).toBe("rgba(0, 0, 0, 0)");
    const ib = get(comp, "icon-button"); expect(ib.icon).toMatchObject({ sizePx: 16, position: "only" }); expect(ib.anatomy.join()).toContain("icon (sole content)");
    expect(get(comp, "badge")).toMatchObject({ radius: "9999px" });
    expect(get(comp, "text-input").radius).toBe("6px");
    expect(get(comp, "card").radius).toBe("12px");
  });
  it("cards are split by page context: feature card vs pricing card", () => {
    expect(get(land, "feature-card").layout.parent).toContain("grid");
    expect(land.recipes.filter((r) => r.type === "pricing-card").length).toBeGreaterThanOrEqual(1);
    expect(get(land, "pricing-card").instances).toBe(3);
  });
  it("header and footer recipes come from composition; header has measured CSS", () => {
    const h = get(land, "header"); expect(h.size.heightPx).toBe(64); expect(h.css).toMatch(/position: sticky/); expect(h.css).toMatch(/height: 64px/);
    expect(h.responsive.join()).toMatch(/0 nav link\(s\) visible/);
    expect(get(land, "footer").anatomy.join()).toContain("4-column");
    expect(get(land, "navigation-link").layout.gapPx).toBe(24);
  });
  it("responsive behaviour is derived from the narrow viewport", () => {
    expect(land.recipes.some((r) => r.responsive.length > 0)).toBe(true);
  });
  it("ignores CAPTCHA/consent/tracking widgets and reports how many", () => {
    expect(noisy.recipes.some((r) => /recaptcha|consent/i.test(r.measurements.selector))).toBe(false);
    expect(noisy.excluded.thirdParty).toBeGreaterThanOrEqual(2);
    expect(get(noisy, "primary-cta").instances).toBe(2);
  });
  it("markdown rendering is complete and contains no raw source markup", () => {
    const md = buildRecipesMd(comp, "Fixture");
    expect(md).toContain("### primary-cta-1 — primary-cta"); expect(md).toContain("```css"); expect(md).toContain("hover (observed)");
    expect(md).not.toMatch(/<[a-z]+[ >]/i);
  });
});
