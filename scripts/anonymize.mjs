// Builds anonymised reconstruction inputs: reconstruction-v2/<code>/<A|B|C>/input/. Source identity is removed; design data is kept.
import fs from "node:fs";
import path from "node:path";
const SITES = [["linear.app", ["linear"]], ["raycast.com", ["raycast"]], ["duolingo.com", ["duolingo"]], ["stripe.com", ["stripe"]], ["apple.com", ["apple"]], ["kisakose.com", ["kisakose", "kısaköşe", "kisa köşe", "kısa köşe", "kisaköşe"]]];
const VARIANTS = {
  A: { dir: (h) => `benchmark-phase8/${h}/deep`, files: { "DESIGN.md": "DESIGN.md", "design-tokens.json": "design-tokens.json", "variables.css": "variables.css", "tailwind.css": "tailwind.css", "components.md": "components.md", "typography.md": "typography.md", "motion.md": "motion.md", "responsive.md": "responsive.md", "ai-instructions.md": "ai-instructions.md" } },
  B: { dir: (h) => `benchmark-final/${h}/deep`, files: { "DESIGN.md": "DESIGN.md", "design-tokens.json": "design-tokens.json", "variables.css": "variables.css", "tailwind.css": "tailwind.css", "component-recipes.md": "component-recipes.md", "blueprint.md": "blueprint.md" } },
  C: { dir: (h) => `benchmark-final/${h}/deep`, files: { "DESIGN.md": "DESIGN.compact.md", "design-tokens.json": "design-tokens.json", "variables.css": "variables.css", "tailwind.css": "tailwind.css" } },
};
const out = path.resolve("reconstruction-v2"); fs.mkdirSync(out, { recursive: true });
const mapping = {}; const report = [];
SITES.forEach(([host, brands], i) => {
  const code = `site-${i + 1}`; mapping[code] = host;
  const bare = host.replace(/^www\./, ""), label = bare.split(".")[0];
  const scrub = (t, v) => {
    let s = t;
    s = s.replace(/https?:\/\/[^\s)"'`]+/g, "[source-url]");
    s = s.replace(/^.*Source: .*$/gm, "").replace(/^.*Analysed: .*$/gm, "");
    for (const b of [bare, "www." + bare, ...brands]) s = s.replace(new RegExp(b.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?!-gradient)", "gi"), "brand"); // never rewrite CSS gradient function names (e.g. linear-gradient)
    s = s.replace(/^# Design System — .*$/m, (m) => `# Design System — Reference (${v})`);
    s = s.replace(/"\$description": "[^"]*"/, '"$description": "Design tokens"');
    return s;
  };
  for (const [v, cfg] of Object.entries(VARIANTS)) {
    const dir = path.join(out, code, v, "input"); fs.rmSync(path.join(out, code, v), { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    const missing = [];
    for (const [dst, src] of Object.entries(cfg.files)) {
      const p = path.resolve(cfg.dir(host), src);
      if (!fs.existsSync(p)) { missing.push(src); continue; }
      let t = fs.readFileSync(p, "utf8");
      t = scrub(t, v);
      fs.writeFileSync(path.join(dir, dst), t);
    }
    const leak = fs.readdirSync(dir).filter((f) => new RegExp([bare, ...brands, "https?://"].join("|").replace(/\./g, "\\."), "i").test(fs.readFileSync(path.join(dir, f), "utf8")));
    report.push({ code, variant: v, files: fs.readdirSync(dir).length, missing, leaks: leak, bytes: fs.readdirSync(dir).reduce((a, f) => a + fs.statSync(path.join(dir, f)).size, 0) });
  }
});
fs.writeFileSync(path.join(out, "_mapping.json"), JSON.stringify(mapping, null, 2));
fs.writeFileSync(path.join(out, "_anonymisation-report.json"), JSON.stringify(report, null, 2));
console.table(report.map((r) => ({ ...r, leaks: r.leaks.join(",") || "none", missing: r.missing.join(",") || "none" })));
