import type { ComponentRecipe, RecipeSet } from "@/engines/components/recipes";
import type { Lang } from "@/engines/guidelines/rules";

const cell = (s: string | number | null | undefined) => String(s ?? "—").replace(/\|/g, "\\|").replace(/\n/g, " ");
const states = (r: ComponentRecipe) => [
  r.states.hover ? `hover (${r.states.hover.source}): ${Object.entries(r.states.hover.changes).slice(0, 4).map(([k, v]) => `${k} ${v.from} → ${v.to}`).join("; ")}` : "hover: not observed",
  r.states.focus ? `focus-visible (${r.states.focus.source}): ${Object.entries(r.states.focus.changes).slice(0, 3).map(([k, v]) => `${k} → ${v.to}`).join("; ")}` : "focus-visible: not observed",
  r.states.active ? `active (css-rule): ${Object.entries(r.states.active.changes).slice(0, 3).map(([k, v]) => `${k} → ${v.to}`).join("; ")}` : "active: not observed (never exercised live)",
  r.states.disabled ? `disabled: ${Object.entries(r.states.disabled).map(([k, v]) => `${k} ${v}`).join("; ")}` : "disabled: not observed",
];

export function recipeMd(r: ComponentRecipe, lang: Lang = "en"): string {
  const T = (en: string, tr: string) => (lang === "tr" ? tr : en);
  const t = r.typography;
  const rows: [string, string][] = [
    [T("Instances", "Örnek"), `${r.instances} (${r.provenance}, heuristic confidence ${r.confidence.toFixed(2)})`],
    [T("Anatomy", "Yapı"), r.anatomy.join(" → ")],
    [T("Layout", "Yerleşim"), `${r.layout.display}${r.layout.direction ? ` ${r.layout.direction}` : ""}${r.layout.align ? `, align ${r.layout.align}` : ""}${r.layout.justify && r.layout.justify !== "normal" ? `, justify ${r.layout.justify}` : ""}${r.layout.gapPx ? `, gap ${r.layout.gapPx}px` : ""}; parent: ${r.layout.parent}`],
    [T("Size", "Boyut"), `${r.size.widthPx}×${r.size.heightPx}px (${r.size.widthMode})${r.size.minHeight ? `, min-height ${r.size.minHeight}` : ""}`],
    [T("Padding", "Padding"), r.padding], [T("Colours", "Renkler"), `bg ${r.background}, text ${r.foreground}`],
    [T("Border / radius / shadow", "Kenarlık / yarıçap / gölge"), `${r.border} / ${r.radius} / ${r.shadow}`],
    ...(t ? [[T("Typography", "Tipografi"), `${t.family} ${t.weight} ${t.sizePx}px / ${t.lineHeight}${t.letterSpacing !== "normal" ? `, tracking ${t.letterSpacing}` : ""}${t.textTransform !== "none" ? `, ${t.textTransform}` : ""}`] as [string, string]] : []),
    ...(r.icon ? [[T("Icon", "İkon"), `${r.icon.sizePx}px, ${r.icon.position}${r.icon.gapPx ? `, ${r.icon.gapPx}px from label` : ""}`] as [string, string]] : []),
    ...(r.transition ? [[T("Transition", "Geçiş"), r.transition] as [string, string]] : []),
    ...(Object.keys(r.tokens).length ? [[T("Tokens", "Tokenlar"), Object.entries(r.tokens).map(([k, v]) => `${k}: \`${v}\``).join(", ")] as [string, string]] : []),
  ];
  return `### ${r.id} — ${r.type}${r.variant !== "default" ? ` (${r.variant})` : ""}\n\n| | |\n|---|---|\n${rows.map(([a, b]) => `| ${cell(a)} | ${cell(b)} |`).join("\n")}\n\n${T("States", "Durumlar")}: ${states(r).join(" · ")}\n${r.responsive.length ? `\n${T("Responsive", "Responsive")}: ${r.responsive.join("; ")}\n` : ""}\n\`\`\`css\n${r.css}\n\`\`\`\n`;
}

export function buildRecipesMd(set: RecipeSet, title: string, lang: Lang = "en"): string {
  const T = (en: string, tr: string) => (lang === "tr" ? tr : en);
  const head = `# ${T("Component Recipes", "Bileşen Tarifleri")} — ${title}\n\n${T("Measured, implementable specifications. Recreate the appearance and behaviour; do not copy the source markup. CSS blocks use token variables with the measured value as fallback.", "Ölçülmüş, uygulanabilir özellikler. Görünümü ve davranışı yeniden oluşturun; kaynak işaretlemeyi kopyalamayın. CSS blokları token değişkenlerini ve ölçülen değeri yedek olarak kullanır.")}\n\n`;
  const order = ["primary-cta", "secondary-cta", "ghost-button", "icon-button", "header", "navigation-link", "navigation-bar", "feature-card", "pricing-card", "card", "badge", "text-input", "search-field", "select", "checkbox", "toggle", "tabs", "accordion", "alert", "avatar", "tooltip", "divider", "footer"];
  const sorted = [...set.recipes].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
  return head + sorted.map((r) => recipeMd(r, lang)).join("\n") + `\n## ${T("Not included", "Dahil edilmeyenler")}\n\n- ${T(`${set.excluded.thirdParty} third-party widget group(s) (CAPTCHA, analytics, consent, chat) and ${set.excluded.embedded} component(s) inside embedded product UI were ignored.`, `${set.excluded.thirdParty} üçüncü taraf bileşen grubu ve gömülü ürün arayüzündeki ${set.excluded.embedded} bileşen yok sayıldı.`)}\n${set.excluded.notRecipeWorthy.length ? `- ${T("Not recipe-worthy or not visible", "Tarife değmeyen veya görünmeyen")}: ${set.excluded.notRecipeWorthy.join(", ")}\n` : ""}${set.notes.map((n) => `- ${n}`).join("\n")}\n`;
}
