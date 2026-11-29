import type { AnalysisResult } from "@/schemas/analysis";
import { safeColor, safeCss } from "@/lib/safe-css";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"'`]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "`": "&#96;" })[c]!);
const c = (v: string | undefined) => safeColor(v, "transparent");
const css = (v: string | undefined, fb = "") => safeCss(v, fb);

/**
 * Self-contained visual reference sheet. Static HTML + inline CSS only: no scripts, no remote resources, a CSP that forbids both,
 * every value escaped or filtered. It is rendered from the extracted tokens — never from the source site's code.
 */
export function buildReferenceHtml(r: AnalysisResult): string {
  const sem = (p: string) => r.semanticColors?.roles.find((x) => x.path === p);
  const tok = (p: string) => r.tokens.tokens.find((t) => t.path === p)?.css;
  const bg = c(sem("surface.page")?.value ?? tok("color.background.default") ?? "#ffffff");
  const fg = c(sem("text.primary")?.value ?? tok("color.text.primary") ?? "#111111");
  const border = c(sem("border.default")?.value ?? tok("color.border.default") ?? "#8884");
  const dim = c(sem("text.secondary")?.value ?? "#888888");
  const surf = c(sem("surface.default")?.value ?? tok("color.surface.default") ?? "transparent");
  const rec = (t: string) => r.recipes?.recipes.find((x) => x.type === t);
  const roles = r.semanticColors?.roles ?? [];
  const groups = ["brand", "action", "surface", "text", "status", "border", "focus"];
  const swatch = (x: { path: string; value: string; provenance: string }) => `<div class="sw"><i style="background:${c(x.value)}"></i><b>${esc(x.path)}</b><code>${esc(x.value)}</code><em>${esc(x.provenance)}</em></div>`;
  const btn = (type: string, label: string) => { const x = rec(type); if (!x) return `<div class="miss">${esc(type)}: not detected</div>`; return `<button type="button" style="background:${c(x.background)};color:${c(x.foreground)};border:${css(x.border, "0")};border-radius:${css(x.radius, "0")};padding:${css(x.padding, "8px 16px")};box-shadow:${css(x.shadow, "none")};font:${x.typography ? `${x.typography.weight} ${x.typography.sizePx}px/1.2 ${css(x.typography.family, "inherit")}, system-ui, sans-serif` : "inherit"};${x.typography?.textTransform && x.typography.textTransform !== "none" ? `text-transform:${esc(x.typography.textTransform)};` : ""}${x.typography?.letterSpacing && x.typography.letterSpacing !== "normal" ? `letter-spacing:${css(x.typography.letterSpacing)};` : ""}">${esc(label)}</button>`; };
  const roleRows = r.typography.roles.filter((x) => x.style && /^(hero-heading|h1|h2|h3|h4|body|body-large|body-small|button|navigation|caption|monospace)$/.test(x.role)).filter((x, i, a) => !(x.role === "hero-heading" && a.some((y) => y.role === "h1" && y.groupId === x.groupId))).slice(0, 9);
  const maxSp = Math.max(1, ...r.spacing.spacing.slice(0, 10).map((s) => s.px));
  const radii = r.spacing.radius.filter((x) => x.kind === "px").slice(0, 5);
  const shadows = r.tokens.tokens.filter((t) => t.type === "shadow" && !t.alias).slice(0, 4);
  const grads = r.colors.gradients.slice(0, 3);
  const dur = r.motion?.tokens.durationsMs.slice(0, 3) ?? [];
  const ease = r.motion?.tokens.easings[0]?.value;
  const comp = r.composition;
  const hd = comp?.header;
  const secsTotal = comp ? comp.sections.reduce((a, s) => a + s.rect.height, 0) || 1 : 1;
  const card = rec("feature-card") ?? rec("card");
  const inp = rec("text-input");
  const badge = rec("badge");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<title>Design reference</title><style>
*{box-sizing:border-box}body{margin:0;padding:40px;width:1200px;background:${bg};color:${fg};font:14px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}
h1.t{font:600 22px system-ui;margin:0 0 4px}.sub{color:${dim};margin:0 0 28px;font-size:12px}
h2{font:600 11px system-ui;letter-spacing:.08em;text-transform:uppercase;color:${dim};margin:32px 0 12px;border-top:1px solid ${border};padding-top:16px}
.grid{display:grid;gap:12px}.g4{grid-template-columns:repeat(4,1fr)}.g3{grid-template-columns:repeat(3,1fr)}
.sw{display:grid;gap:2px;font-size:11px}.sw i{display:block;height:40px;border-radius:6px;border:1px solid ${border}}.sw code{color:${dim}}.sw em{color:${dim};font-style:normal;opacity:.7}
.row{display:flex;gap:12px;flex-wrap:wrap;align-items:center}.miss{border:1px dashed ${border};padding:8px 12px;border-radius:6px;color:${dim};font-size:12px}
.spec{display:grid;grid-template-columns:200px 1fr;gap:12px;padding:10px 0;border-bottom:1px solid ${border};align-items:baseline}.spec small{color:${dim};font-size:11px}
.bar{height:12px;background:${fg};opacity:.5;border-radius:2px}.shape{width:64px;height:64px;border:2px solid ${fg};background:${surf}}
.cell{padding:20px;background:${surf};min-height:72px;border-radius:8px}.note{color:${dim};font-size:11px;margin-top:6px}
.hdr{border:1px solid ${border};padding:0 16px;display:flex;align-items:center;justify-content:space-between;background:${c(hd?.background?.css)}}
.sec{border:1px solid ${border};display:flex;align-items:center;gap:8px;padding:0 10px;font-size:11px;margin-bottom:2px;position:relative}.sec b{font-weight:600}.sec span{color:${dim}}
.anim{width:32px;height:32px;background:${fg};border-radius:6px;animation-name:mv;animation-iteration-count:infinite;animation-direction:alternate}@keyframes mv{from{transform:translateX(0)}to{transform:translateX(160px)}}
</style></head><body>
<h1 class="t">Design reference sheet</h1><p class="sub">${esc(r.meta.title || "analysed page")} · generated from measured tokens · ${esc(r.meta.analyzedAt.slice(0, 10))} · items marked <em>inferred</em> are heuristic, absent items were not detected</p>
<h2>Semantic colors</h2><div class="grid g4">${groups.flatMap((g) => roles.filter((x) => x.path.startsWith(g + ".")).map(swatch)).join("") || `<div class="miss">semantic colours not available (re-analyze)</div>`}</div>
${r.semanticColors?.brandMode === "monochrome" ? `<p class="note">Brand is monochrome — no saturated identity colour exists.</p>` : ""}
<h2>Typography hierarchy</h2>${roleRows.map((x) => { const s = x.style!; return `<div class="spec"><small>${esc(x.role)}<br>${esc(s.primaryFamily)} · ${s.fontWeight} · ${s.fontSizePx}px/${esc(s.lineHeightPx ?? "normal")} <em>${esc(x.provenance)}</em></small><div style="font-family:${css(s.fontFamily, "inherit")},system-ui,sans-serif;font-size:${Math.min(s.fontSizePx, 72)}px;font-weight:${s.fontWeight};line-height:${s.lineHeightPx ? `${Math.min(s.lineHeightPx, 80)}px` : "normal"};letter-spacing:${s.letterSpacingPx ?? 0}px;${s.textTransform !== "none" ? `text-transform:${esc(s.textTransform)};` : ""}overflow:hidden;white-space:nowrap">The quick brown fox</div></div>`; }).join("") || `<div class="miss">no typography roles</div>`}
<p class="note">Web fonts are not embedded; if a family is not installed locally a fallback is drawn.</p>
<h2>Spacing scale (measured)</h2>${r.spacing.spacing.slice(0, 10).map((s) => `<div class="spec" style="padding:4px 0;grid-template-columns:200px 1fr"><small>${s.px}px · ${s.count}×</small><div class="bar" style="width:${Math.max(2, (s.px / maxSp) * 560)}px"></div></div>`).join("")}
<h2>Radius</h2><div class="row">${radii.map((x) => `<div><div class="shape" style="border-radius:${css(x.value, "0")}"></div><div class="note">${esc(x.value)}</div></div>`).join("") || `<div class="miss">no radius</div>`}</div>
<h2>Buttons</h2><div class="row">${btn("primary-cta", "Primary")} ${btn("secondary-cta", "Secondary")} ${btn("ghost-button", "Ghost")}</div>
<h2>Cards, inputs, badges</h2><div class="grid g3"><div class="cell" style="${card ? `background:${c(card.background)};border:${css(card.border, "0")};border-radius:${css(card.radius, "8px")};padding:${css(card.padding, "20px")};box-shadow:${css(card.shadow, "none")}` : ""}"><b>${card ? esc(card.type) : "card"}</b><div class="note">${card ? "measured recipe" : "not detected — placeholder"}</div></div>
<div class="cell">${inp ? `<input aria-label="input" placeholder="Input" style="width:100%;height:${inp.size.heightPx}px;border:${css(inp.border, "1px solid")};border-radius:${css(inp.radius, "0")};padding:${css(inp.padding, "0 8px")};background:${c(inp.background)};color:${c(inp.foreground)}">` : `<div class="miss">text-input not detected</div>`}</div>
<div class="cell">${badge ? `<span style="display:inline-block;background:${c(badge.background)};color:${c(badge.foreground)};border-radius:${css(badge.radius, "999px")};padding:${css(badge.padding, "2px 8px")};font-size:${badge.typography?.sizePx ?? 12}px">Badge</span>` : `<div class="miss">badge not detected</div>`}</div></div>
<h2>Shadows</h2><div class="row">${shadows.map((t) => `<div class="cell" style="width:160px;box-shadow:${css(t.css, "none")}"><small>${esc(t.path)}</small></div>`).join("") || `<div class="miss">no shadow tokens</div>`}</div>
<h2>Gradients</h2><div class="row">${grads.map((g) => `<div style="width:260px;height:70px;border-radius:8px;border:1px solid ${border};background:${css(g.css, "transparent")}"></div>`).join("") || `<div class="miss">no gradients observed</div>`}</div>
<h2>Motion (measured durations)</h2>${dur.map((d) => `<div class="spec" style="padding:4px 0"><small>${d.name} · ${d.ms}ms${ease ? ` · ${esc(ease)}` : ""}</small><div class="anim" style="animation-duration:${d.ms * 2}ms;animation-timing-function:${css(ease, "ease")}"></div></div>`).join("") || `<div class="miss">no durations observed</div>`}
<h2>Header recipe (simplified)</h2>${hd?.present ? `<div class="hdr" style="height:${Math.min(hd.heightPx ?? 64, 120)}px;${hd.borderBottom ? `border-bottom:${css(hd.borderBottom)};` : ""}"><b>logo (${esc(hd.logo?.placement ?? "?")})</b><span style="color:${dim}">${hd.navigation ? `nav · ${hd.navigation.itemCount} links · ${esc(hd.navigation.placement)}` : "no nav"}</span><span>${hd.cta ? `action (${esc(hd.cta.placement)})` : "no action"}</span></div><p class="note">${esc(hd.position)} · ${hd.heightPx}px · container ${hd.containerWidthPx}px · ${esc(hd.provenance)}</p>` : `<div class="miss">header not detected</div>`}
<h2>Page composition (simplified, heights to scale)</h2>${comp ? comp.sections.map((s) => `<div class="sec" style="height:${Math.max(18, Math.round((s.rect.height / secsTotal) * 420))}px;${s.fullWidthBackground ? `background:${c(s.background.css)};` : ""}"><b>${s.order}. ${esc(s.type)}</b><span>${s.contentMaxWidthPx ? Math.round(s.contentMaxWidthPx) + "px" : ""} ${s.grid.kind !== "stack" ? `· ${s.grid.columns}-col` : ""} · ${esc(s.provenance)}</span></div>`).join("") : `<div class="miss">composition not available</div>`}
</body></html>`;
}
