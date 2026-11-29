// Independent ground-truth audit: re-measures each live page with plain Playwright (no DesignDNA code) and compares with
// the stored analysis. Reports (A) measurement accuracy and (B) token traceability (is every token value really in the DOM?).
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
const root = path.resolve("benchmark");
const hosts = fs.readdirSync(root).filter((h) => fs.existsSync(path.join(root, h, "deep", "analysis.json")));
const hex = (v) => { v = v?.replace(/^(rgba?)\((\d+) (\d+) (\d+)(?: \/ ([\d.]+))?\)$/, (_m, f, r, g, b, a) => `rgba(${r}, ${g}, ${b}${a ? ", " + a : ""})`); const m = /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/.exec(v?.trim() ?? ""); if (!m) return null; const h = (n) => Math.round(+n).toString(16).padStart(2, "0"); const a = m[4] === undefined ? 1 : +m[4]; return `#${h(m[1])}${h(m[2])}${h(m[3])}${a < 0.999 ? h(a * 255) : ""}`; };
const rows = [];
const browser = await chromium.launch();
for (const host of hosts) {
  const A = JSON.parse(fs.readFileSync(path.join(root, host, "deep", "analysis.json"), "utf8"));
  const tok = (p) => A.tokens.tokens.find((t) => t.path === p);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const res = { host, checks: {}, trace: {} };
  try {
    await page.goto(A.meta.finalUrl, { waitUntil: "load", timeout: 60000 });
    await page.waitForTimeout(2500);
    const gt = await page.evaluate(() => {
      const cs = (e) => getComputedStyle(e);
      const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && cs(e).visibility !== "hidden" && cs(e).display !== "none"; };
      const bgOf = () => { for (const e of [document.body, document.documentElement]) { const c = cs(e).backgroundColor; if (!/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c; } return "rgb(255, 255, 255)"; };
      const h1 = [...document.querySelectorAll("h1")].find(vis);
      const p = [...document.querySelectorAll("p")].filter(vis).sort((a, b) => b.textContent.length - a.textContent.length)[0];
      // value universe
      const colors = new Set(), radii = new Set(), sizes = new Set(), shadows = new Set(), durs = new Set(), maxw = new Set(), fam = new Set();
      for (const e of document.querySelectorAll("body, body *")) { if (!vis(e)) continue; const s = cs(e);
        for (const k of ["color", "backgroundColor", "borderTopColor", "borderRightColor", "borderBottomColor", "borderLeftColor", "outlineColor", "fill", "stroke", "textDecorationColor"]) colors.add(s[k]);
        (s.boxShadow.match(/rgba?\([^)]*\)|oklch\([^)]*\)|color\([^)]*\)/g) || []).forEach((c) => colors.add(c)); (s.backgroundImage.match(/rgba?\([^)]*\)/g) || []).forEach((c) => colors.add(c));
        radii.add(s.borderTopLeftRadius); sizes.add(s.fontSize); if (s.boxShadow !== "none") shadows.add(s.boxShadow); s.transitionDuration.split(",").forEach((d) => durs.add(d.trim())); s.animationDuration.split(",").forEach((d) => durs.add(d.trim())); maxw.add(s.maxWidth); fam.add(s.fontFamily.split(",")[0].replace(/["']/g, "").trim()); }
      const sy = (e) => e && { size: cs(e).fontSize, weight: cs(e).fontWeight, lh: cs(e).lineHeight, ls: cs(e).letterSpacing, fam: cs(e).fontFamily.split(",")[0].replace(/["']/g, "").trim() };
      return { bg: bgOf(), fg: cs(document.body).color, bodyFam: cs(document.body).fontFamily.split(",")[0].replace(/["']/g, "").trim(), h1: sy(h1), p: sy(p), colors: [...colors], radii: [...radii], sizes: [...sizes], shadows: [...shadows], durs: [...durs], maxw: [...maxw], fam: [...fam] };
    });
    const eq = (a, b) => (a === undefined || a === null ? "n/a" : a === b ? "ok" : `MISMATCH ${a} vs ${b}`);
    res.checks.background = eq(tok("color.background.default")?.css, hex(gt.bg) ?? gt.bg);
    res.checks.foreground = eq(tok("color.foreground.default")?.css, hex(gt.fg) ?? gt.fg);
    const h1t = (tok("typography.heading.h1") ?? tok("typography.hero"))?.value;
    if (gt.h1 && h1t) { res.checks.h1Size = eq(h1t.fontSize, gt.h1.size); res.checks.h1Weight = eq(String(h1t.fontWeight), gt.h1.weight); res.checks.h1Family = eq(h1t.fontFamily, gt.h1.fam); res.checks.h1Tracking = eq(h1t.letterSpacing === "normal" ? "normal" : h1t.letterSpacing, gt.h1.ls === "normal" ? "normal" : gt.h1.ls); }
    else res.checks.h1 = gt.h1 ? "token missing" : "no visible h1";
    const bt = tok("typography.body.base")?.value; if (gt.p && bt) { res.checks.bodySize = eq(bt.fontSize, gt.p.size); }
    // traceability
    const colSet = new Set(gt.colors.map((c) => hex(c)).filter(Boolean));
    const t = A.tokens.tokens; const st = (f) => { const x = t.filter(f); return x; };
    const verify = (tokens, ok) => ({ n: tokens.length, ok: tokens.filter(ok).length, missing: tokens.filter((x) => !ok(x)).map((x) => `${x.path}=${x.css.slice(0, 40)}`).slice(0, 6) });
    res.trace.color = verify(st((x) => x.type === "color" && !x.css.startsWith("oklch") && !x.css.startsWith("color(")), (x) => colSet.has(x.css) || colSet.has(hex(x.css)) || [...colSet].some((c) => c.slice(0, 7) === x.css.slice(0, 7)));
    res.trace.radius = verify(st((x) => x.path.startsWith("radius.") && x.css !== "9999px"), (x) => gt.radii.includes(x.css));
    res.trace.fontSize = verify(st((x) => x.path.startsWith("typography.size.")), (x) => gt.sizes.includes(`${+(parseFloat(x.css) * 16).toFixed(2)}px`));
    res.trace.shadow = verify(st((x) => x.type === "shadow"), (x) => gt.shadows.some((s) => s.replace(/\s+/g, "") === x.css.replace(/\s+/g, "")));
    res.trace.family = verify(st((x) => x.path.startsWith("typography.family.")), (x) => gt.fam.includes(x.css.split(",")[0].replace(/["']/g, "").trim()));
    res.trace.duration = verify(st((x) => x.path.startsWith("motion.duration.")), (x) => gt.durs.some((d) => (/ms$/.test(d) ? parseFloat(d) : parseFloat(d) * 1000) === parseFloat(x.css)));
  } catch (e) { res.error = String(e).slice(0, 120); }
  await ctx.close();
  rows.push(res);
}
await browser.close();
fs.writeFileSync(path.join(root, "accuracy-audit.json"), JSON.stringify(rows, null, 2));
for (const r of rows) { console.log(`\n${r.host}${r.error ? " ERROR " + r.error : ""}`); console.log("  measurement:", Object.entries(r.checks).map(([k, v]) => `${k}:${v}`).join(" | ")); console.log("  traceability:", Object.entries(r.trace).map(([k, v]) => `${k} ${v.ok}/${v.n}`).join("  "), Object.values(r.trace).flatMap((v) => v.missing).slice(0, 3).join("; ")); }
