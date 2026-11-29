// DESIGN.md quality metrics across benchmark sites: size, cross-site genericness, contradictions, redundancy.
import fs from "node:fs";
import path from "node:path";
const root = path.resolve("benchmark");
const sites = fs.readdirSync(root).filter((h) => fs.existsSync(path.join(root, h, "deep", "DESIGN.md")));
const norm = (l) => l.replace(/_\([^)]*\)_/g, "").replace(/#[0-9a-f]{3,8}\b/gi, "#").replace(/-?\d+(\.\d+)?(px|ms|rem|%|×)?/g, "N").replace(/`[^`]*`/g, "`x`").replace(/\s+/g, " ").trim().toLowerCase();
const sections = ["Overview", "Design Principles", "Visual Identity", "Guidelines", "AI Coding Instructions", "Implementation Guidelines"];
const bullets = {};
for (const s of sites) {
  const md = fs.readFileSync(path.join(root, s, "deep", "DESIGN.md"), "utf8");
  const parts = md.split(/\n## /);
  bullets[s] = parts.filter((p) => sections.some((x) => p.startsWith(x))).flatMap((p) => p.split("\n").filter((l) => /^(- |\d+\. )/.test(l))).map((l) => l.replace(/^(- |\d+\. )/, ""));
}
const freq = new Map();
for (const s of sites) for (const n of new Set(bullets[s].map(norm))) freq.set(n, (freq.get(n) ?? 0) + 1);
const out = [];
for (const s of sites) {
  const dir = path.join(root, s, "deep");
  const md = fs.readFileSync(path.join(dir, "DESIGN.md"), "utf8");
  const a = JSON.parse(fs.readFileSync(path.join(dir, "analysis.json"), "utf8"));
  const total = bullets[s].length, generic = bullets[s].filter((b) => /\(policy · /.test(b)).length, valueFree = bullets[s].filter((b) => !/[0-9]|#[0-9a-f]{3}/i.test(b.replace(/_\([^)]*\)_/g, ""))).length;
  const t = Object.fromEntries(a.tokens.tokens.map((x) => [x.path, x.css]));
  const contradictions = [];
  const same = (p, q) => t[p] && t[q] && t[p].toLowerCase() === t[q].toLowerCase();
  if (same("color.text.primary", "color.background.default")) contradictions.push("text.primary == background");
  if (same("color.brand.primary", "color.background.default")) contradictions.push("brand.primary == background");
  if (same("color.border.default", "color.background.default")) contradictions.push("border == background");
  if (same("color.surface.default", "color.background.default")) contradictions.push("surface == background");
  const byVal = {}; for (const x of a.tokens.tokens.filter((x) => x.type === "color")) (byVal[x.css] ??= []).push(x.path);
  const dupColors = Object.values(byVal).filter((v) => v.length > 2).length;
  const lines = md.split("\n"); const codeLines = (md.match(/```[\s\S]*?```/g) ?? []).join("\n").split("\n").length;
  const dupLines = lines.length - new Set(lines.filter((l) => l.trim().length > 25)).size;
  out.push({ site: s, lines: lines.length, kb: +(md.length / 1024).toFixed(1), approxTokens: Math.round(md.length / 3.6), policyBoilerplatePct: total ? Math.round((100 * generic) / total) : 0, valueFreeRulePct: total ? Math.round((100 * valueFree) / total) : 0, rules: total, contradictions: contradictions.join("; ") || "none", colorsWith3PlusRoles: dupColors, codePct: Math.round((100 * codeLines) / lines.length), repeatedLongLines: dupLines, unresolved: a.tokens.unresolved.length });
}
console.table(out);
fs.writeFileSync(path.join(root, "design-md-audit.json"), JSON.stringify(out, null, 2));
const top = [...freq.entries()].filter(([, c]) => c >= Math.ceil(sites.length * 0.6)).sort((a, b) => b[1] - a[1]).slice(0, 8);
console.log("\nbullets repeated across ≥60% of sites:"); top.forEach(([n, c]) => console.log(`  ${c}/${sites.length}  ${n.slice(0, 130)}`));
