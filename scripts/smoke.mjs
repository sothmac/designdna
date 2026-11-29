// Smoke test against REAL public websites, through the running app's HTTP API.
// Usage: npm run build && npx next start -p 3100 &  then  node scripts/smoke.mjs [--deep] [url ...]
const base = process.env.DESIGNDNA_URL ?? "http://127.0.0.1:3100";
const deep = process.argv.includes("--deep");
const urls = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const targets = urls.length ? urls : ["https://example.com", "https://news.ycombinator.com", "https://www.wikipedia.org", "https://vercel.com", "https://tailwindcss.com"];

const j = async (path, init) => { const r = await fetch(base + path, { ...init, headers: { "content-type": "application/json" } }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
let failed = 0;
for (const url of targets) {
  const t0 = Date.now();
  const start = await j("/api/analyses", { method: "POST", body: JSON.stringify({ url, settings: { mode: deep ? "deep" : "quick", timeoutMs: 60000 } }) });
  if (start.status !== 202) { console.log(`✘ ${url}: start failed ${JSON.stringify(start.body)}`); failed++; continue; }
  const id = start.body.id;
  let st;
  do { await new Promise((r) => setTimeout(r, 1000)); st = (await j(`/api/analyses/${id}`)).body; } while (!["completed", "failed", "cancelled"].includes(st.analysis.status) && Date.now() - t0 < 240000);
  if (st.analysis.status !== "completed") { console.log(`✘ ${url}: ${st.analysis.status} ${st.analysis.error ?? ""}`); failed++; continue; }
  const { result } = (await j(`/api/analyses/${id}/result`)).body;
  const md = await (await fetch(`${base}/api/analyses/${id}/files/DESIGN.md`)).text();
  const css = await (await fetch(`${base}/api/analyses/${id}/files/tailwind.css`)).text();
  const zip = await fetch(`${base}/api/analyses/${id}/zip`);
  const checks = {
    colors: result.colors.palette.length > 0, fonts: result.typography.families.length > 0, tokens: result.tokens.tokens.length > 5,
    md: md.includes("## Color Palette") && !/undefined|NaN|\[object Object\]/.test(md), tailwind: css.includes('@import "tailwindcss"'), zip: zip.status === 200 && (await zip.arrayBuffer()).byteLength > 1000,
  };
  const ok = Object.values(checks).every(Boolean);
  if (!ok) failed++;
  const brand = result.tokens.tokens.find((t) => t.path === "color.brand.primary")?.css ?? "—";
  console.log(`${ok ? "✔" : "✘"} ${url}  ${((Date.now() - t0) / 1000).toFixed(1)}s  ${result.meta.sampling.analyzedElements}/${result.meta.sampling.totalElements} elements  ${result.colors.palette.length} colors  brand ${brand}  ${result.typography.families.slice(0, 2).map((f) => f.family).join("/")}  grid ${result.spacing.grid.baseUnitPx ?? "none"}  tokens ${result.tokens.tokens.length}/${result.tokens.unresolved.length} unresolved${result.meta.inaccessibleStylesheets.length ? `  ${result.meta.inaccessibleStylesheets.length} x-origin css` : ""}${ok ? "" : "  FAILED " + JSON.stringify(checks)}`);
}
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
