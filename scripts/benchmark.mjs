// Runs Quick + Deep scans on real sites through the running app and stores everything under benchmark/<site>/<mode>/.
import fs from "node:fs";
import path from "node:path";
const base = process.env.DESIGNDNA_URL ?? "http://127.0.0.1:3100";
const out = path.resolve(process.env.BENCH_OUT ?? "benchmark");
import { execSync } from "node:child_process";
const rss = () => { try { return execSync("ps -axo rss,command | grep ms-playwright | grep -v grep", { encoding: "utf8" }).split("\n").reduce((a, l) => a + (parseInt(l.trim()) || 0), 0) / 1024; } catch { return 0; } };
const procs = () => { try { return execSync("pgrep -f ms-playwright | wc -l", { encoding: "utf8" }).trim(); } catch { return "?"; } };
const sites = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const modes = process.argv.includes("--quick-only") ? ["quick"] : ["quick", "deep"];
const j = async (p, init) => { const r = await fetch(base + p, { ...init, headers: { "content-type": "application/json" } }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const summary = [];
for (const url of sites) {
  const host = new URL(url.startsWith("http") ? url : `https://${url}`).hostname.replace(/^www\./, "");
  for (const mode of modes) {
    const dir = path.join(out, host, mode); fs.mkdirSync(dir, { recursive: true });
    const t0 = Date.now();
    const s = await j("/api/analyses", { method: "POST", body: JSON.stringify({ url, settings: { mode, timeoutMs: 60000 } }) });
    if (s.status !== 202) { summary.push({ host, mode, status: "rejected", error: s.body.error }); continue; }
    const id = s.body.id; let st;
    let peak = 0;
    do { peak = Math.max(peak, rss()); await new Promise((r) => setTimeout(r, 500)); st = (await j(`/api/analyses/${id}`)).body; } while (!["completed", "failed", "cancelled"].includes(st.analysis.status) && Date.now() - t0 < 300000);
    if (st.analysis.status !== "completed") { summary.push({ host, mode, status: st.analysis.status, error: st.analysis.error }); fs.appendFileSync(path.join(out, "progress.jsonl"), JSON.stringify(summary.at(-1)) + "\n"); fs.writeFileSync(path.join(dir, "FAILED.txt"), String(st.analysis.error)); continue; }
    for (const f of ["DESIGN.md", "DESIGN.compact.md", "DESIGN.complete.md", "design-tokens.json", "variables.css", "tailwind.css", "components.md", "component-recipes.md", "component-recipes.json", "composition.json", "blueprint.md", "typography.md", "motion.md", "responsive.md", "analysis.json", "ai-instructions.md"]) fs.writeFileSync(path.join(dir, f), await (await fetch(`${base}/api/analyses/${id}/files/${f}`)).text());
    const { result } = (await j(`/api/analyses/${id}/result`)).body;
    fs.writeFileSync(path.join(dir, "design-reference.png"), Buffer.from(await (await fetch(`${base}/api/analyses/${id}/reference`)).arrayBuffer()));
    fs.mkdirSync(path.join(dir, "screenshots"), { recursive: true });
    for (const sh of result.screenshots) fs.writeFileSync(path.join(dir, "screenshots", sh.file), Buffer.from(await (await fetch(`${base}/api/analyses/${id}/screenshots/${sh.file}`)).arrayBuffer()));
    await new Promise((r) => setTimeout(r, 800));
    const files = fs.readdirSync(dir).filter((f) => !fs.statSync(path.join(dir, f)).isDirectory());
    const sem = (p) => result.semanticColors?.roles.find((r) => r.path === p)?.value ?? null;
    summary.push({ host, mode, status: "completed", id, peakChromiumMB: Math.round(peak), chromiumProcsAfter: procs(), brandMode: result.semanticColors?.brandMode ?? null, brand: sem("brand.primary"), primaryAction: sem("action.primary.background"), primaryActionFg: sem("action.primary.foreground"), sectionTypes: result.composition?.map ?? null, header: result.composition?.header.present ? { h: result.composition.header.heightPx, pos: result.composition.header.position, logo: result.composition.header.logo?.placement ?? null, nav: result.composition.header.navigation?.placement ?? null, navItems: result.composition.header.navigation?.itemCount ?? 0, cta: result.composition.header.cta?.placement ?? null } : null, transformations: result.composition?.transformations.length ?? 0, deviceEmu: result.responsive?.deviceEmulation ? { metaViewport: result.responsive.deviceEmulation.hasViewportMeta, sameAsNarrow: result.responsive.deviceEmulation.equivalentToNarrowViewport } : null, exportBytes: files.reduce((a, f) => a + fs.statSync(path.join(dir, f)).size, 0), seconds: +((Date.now() - t0) / 1000).toFixed(1), elements: `${result.meta.sampling.analyzedElements}/${result.meta.sampling.totalElements}`, colors: result.colors.palette.length, tokens: result.tokens.tokens.length, unresolved: result.tokens.unresolved.length, mdLines: fs.readFileSync(path.join(dir, "DESIGN.md"), "utf8").split("\n").length, tokensCompact: Math.ceil(fs.readFileSync(path.join(dir, "DESIGN.compact.md"), "utf8").length / 4), tokensStandard: Math.ceil(fs.readFileSync(path.join(dir, "DESIGN.md"), "utf8").length / 4), tokensComplete: Math.ceil(fs.readFileSync(path.join(dir, "DESIGN.complete.md"), "utf8").length / 4), sections: result.composition?.sections.length ?? 0, recipes: result.recipes?.recipes.length ?? 0, brandMode: result.semanticColors?.brandMode ?? null, warnings: result.meta.warnings });
    console.log(JSON.stringify(summary.at(-1)));
    fs.appendFileSync(path.join(out, "progress.jsonl"), JSON.stringify(summary.at(-1)) + "\n");
  }
}
fs.writeFileSync(path.join(out, `run-${Date.now()}.json`), JSON.stringify(summary, null, 2));
