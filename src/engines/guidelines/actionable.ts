import type { AnalysisResult } from "@/schemas/analysis";
import type { Provenance } from "@/schemas/common";
import { contrastRatio, parseColor } from "@/engines/colors/parse";
import type { Lang } from "./rules";

/** A rule that tells an implementer WHAT to build, WHERE, with WHICH value/token, how it changes on small screens, and where the evidence is. */
export interface ActionRule {
  area: "color" | "typography" | "spacing" | "layout" | "component" | "header" | "motion" | "effects" | "responsive" | "accessibility" | "constraint";
  what: string;
  where: string;
  value: string;
  responsive?: string;
  source: string;
  prov: Provenance;
}
export const fmtAction = (r: ActionRule) => `**${r.what}** — ${r.where}: ${r.value}.${r.responsive ? ` ${r.responsive}` : ""} _(${r.source} · ${r.prov})_`;

export function buildActionRules(r: AnalysisResult, lang: Lang = "en"): ActionRule[] {
  const T = (en: string, tr: string) => (lang === "tr" ? tr : en);
  const out: ActionRule[] = [];
  const add = (x: ActionRule) => out.push(x);
  const tk = (p: string) => r.tokens.tokens.find((t) => t.path === p && !t.alias);
  const sem = (p: string) => r.semanticColors?.roles.find((x) => x.path === p);
  const comp = r.composition;
  const rec = (t: string) => r.recipes?.recipes.find((x) => x.type === t);
  const tr = (scope: string, re: RegExp) => comp?.transformations.find((x) => x.scope === scope && re.test(x.change));
  const secOf = (t: string) => comp?.sections.find((s) => s.type === t);
  const hero = secOf("hero");

  // ---- colour semantics ----
  const pa = sem("action.primary.background"), pf = sem("action.primary.foreground");
  if (pa && pf) {
    const c = contrastRatio(parseColor(pf.value)!, parseColor(pa.value)!);
    add({ area: "color", what: T("Primary call-to-action", "Birincil eylem"), where: T(`${hero ? "hero" : "page"}${comp?.header.cta ? " and header" : ""} main button`, `ana buton (${hero ? "hero" : "sayfa"})`), value: `\`color.action.primary.background\` ${pa.value} with \`color.action.primary.foreground\` ${pf.value} (${c.toFixed(1)}:1)`, responsive: r.semanticColors?.brandMode === "monochrome" ? T("Do not add a brand hue; the action colour is neutral.", "Marka tonu eklemeyin; eylem rengi nötrdür.") : undefined, source: "semanticColors.action.primary", prov: pa.provenance });
  }
  const br = sem("brand.primary");
  if (br && r.semanticColors?.brandMode === "chromatic") add({ area: "color", what: T("Brand colour", "Marka rengi"), where: T("logo, links and accents — not necessarily the main button", "logo, bağlantılar ve vurgular — ana buton olmak zorunda değil"), value: `\`color.brand.primary\` ${br.value}${sem("brand.secondary") ? `, \`color.brand.secondary\` ${sem("brand.secondary")!.value}` : ""}`, source: `semanticColors.brand (${br.evidence.slice(0, 2).join(", ")})`, prov: "inferred" });
  if (r.semanticColors?.brandMode === "monochrome") add({ area: "color", what: T("Monochrome identity", "Tek renkli kimlik"), where: T("whole interface", "tüm arayüz"), value: T(`identity comes from neutrals (\`color.brand.primary\` ${br?.value ?? "n/a"}); introduce no saturated accent`, `kimlik nötr renklerden gelir (\`color.brand.primary\` ${br?.value ?? "n/a"}); doymuş vurgu eklemeyin`), source: "semanticColors.brandMode", prov: "inferred" });
  const sa = sem("action.secondary.background") ?? sem("action.secondary.foreground");
  if (sa) add({ area: "color", what: T("Secondary action", "İkincil eylem"), where: T("next to the primary action", "birincil eylemin yanında"), value: `${sem("action.secondary.background") ? `bg ${sem("action.secondary.background")!.value}, ` : ""}text ${sem("action.secondary.foreground")?.value ?? "n/a"}${sem("action.secondary.border") ? `, border ${sem("action.secondary.border")!.value}` : ""}`, source: "semanticColors.action.secondary", prov: "inferred" });
  const st = (r.semanticColors?.roles ?? []).filter((x) => x.path.startsWith("status."));
  if (st.length) add({ area: "color", what: T("Status colours", "Durum renkleri"), where: T("alerts, validation, badges", "uyarılar, doğrulama, rozetler"), value: st.map((x) => `\`color.${x.path}\` ${x.value}`).join(", "), responsive: T(`Only these ${st.length} had explicit evidence; do not infer others from hue.`, `Yalnızca bu ${st.length} renk için açık kanıt var.`), source: "semanticColors.status", prov: "inferred" });

  // ---- typography / hierarchy ----
  const h1 = tk("typography.heading.h1")?.value as { fontSize: string; fontWeight: number; lineHeight: number | string; letterSpacing: string; fontFamily: string } | undefined;
  const rh = r.responsive?.fontSizes.find((f) => f.role === "h1" || f.role === "hero-heading")?.values;
  if (h1) add({ area: "typography", what: hero ? T("Hero heading", "Hero başlığı") : T("Top-level heading", "Üst başlık"), where: hero ? T(`hero section, ${hero.align.heading ?? "left"}-aligned${hero.heading ? `, container max ${Math.round(hero.heading.widthPx)}px` : ""}`, `hero bölümü, ${hero.align.heading ?? "left"} hizalı`) : "h1", value: `\`typography.heading.h1\` ${h1.fontFamily} ${h1.fontWeight} ${h1.fontSize}/${h1.lineHeight}${h1.letterSpacing !== "normal" ? `, tracking ${h1.letterSpacing}` : ""}`, responsive: rh?.mobile != null && String(rh.mobile) !== parseFloat(h1.fontSize).toString() ? T(`${rh.mobile}px on mobile${rh.tablet != null ? `, ${rh.tablet}px on tablet` : ""}.`, `Mobilde ${rh.mobile}px.`) : undefined, source: "typography.heading.h1 · responsive.fontSizes", prov: "observed" });
  if (hero && (hero.gaps.headingToTextPx !== null || hero.gaps.textToActionPx !== null)) add({ area: "spacing", what: T("Hero rhythm", "Hero ritmi"), where: T("hero heading → description → actions", "hero başlık → açıklama → butonlar"), value: [hero.gaps.headingToTextPx !== null ? `${hero.gaps.headingToTextPx}px heading→text` : "", hero.gaps.textToActionPx !== null ? `${hero.gaps.textToActionPx}px text→actions` : "", hero.gaps.actionGapPx !== null ? `${hero.gaps.actionGapPx}px between buttons` : "", hero.textWidthPx ? `body text ≤ ${Math.round(hero.textWidthPx)}px wide` : ""].filter(Boolean).join(", "), source: "composition.hero.gaps", prov: "observed" });
  const dom = comp?.hierarchy.dominantHeading;
  if (dom?.ratioToNext) add({ area: "typography", what: T("Hierarchy", "Hiyerarşi"), where: T("heading scale", "başlık ölçeği"), value: T(`the dominant heading is ${dom.ratioToNext}× the next heading size — keep that contrast`, `baskın başlık sonraki başlığın ${dom.ratioToNext}× büyüklüğünde — bu kontrastı koruyun`), source: "composition.hierarchy", prov: "derived" });
  const body = tk("typography.body.base")?.value as { fontSize: string; fontWeight: number; lineHeight: number | string; fontFamily: string } | undefined;
  if (body) add({ area: "typography", what: T("Body copy", "Gövde metni"), where: T("paragraphs outside embedded product UI", "gömülü ürün arayüzü dışındaki paragraflar"), value: `\`typography.body.base\` ${body.fontFamily} ${body.fontWeight} ${body.fontSize}/${body.lineHeight}`, source: "typography.body.base (embedded UI excluded)", prov: "inferred" });

  // ---- layout & spacing ----
  const body0 = comp?.sections.filter((s) => !["header", "footer", "announcement-bar"].includes(s.type)) ?? [];
  const padTop = body0.map((s) => s.paddingTopPx).filter((v) => v > 0);
  const modalPad = padTop.length ? padTop.sort((a, b) => a - b)[Math.floor(padTop.length / 2)]! : null;
  const padTr = comp?.transformations.find((x) => /vertical padding changes from/.test(x.change));
  if (modalPad) add({ area: "spacing", what: T("Section spacing", "Bölüm boşluğu"), where: T("every major section", "her ana bölüm"), value: T(`${modalPad}px top padding (median of ${padTop.length} sections)`, `${modalPad}px üst padding (${padTop.length} bölümün medyanı)`), responsive: padTr ? T(`Example change: ${padTr.scope} ${padTr.change} (${padTr.viewport}).`, `Örnek: ${padTr.scope} ${padTr.change} (${padTr.viewport}).`) : undefined, source: "composition.sections.padding", prov: "derived" });
  const cw = body0.map((s) => s.contentMaxWidthPx).filter((v): v is number => !!v).sort((a, b) => b - a)[0];
  const fw = body0.filter((s) => s.fullWidthBackground).length;
  if (cw) add({ area: "layout", what: T("Content container", "İçerik konteyneri"), where: T("inside every section", "her bölümün içinde"), value: T(`max ${Math.round(cw)}px, centred${comp?.pageGutterPx ? `, ${Math.round(comp.pageGutterPx)}px side gutter` : ""}${fw ? `; ${fw} section(s) use a full-width background behind the constrained content` : ""}`, `en fazla ${Math.round(cw)}px, ortalı`), responsive: comp?.transformations.find((x) => x.scope === "page" && /gutters/.test(x.change))?.change, source: "composition.sections.contentMaxWidth", prov: "observed" });
  const fg = secOf("feature-grid") ?? secOf("bento-grid") ?? comp?.sections.find((s) => s.grid.columns >= 2 && s.grid.kind === "grid");
  if (fg) add({ area: "layout", what: fg.type === "bento-grid" ? T("Bento grid", "Bento ızgara") : T("Feature grid", "Özellik ızgarası"), where: `${fg.type} (section ${fg.order})`, value: `${fg.grid.columns} columns${fg.grid.gapPx ? `, ${fg.grid.gapPx}px gap` : ""}${new Set(fg.grid.ratios.map((x) => x.toFixed(2))).size > 1 ? `, ratios ${fg.grid.ratios.map((x) => x.toFixed(2)).join(":")}` : ", equal columns"}`, responsive: fg.responsive.find((x) => /^mobile:/.test(x))?.replace(/^mobile:\s*/, "mobile: ") , source: "composition.sections.grid", prov: "derived" });
  const hd = comp?.header;
  if (hd?.present) add({ area: "header", what: T("Header", "Header"), where: T("top of every page", "her sayfanın üstü"), value: `${hd.position}, ${hd.heightPx}px tall, ${hd.background?.transparent ? "transparent" : hd.background?.css} background${hd.borderBottom ? `, ${hd.borderBottom} bottom border` : ""}${hd.backdropFilter ? `, backdrop-filter ${hd.backdropFilter}` : ""}; logo ${hd.logo?.placement ?? "n/a"}, nav ${hd.navigation ? `${hd.navigation.placement} (${hd.navigation.itemCount} links, ${hd.navigation.itemGapPx}px apart)` : "none"}, action ${hd.cta?.placement ?? "none"}`, responsive: hd.mobile.analysed ? T(`Narrow viewport: ${hd.mobile.navLinksVisible ?? "?"} nav link(s), menu button ${hd.mobile.menuButtonVisible ? "present" : "not detected"}; menu contents unknown.`, `Dar görünüm: ${hd.mobile.navLinksVisible ?? "?"} bağlantı; menü içeriği bilinmiyor.`) : undefined, source: "composition.header", prov: "observed" });

  // ---- components ----
  const cta = rec("primary-cta");
  if (cta) add({ area: "component", what: T("Primary button", "Birincil buton"), where: T("all main actions", "tüm ana eylemler"), value: `${cta.size.heightPx}px tall, padding ${cta.padding}, radius ${cta.radius}${cta.typography ? `, ${cta.typography.weight} ${cta.typography.sizePx}px` : ""}${cta.states.hover ? `; hover ${Object.entries(cta.states.hover.changes).slice(0, 2).map(([k, v]) => `${k} → ${v.to}`).join(", ")}` : ""}${cta.transition ? `; ${cta.transition}` : ""}`, responsive: cta.responsive[0], source: `recipes.${cta.id}`, prov: cta.provenance });
  const card = rec("feature-card") ?? rec("card");
  if (card) add({ area: "component", what: card.type === "feature-card" ? T("Feature card", "Özellik kartı") : T("Card", "Kart"), where: fg ? T(`inside the ${fg.type}`, `${fg.type} içinde`) : T("content grids", "içerik ızgaraları"), value: `padding ${card.padding}, radius ${card.radius}, border ${card.border}, shadow ${card.shadow}, background ${card.background}${card.states.hover ? `; hover ${Object.entries(card.states.hover.changes).slice(0, 2).map(([k, v]) => `${k} → ${v.to}`).join(", ")}` : ""}`, source: `recipes.${card.id}`, prov: card.provenance });
  const pc = rec("pricing-card"); if (pc) add({ area: "component", what: T("Pricing card", "Fiyat kartı"), where: T("pricing section", "fiyat bölümü"), value: `${pc.instances} cards, padding ${pc.padding}, radius ${pc.radius}, border ${pc.border}`, source: `recipes.${pc.id}`, prov: pc.provenance });
  const inp = rec("text-input"); if (inp) add({ area: "component", what: T("Text input", "Metin girdisi"), where: T("forms", "formlar"), value: `${inp.size.heightPx}px tall, border ${inp.border}, radius ${inp.radius}, padding ${inp.padding}${inp.states.focus ? `; focus ${Object.entries(inp.states.focus.changes).slice(0, 2).map(([k, v]) => `${k} → ${v.to}`).join(", ")}` : ""}`, source: `recipes.${inp.id}`, prov: inp.provenance });

  // ---- motion & effects ----
  const mo = r.motion;
  if (mo?.transitions[0]) add({ area: "motion", what: T("Interaction transitions", "Etkileşim geçişleri"), where: T("buttons, cards, links", "butonlar, kartlar, bağlantılar"), value: `${mo.transitions[0].properties.slice(0, 3).join(", ")} over ${mo.transitions[0].durationMs}ms \`${mo.transitions[0].easing}\`; keep all UI transitions ≤ ${Math.max(...mo.tokens.durationsMs.map((d) => d.ms))}ms`, source: "motion.transitions", prov: "observed" });
  const ent = mo?.animations.find((a) => a.category === "entrance");
  if (ent) add({ area: "motion", what: T("Entrance animation", "Giriş animasyonu"), where: ent.elements.slice(0, 2).join(", ") || T("page content", "sayfa içeriği"), value: `${ent.name}: ${ent.durationMs}ms \`${ent.easing}\`, animates ${ent.animatedProperties.join(", ")}`, source: "motion.animations", prov: "observed" });
  if (comp?.header.backdropFilter) add({ area: "effects", what: T("Frosted header", "Buzlu header"), where: "header", value: `backdrop-filter ${comp.header.backdropFilter} with ${comp.header.background?.css}`, source: "composition.header", prov: "observed" });
  const sh = r.tokens.tokens.filter((t) => t.path.startsWith("shadow.") && !t.alias).slice(0, 3);
  if (sh.length) add({ area: "effects", what: T("Elevation", "Yükseklik"), where: T("cards, menus, buttons", "kartlar, menüler, butonlar"), value: sh.map((t) => `\`${t.path}\` ${t.css.length > 60 ? t.css.slice(0, 57) + "…" : t.css}`).join("; "), source: "effects.shadows", prov: "derived" });

  // ---- accessibility facts ----
  const tp = sem("text.primary"), sp = sem("surface.page");
  if (tp && sp) add({ area: "accessibility", what: T("Text contrast", "Metin kontrastı"), where: T("body copy", "gövde metni"), value: `${contrastRatio(parseColor(tp.value)!, parseColor(sp.value)!).toFixed(1)}:1 (text.primary on surface.page)`, responsive: sem("focus.ring") ? T(`Keep the measured focus ring ${sem("focus.ring")!.value}.`, `Ölçülen odak halkasını koruyun: ${sem("focus.ring")!.value}.`) : T("No focus ring colour was observed — add a visible one.", "Odak halkası rengi gözlenmedi — görünür bir tane ekleyin."), source: "semanticColors", prov: "derived" });

  // ---- constraints derived from absence (site-specific) ----
  const cons: string[] = [];
  if (!r.colors.gradients.length) cons.push(T("no gradients", "gradyan yok"));
  if (r.effects && !r.effects.shadows.length) cons.push(T("no box-shadows", "box-shadow yok"));
  if (r.semanticColors?.brandMode === "monochrome") cons.push(T("no saturated accent colour", "doymuş vurgu rengi yok"));
  const radii = [...new Set(r.tokens.tokens.filter((t) => t.path.startsWith("radius.") && !t.alias).map((t) => t.css))];
  if (radii.length) cons.push(T(`radii only from ${radii.join(", ")}`, `yarıçaplar yalnızca ${radii.join(", ")}`));
  const ws = [...new Set(r.typography.groups.map((g) => g.style.fontWeight))].sort((a, b) => a - b);
  if (ws.length) cons.push(T(`font weights ${ws.join("/")} only`, `yazı ağırlıkları yalnızca ${ws.join("/")}`));
  if (cons.length) add({ area: "constraint", what: T("Stay inside the observed system", "Gözlenen sistemin içinde kalın"), where: T("everything", "her şey"), value: cons.join("; "), source: "tokens · colors · effects", prov: "observed" });
  return out;
}
