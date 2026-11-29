// Samples total RSS of Chromium processes spawned by Playwright while a Deep Scan runs.
import { execSync } from "node:child_process";
const base = process.env.DESIGNDNA_URL ?? "http://127.0.0.1:3100";
const url = process.argv[2] ?? "https://tailwindcss.com";
const rss = () => { try { const out = execSync(process.platform === "win32" ? "wmic process get WorkingSetSize,CommandLine" : "ps -axo rss,command | grep -i ms-playwright | grep -v grep", { encoding: "utf8" }); return out.split("\n").reduce((s, l) => s + (parseInt(l.trim().split(/\s+/)[0]) || 0), 0) / 1024; } catch { return 0; } };
const r = await fetch(`${base}/api/analyses`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url, settings: { mode: "deep" } }) });
const { id } = await r.json();
let peak = 0, status = "running";
while (status === "running" || status === "queued") { peak = Math.max(peak, rss()); await new Promise((r) => setTimeout(r, 250)); status = (await (await fetch(`${base}/api/analyses/${id}`)).json()).analysis.status; }
console.log(`${url}: ${status}, peak Chromium RSS ≈ ${peak.toFixed(0)} MB, after: ${rss().toFixed(0)} MB`);
