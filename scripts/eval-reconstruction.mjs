// Objective evaluation of reconstructions against the SOURCE's measured analysis (evaluator-only data; reconstruction agents never saw it).
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
const root = path.resolve("reconstruction-v2");
const map = JSON.parse(fs.readFileSync(path.join(root, "_mapping.json"), "utf8"));
const hex = (c) => { const m = /rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/.exec(c || ""); if (!m || (m[4] !== undefined && +m[4] === 0)) return null; return [+m[1], +m[2], +m[3]]; };
const near = (a, b, t = 6) => Math.abs(a[0] - b[0]) <= t && Math.abs(a[1] - b[1]) <= t && Math.abs(a[2] - b[2]) <= t;
const parseCss = (v) => { const m = /^#([0-9a-f]{6})/i.exec(v || ""); if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)); const r = /rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(v || ""); return r ? [+r[1], +r[2], +r[3]] : null; };
const browser = await chromium.launch();
const rows = [];
for (const code of Object.keys(map)) {
  const A = JSON.parse(fs.readFileSync(path.resolve(`benchmark-final/${map[code]}/deep/analysis.json`), "utf8"));
  const palette = A.tokens.tokens.filter((t) => t.type === "color").map((t) => parseCss(t.css)).filter(Boolean);
  const sizes = new Set([...A.typography.scale.sizesPx.map((s) => s.px), ...A.typography.groups.map((g) => g.style.fontSizePx)]);
  const weights = new Set(A.typography.groups.map((g) => g.style.fontWeight));
  const spacing = new Set(A.spacing.spacing.map((s) => Math.round(s.px)));
  const sem = (p) => A.semanticColors?.roles.find((r) => r.path === p)?.value;
  const pa = parseCss(sem("action.primary.background")), pf = parseCss(sem("action.primary.foreground"));
  const rec = A.recipes?.recipes.find((r) => r.type === "primary-cta");
  const h1src = A.typography.roles.find((r) => r.role === "h1")?.style?.fontSizePx ?? null;
  const h1mob = A.responsive?.fontSizes.find((f) => f.role === "h1")?.values?.mobile ?? null;
  const hdr = A.composition?.header;
  for (const v of ["A", "B", "C"]) {
    const file = path.join(root, code, v, "site", "index.html");
    const rec0 = { code, variant: v };
    if (!fs.existsSync(file)) { rows.push({ ...rec0, status: "no output" }); continue; }
    const shots = path.join(root, code, v, "screenshots"); fs.mkdirSync(shots, { recursive: true });
    const res = { ...rec0, status: "ok", bytes: fs.statSync(file).size };
    for (const [vp, w, h] of [["desktop", 1440, 900], ["mobile", 390, 844]]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h } });
      const page = await ctx.newPage(); const ext = [];
      page.on("request", (r) => { const u = r.url(); if (!u.startsWith("file:") && !u.startsWith("data:") && !u.startsWith("about:")) ext.push(u); });
      await page.goto("file://" + file); await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(shots, `${vp}.png`) }); await page.screenshot({ path: path.join(shots, `${vp}-full.png`), fullPage: true });
      const m = await page.evaluate(() => {
        const all = [...document.querySelectorAll("body *")].filter((e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; });
        const colors = new Set(), fs = [], fw = [], sp = new Set();
        for (const e of all) { const s = getComputedStyle(e); [s.color, s.backgroundColor, s.borderTopColor].forEach((c) => c && colors.add(c)); if ([...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim())) { fs.push(parseFloat(s.fontSize)); fw.push(parseInt(s.fontWeight)); } for (const k of ["paddingTop", "paddingLeft", "marginTop", "rowGap", "columnGap"]) { const v = parseFloat(s[k]); if (v > 1) sp.add(Math.round(v)); } }
        const h1 = document.querySelector("h1"); const hs = h1 ? getComputedStyle(h1) : null;
        const header = document.querySelector("header") || document.querySelector("nav");
        const hr = header?.getBoundingClientRect();
        const btns = [...document.querySelectorAll("a,button")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 40 && r.height > 24 && getComputedStyle(e).backgroundColor !== "rgba(0, 0, 0, 0)"; }).map((e) => { const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return { bg: s.backgroundColor, fg: s.color, radius: s.borderTopLeftRadius, h: Math.round(r.height), pad: s.padding } });
        const navVisible = header ? [...header.querySelectorAll("a")].filter((a) => a.getBoundingClientRect().width > 0 && getComputedStyle(a).display !== "none").length : 0;
        const cards = [...document.querySelectorAll("[class*=card],[class*=feature]")].filter((e) => e.getBoundingClientRect().height > 60).map((e) => Math.round(e.getBoundingClientRect().left)); const cols = new Set(cards).size;
        return { colors: [...colors], fs, fw, sp: [...sp], h1: hs ? { size: parseFloat(hs.fontSize), weight: parseInt(hs.fontWeight), align: hs.textAlign } : null, header: hr ? { h: Math.round(hr.height), pos: getComputedStyle(header).position } : null, btns: btns.slice(0, 12), navVisible, cardColumns: cols, overflow: document.documentElement.scrollWidth > innerWidth + 1, docH: document.documentElement.scrollHeight };
      });
      const cs = m.colors.map(hex).filter(Boolean);
      const inSet = (c) => palette.some((p) => near(c, p));
      res[vp] = {
        overflow: m.overflow, externalRequests: ext.length,
        colorsInTokenSet: cs.length ? +(cs.filter(inSet).length / cs.length).toFixed(2) : null, distinctColors: cs.length,
        fontSizesInSourceSet: m.fs.length ? +(m.fs.filter((x) => sizes.has(x)).length / m.fs.length).toFixed(2) : null, weightsInSourceSet: m.fw.length ? +(m.fw.filter((x) => weights.has(x)).length / m.fw.length).toFixed(2) : null,
        spacingInSourceSet: m.sp.length ? +(m.sp.filter((x) => spacing.has(x)).length / m.sp.length).toFixed(2) : null,
        h1: m.h1, header: m.header, navLinksVisible: m.navVisible, cardColumns: m.cardColumns,
        primaryActionMatch: pa ? m.btns.some((b) => hex(b.bg) && near(hex(b.bg), pa, 4) && (!pf || (hex(b.fg) && near(hex(b.fg), pf, 6)))) : null,
        primaryRadiusMatch: rec && pa ? m.btns.some((b) => hex(b.bg) && near(hex(b.bg), pa, 4) && b.radius === rec.radius) : null,
      };
      await ctx.close();
    }
    res.expected = { h1Desktop: h1src, h1Mobile: h1mob, headerHeight: hdr?.heightPx ?? null, headerPos: hdr?.position ?? null, primaryAction: sem("action.primary.background") ?? null, primaryRadius: rec?.radius ?? null, sections: A.composition?.map ?? null };
    res.h1DesktopMatch = h1src && res.desktop.h1 ? res.desktop.h1.size === h1src : null; res.h1MobileDelta = h1mob && res.mobile.h1 ? res.mobile.h1.size - h1mob : null;
    res.headerHeightDelta = hdr?.heightPx && res.desktop.header ? res.desktop.header.h - hdr.heightPx : null;
    res.mobileNavHidden = res.mobile.navLinksVisible < res.desktop.navLinksVisible;
    rows.push(res);
  }
}
await browser.close();
fs.writeFileSync(path.join(root, "evaluation.json"), JSON.stringify(rows, null, 2));
const pc = (x) => (x === null || x === undefined ? "n/a" : Math.round(x * 100) + "%");
let md = "# Reconstruction V2 — objective measurements\n\n| site | var | overflow D/M | ext req | colours in token set | font sizes in set | weights in set | spacing in set | primary action match | radius match | h1 desktop match | h1 mobile Δpx | header height Δpx | nav hidden on mobile | card cols D→M |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|\n";
for (const r of rows) md += r.status !== "ok" ? `| ${r.code} | ${r.variant} | **${r.status}** |||||||||||||\n` : `| ${r.code} | ${r.variant} | ${r.desktop.overflow ? "YES" : "no"}/${r.mobile.overflow ? "YES" : "no"} | ${r.desktop.externalRequests + r.mobile.externalRequests} | ${pc(r.desktop.colorsInTokenSet)} | ${pc(r.desktop.fontSizesInSourceSet)} | ${pc(r.desktop.weightsInSourceSet)} | ${pc(r.desktop.spacingInSourceSet)} | ${r.desktop.primaryActionMatch ?? "n/a"} | ${r.desktop.primaryRadiusMatch ?? "n/a"} | ${r.h1DesktopMatch ?? "n/a"} | ${r.h1MobileDelta ?? "n/a"} | ${r.headerHeightDelta ?? "n/a"} | ${r.mobileNavHidden} | ${r.desktop.cardColumns}→${r.mobile.cardColumns} |\n`;
fs.writeFileSync(path.join(root, "evaluation.md"), md);
console.log(md);
