import { describe, expect, it } from "vitest";
import { analyzeColors } from "@/engines/colors/analyze";
import { analyzeSemanticColors, SemanticColorsSchema, type SemanticColors } from "@/engines/colors/semantic";
import { analyzeCssVariables } from "@/engines/stylesheets/variables";
import { detectComponents } from "@/engines/components/detect";
import { detectEmbedded } from "@/engines/embedded/detect";
import { DUOLINGO_LIKE, LINEAR_LIKE, MONO_PAGE, NOTION_LIKE, RAYCAST_LIKE, STATUS_PAGE } from "../fixtures/semantic";
import { withFixtures } from "../helpers/snapshots";
import type { RawSnapshot } from "@/engines/dom/types";

const run = (snap: RawSnapshot): SemanticColors => analyzeSemanticColors({ snap, colors: analyzeColors(snap), components: detectComponents(snap), cssVariables: analyzeCssVariables(snap) });
const val = (s: SemanticColors, p: string) => s.roles.find((r) => r.path === p)?.value;
const pages = { "/linear": LINEAR_LIKE, "/raycast": RAYCAST_LIKE, "/duo": DUOLINGO_LIKE, "/notion": NOTION_LIKE, "/mono": MONO_PAGE, "/status": STATUS_PAGE };
let S: Record<string, SemanticColors> = {}; let snaps: Record<string, RawSnapshot> = {};
import { beforeAll } from "vitest";
beforeAll(async () => { await withFixtures(pages, async (take) => { for (const k of Object.keys(pages)) { snaps[k] = await take(k); S[k] = run(snaps[k]!); } }); }, 120000);

const TWO_CTAS = `<!doctype html><html><head><title>T</title><style>body{margin:0;background:#fff;color:#111;font:16px system-ui}header{height:64px;display:flex;align-items:center;justify-content:space-between;padding:0 24px}
.k{background:#000;color:#fff;border:0;padding:10px 18px;border-radius:8px}.b{background:#0075de;color:#fff;border:0;padding:12px 22px;border-radius:8px;font-size:18px}h1{font-size:60px;margin:96px 24px 16px}</style></head>
<body><header><strong>M</strong><span><button class="k">Get it</button> <button class="k">Log in</button> <button class="k">Pricing</button></span></header><h1>Title</h1><p style="margin:0 24px"><button class="b">Start free</button></p></body></html>`;

const FLEX_CTA = `<!doctype html><html><head><title>F</title><style>body{margin:0;background:#fff;color:#3c3c3c;font:17px system-ui}
.cta{display:flex;align-items:center;justify-content:center;width:330px;height:50px;background:#58cc02;color:#fff;border-radius:16px;border-bottom:4px solid #46a302;text-decoration:none;font-weight:700;text-transform:uppercase;padding:0;margin:40px}
.alt{display:flex;align-items:center;justify-content:center;width:330px;height:50px;background:#fff;color:#1cb0f6;border:2px solid #e5e5e5;border-radius:16px;text-decoration:none;font-weight:700;margin:0 40px}</style></head>
<body><a class="cta" href="/s">Get started</a><a class="alt" href="/h">I already have an account</a></body></html>`;

const PSEUDO_CTA = `<!doctype html><html><head><title>P</title><style>body{margin:0;background:#fff;color:#3c3c3c;font:17px system-ui}
.cta{position:relative;isolation:isolate;display:flex;align-items:center;justify-content:center;width:330px;height:50px;margin:40px;color:#fff;text-decoration:none;font-weight:700;padding:0 16px;border-bottom:4px solid transparent}
.cta::before{content:"";position:absolute;inset:0 0 4px 0;width:330px;height:46px;background:#58cc02;border-radius:12px;box-shadow:#58a700 0 4px 0 0;z-index:-1}
.alt{display:flex;align-items:center;justify-content:center;width:330px;height:50px;margin:0 40px;color:#1cb0f6;border:2px solid #e5e5e5;border-radius:12px;text-decoration:none;font-weight:700}</style></head>
<body><a class="cta" href="/s"><span>Get started</span></a><a class="alt" href="/h">Account</a></body></html>`;

const SPAN_LABEL = `<!doctype html><html><head><title>S</title><style>body{margin:0;background:#fff;color:#111;font:16px system-ui}
.x1{display:flex;align-items:center;justify-content:center;width:300px;height:48px;margin:24px;background:#111;color:#fff;border-radius:24px;text-decoration:none}
.x2{display:flex;align-items:center;justify-content:center;width:300px;height:48px;margin:0 24px;background:#fff;color:#111;border:1px solid #ccc;border-radius:24px;text-decoration:none}</style></head>
<body><a class="x1" href="/a"><span>Start now</span></a><a class="x2" href="/b"><span>Learn more</span></a></body></html>`;

describe("Semantic Color System V2", () => {
  it("buttons whose label sits in a child <span> are still recognised (monochrome sites had no action before)", async () => {
    await withFixtures({ "/s": SPAN_LABEL }, async (take) => {
      const s = run(await take("/s"));
      expect(val(s, "action.primary.background")).toBe("#111111");
      expect(val(s, "action.primary.foreground")).toBe("#ffffff");
      expect(s.brandMode).toBe("monochrome");
    });
  });
  it("a fill painted on an absolutely positioned ::before layer is the control's fill (found on a real learning-app site)", async () => {
    await withFixtures({ "/p": PSEUDO_CTA }, async (take) => {
      const snap = await take("/p");
      const cta = snap.elements.find((e) => e.tag === "a" && e.t === "")!;
      expect(snap.styles[cta.s]!["background-color"]).toBe("rgb(88, 204, 2)");
      expect(snap.styles[cta.s]!["box-shadow"]).toContain("rgb(88, 167, 0)");
      const s = run(snap);
      expect(val(s, "action.primary.background")).toBe("#58cc02");
      expect(val(s, "brand.primary")).toBe("#58cc02");
    });
  });
  it("flex-centred link buttons with zero padding are recognised as the primary action (found on a real learning-app site)", async () => {
    await withFixtures({ "/f": FLEX_CTA }, async (take) => {
      const s = run(await take("/f"));
      expect(val(s, "action.primary.background")).toBe("#58cc02");
      expect(val(s, "brand.primary")).toBe("#58cc02");
      expect(val(s, "action.secondary.foreground")).toBe("#1cb0f6");
    });
  });
  it("a repeated black header button can be the primary ACTION while the blue hero button still establishes the brand", async () => {
    await withFixtures({ "/t": TWO_CTAS }, async (take) => {
      const s = run(await take("/t"));
      expect(val(s, "action.primary.background")).toBe("#000000");
      expect(val(s, "brand.primary")).toBe("#0075de");
      expect(s.brandMode).toBe("chromatic");
      expect(s.roles.find((r) => r.path === "brand.primary")!.evidence.join()).toMatch(/filled action button/);
    });
  });
  it("output is schema-valid with explicit unresolved reasons", () => {
    for (const s of Object.values(S)) { expect(() => SemanticColorsSchema.parse(s)).not.toThrow(); for (const u of s.unresolved) expect(u.reason.length).toBeGreaterThan(5); }
  });
  it("Linear-like: white pill CTA is the primary ACTION, the brand stays monochrome, mock-up yellow is excluded", () => {
    const s = S["/linear"]!;
    expect(val(s, "action.primary.background")).toBe("#e5e5e6");
    expect(val(s, "action.primary.foreground")).toBe("#08090a");
    expect(s.brandMode).toBe("monochrome");
    expect(val(s, "brand.primary")).not.toBe("#e4f222");
    expect(s.roles.every((r) => !/#e4f222/i.test(r.value))).toBe(true);
    expect(detectEmbedded(snaps["/linear"]!).regions.length).toBe(1);
    expect(s.excluded.embeddedColorUsages).toBeGreaterThan(10);
    expect(val(s, "surface.page")).toBe("#08090a");
  });
  it("Raycast-like: coral brand is separate from the white (alpha 0.9) CTA", () => {
    const s = S["/raycast"]!;
    expect(val(s, "brand.primary")).toBe("#ff6363");
    expect(s.roles.find((r) => r.path === "brand.primary")!.evidence.join()).toMatch(/CSS variable --brand/);
    expect(val(s, "action.primary.foreground")).toBe("#07080a");
    expect(s.brandMode).toBe("chromatic");
  });
  it("Duolingo-like: green buttons built from <a> are the CTA; blue is the secondary action; footer links are not brand", () => {
    const s = S["/duo"]!;
    expect(val(s, "action.primary.background")).toBe("#58cc02");
    expect(val(s, "action.primary.border")).toBe("#46a302");
    expect(val(s, "brand.primary")).toBe("#58cc02");
    expect(val(s, "brand.primary")).not.toBe("#a5ed6e");
    expect(val(s, "action.secondary.foreground")).toBe("#1cb0f6");
    expect(val(s, "surface.inverse")).toBeUndefined(); // a mid-light green footer is not an inverse (dark-on-light) surface
    expect(val(s, "text.link")).toBeUndefined();       // only footer links exist; footer link lists are not page link colour
  });
  it("Notion-like: faint alpha overlays never become brand; blue CTA does", () => {
    const s = S["/notion"]!;
    expect(val(s, "action.primary.background")).toBe("#0075de");
    for (const r of s.roles.filter((r) => r.path.startsWith("brand."))) expect(parseFloat(r.value.match(/\/ ([\d.]+)\)/)?.[1] ?? "1")).toBeGreaterThanOrEqual(0.6);
    expect(val(s, "text.link")).toBe("#097fe8");
  });
  it("monochrome: representable without inventing a saturated brand colour", () => {
    const s = S["/mono"]!;
    expect(s.brandMode).toBe("monochrome");
    expect(val(s, "brand.primary")).toBe("#000000");
    expect(s.roles.find((r) => r.path === "brand.primary")!.reason).toMatch(/monochrome/);
    expect(val(s, "action.primary.background")).toBe("#000000");
    expect(val(s, "action.primary.foreground")).toBe("#ffffff");
    expect(s.unresolved.map((u) => u.path)).toEqual(expect.arrayContaining(["brand.secondary", "brand.accent"]));
  });
  it("status colours need explicit evidence: class/variable names, never hue alone", () => {
    const s = S["/status"]!;
    expect(val(s, "status.error")).toBe("#dc2626");     // class="error"
    expect(val(s, "status.success")).toBe("#16a34a");   // --success variable (not the decorative #15803d)
    expect(val(s, "status.warning")).toBeUndefined();    // amber text with no warning evidence
    expect(s.unresolved.find((u) => u.path === "status.warning")!.reason).toMatch(/hue alone is never used/);
    expect(val(S["/duo"]!, "status.success")).toBeUndefined(); // green brand is not "success"
  });
  it("hover/disabled/focus roles are only filled from observed evidence", () => {
    const s = S["/duo"]!;
    expect(val(s, "action.disabled.background")).toBeUndefined();
    expect(s.unresolved.some((u) => u.path === "focus.ring")).toBe(true);
  });
});
