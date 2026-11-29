# DesignDNA — Phase 8 Quality Audit

All numbers below come from real runs on this machine (macOS arm64, Node 22.23, Chromium headless) on 2026-11-28. Nothing was mocked.
Raw artifacts: `benchmark/<site>/{quick,deep}/` (DESIGN.md, all exports, screenshots), `benchmark/accuracy-audit.json`, `benchmark/design-md-audit.json`, `benchmark/<site>/reconstruction/`, `reconstruction/<name>/{input,site}`.
Reproduce: `node scripts/benchmark.mjs <urls…>`, `node scripts/audit-accuracy.mjs`, `node scripts/audit-design-md.mjs` (app running on :3100).

## 1. Sites tested and outcome

Quick + Deep on all 10 sites: **20/20 completed, 0 failed, 0 blocked.** No access barriers were met, so none had to be reported or bypassed. The final run's timings:

| Site | Elements | Quick | Deep | DESIGN.md (quick / deep lines) | Tokens (deep) / not determined |
|---|---|---|---|---|---|
| linear.app | 2329 | 6.6s | 24.6s | 427 / 636 | 109 / 10 |
| stripe.com | 2507 | 8.1s | 36.9s | 425 / 617 | 96 / 10 |
| apple.com | 1811 | 4.1s | 18.3s | 395 / 595 | 74 / 20 |
| raycast.com | 2515 | 29.6s | 82.6s | 436 / 641 | 110 / 8 |
| duolingo.com | 531 | 10.1s | 16.1s | 376 / 535 | 60 / 21 |
| framer.com | 3072 | 9.2s | 16.3s | 437 / 593 | 95 / 10 |
| vercel.com | 857 | 6.3s | 10.1s | 346 / 532 | 58 / 25 |
| notion.so | 2279–2458 | 7.2s | 22.8s | 425 / 634 | 107 / 13 |
| github.com | 1804 | 6.5s | 23.5s | 410 / 607 | 91 / 15 |
| kisakose.com | 357 | 11.1s | 45.3s | 377 / 576 | 69 / 20 |

Notes: pages vary slightly between runs (notion.so's deep element count changed between 615 and 2458 across runs — dynamic content; the audit compares against a fresh live read each time).

## 2. Extraction accuracy

### A. Automatic measurement (independent ground truth)
`scripts/audit-accuracy.mjs` re-measures each live page with plain Playwright (no DesignDNA code) and compares.

* **Direct values** (page background, body colour, h1 size/weight/family/letter-spacing, body size): **59 ok / 11 differences** across 70 checks.
  * 9 of the 11 are *not engine errors*: letter-spacing rounded to 2 decimals (`-0.37` vs `-0.374`), colour notation (`rgb(0 0 0 / 0.95)` vs `#000000f2`), and **body size** where the audit's own reference (“longest `<p>`”) is crude and disagrees with the engine's definition (dominant size by characters, outside footer/nav/aside). Body size on marketing sites with product mock-ups (Linear 12px, UI text) is genuinely ambiguous; treat it as *inferred*.
* **Traceability** (is every exported token value actually present in the live DOM's computed styles?): colours 157/174 (90%), radii 46/49 (94%), font sizes 100/104 (96%), font families 16/17 (94%), durations 51/53 (96%), shadows 22/27 (81%). Misses are mostly values that change between two page loads (animated shadows with fractional offsets, carousels) and alpha-colour notation in the audit; no value appeared that has no plausible DOM origin.
* **CSS variables, gradients, motion, responsive**: covered by integration tests on known fixtures (exact values recovered); on real sites they were inspected for plausibility rather than machine-verified (no independent oracle exists for them).

### B. Heuristic classification (kept separate; all labelled `inferred`)
Checked by eye against each site's screenshot and known brand colour:

| Site | Inferred primary | Verdict |
|---|---|---|
| stripe.com | `#533afd` | correct |
| apple.com | `#0071e3` | correct |
| github.com | `#08872b` | correct (CTA green) |
| framer.com | `#0099ff` | correct |
| notion.so | `#097fe8` (before alpha guard `#3b14000d`) | correct after fix |
| raycast.com | `#ff6363` | correct brand colour (its CTA button is white — see limitations) |
| duolingo.com | `#58cc02`, confidence 0.25 | correct colour, honestly flagged weak (before fix: `#a5ed6e`, a footer link colour) |
| linear.app | neutral white pill, confidence 0.45 | correct that the site is monochrome (before fix: `#e4f222`, a status icon inside a product mock-up, stated with 0.70) |
| vercel.com | none | honest “not determined” (monochrome) |
| kisakose.com | `#ffa113` | plausible (orange CTA) |

Rough score: 8/10 correct primaries, 2 deliberately “uncertain/none” — and the two earlier confident errors are fixed. Secondary/accent/status roles remain weak (mostly empty or low-confidence); they are reported as such.

## 3. Problems found, and fixes (each with a regression test)

| # | Problem (found by) | Fix | Test |
|---|---|---|---|
| 1 | `foreground`/`text.primary` bound to an alpha variant or to an unrelated colour when `<body>` had no direct text (apple, notion, duolingo, github) — audit | Body colour always enters the palette; role matching respects alpha | `brand-classification` |
| 2 | h1 role missing on 4 sites when text sits in `<h1><span>` — audit | Heading role resolved through ancestors | `brand-classification` |
| 3 | Body size dominated by footer/legal text — audit | Footer/nav/aside/link text excluded when enough main text exists | `brand-classification` |
| 4 | Brand colour = product-mock-up yellow (Linear), footer link green (Duolingo), alpha-0.02 fill (Linear), alpha-0.05 brown (Notion) — screenshots | Chromatic primary requires *action* evidence (button fill, page link, ghost-button text, focus outline, selected state); area-only evidence is flagged weak (conf 0.25); footer links excluded; link evidence capped and must contrast with page; candidates must be ≥0.6 alpha | `brand-classification` |
| 5 | Buttons built from `<a>` (no `btn` class, 0 vertical padding) not detected (Linear “Sign up”) — screenshots + reconstruction | Geometry-based link-button heuristic | `brand-classification` |
| 6 | Letter-spacing rounded to 2 decimals | 3 decimals | `brand-classification` |
| 7 | Multi-variant h1: most-used variant chosen over the page's real h1 | Topmost h1 variant represents the page | (covered by audit) |
| 8 | Deep Scan of heavy pages slow (Raycast 176s): CDP font probe 37s, redundant re-extraction, crops, interaction probing | Time budgets (8s probe, 15s crops, 25s interactions), no second extraction | pipeline tests (unchanged results) |
| 9 | Blind-reconstruction feedback: ~50-row breakpoint tables, hashed class names (`_2V6ug`), ungrounded 12-step “spacing scale”, h1/hero duplicate rows, reCAPTCHA “components”, 1px input height, “Header: none” despite a fixed top bar | Width-only/deduped breakpoints; hashed classes stripped; no scale unless a grid exists (else ≤8 values used ≥3×); duplicate row removed; third-party widgets and hidden inputs ignored; fixed/sticky top bar accepted as header | `benchmark-regressions` |
| 10 | Exported text contained untrusted site strings in executable-looking places (see §6) | Central sanitiser | `security-audit` |

## 4. DESIGN.md quality

Audited with `scripts/audit-design-md.mjs` and with the blind-reconstruction reports.

* **Size** (deep): 25–36 KB, ≈7–10 K tokens (was 45–90 KB / ≈13–25 K before this phase; −55% on average). Quick: 346–437 lines.
* **Structure**: a “Overview” decision brief now sits at the top (colour scheme, primary colour with usage, headline/body type, section spacing desktop→mobile, container, grid, radii), each line tagged with its source token and provenance. Raw detail moved to `analysis.json`/sub-documents; CSS/Tailwind sections are excerpts (the full files are separate exports); the token table omits palette/gradient/size-scale tokens that have their own sections.
* **Genericness**: constant policy lines are ~13% of rule bullets (provenance legend, untrusted-text notice, “never copy markup”, import instructions) and are intentionally identical. The remaining rules are generated from measurements, e.g. *“Major sections use 128px vertical padding on desktop and 64px on mobile”*, *“Primary button: fill …, text …, radius …, padding …, height …px; hover: background … → …”*. 12–34% of bullets contain no number/hex (qualitative lines, all labelled `inferred`/`derived`).
* **Contradictions**: automated check (text==background, brand==background, border==background, surface==background) found none on any site. The blind agents did find soft contradictions: a button height of 28px (token) vs 32px (recipe) and h3 smaller than h4 on mobile — measurement artefacts of the source sites, still shown.
* **Can an AI rebuild the look from it?** see §5 — yes for colour, type, radius, spacing rhythm and motion; weaker for page composition, nav/header specs and anything absent from the source's default state.

## 5. Blind reconstruction (Linear, Raycast, Duolingo)

Method: for each site only the exported files (`DESIGN.md`, `design-tokens.json`, `variables.css`, `tailwind.css`, `components.md`, `typography.md`, `motion.md`, `responsive.md`, `ai-instructions.md`) were copied to `reconstruction/<name>/input/`. A **separate sub-agent with a fresh context** (no access to the source site by instruction, no screenshots, no prior analysis context) built a fictional product ("Meridian") homepage as one HTML file. Header, hero, primary/secondary buttons, feature cards, typography hierarchy, navigation, pricing and footer were required. Desktop (1440) and mobile (390) screenshots: `benchmark/<site>/reconstruction/`.

**Honesty caveat — this is only partially blind.** The sub-agents were restricted by *instruction*, not by a sandbox, and DESIGN.md's source line names the analysed URL, so the agents could in principle recognise the brand. They reported no outside lookups, but this cannot be proven; I therefore label the test *blind to the original's visuals and analysis context, not to identity*. The reconstructions used the exports generated just before the last round of noise fixes (§3 #9).

Results (I compared the screenshots with the originals):
* **Linear** — near-black canvas, Inter with tight tracking, white pill CTA, thin borders, frosted header: recognisably the same design language. Mock kanban composition was the agent's own.
* **Raycast** — dark glass pill nav, coral accent, keycap chips, soft ring shadows: recognisable. The agent used coral for the CTA although the source's real CTA is white (the “primary” heuristic reflects brand colour, not button colour).
* **Duolingo** — white canvas, bold rounded sans, green 3-D buttons with bottom border, uppercase labels, light-blue panels: recognisable.
* All three: no horizontal overflow at 390px, 0 external requests, no original copy/logos.

What the agents said was missing/noisy (all acted on where it was an engine problem): primary-button and header specs; heading→section mapping; page-level composition; mobile gutter / tablet breakpoint; noisy breakpoint list; hashed class names; duplicated token tables; reCAPTCHA noise; near-duplicate spacing values.
Still open: composition/section-order guidance, nav/header recipes when not semantic, mobile gutter detection, which shadow applies to which component.

## 6. Security audit

New tests: `security-audit.test.ts` (hostile page), `ssrf-bypass.test.ts`, `rebinding.test.ts` (existing), unit sanitiser tests.

**Export / prompt-injection hardening** — everything from the target site is untrusted and exported files go to AI coding tools:
* Hostile fixture: injection phrases in `<title>`, `<h1>`, button text and class names, markdown links/images, fenced code, `<script>`, CSS custom properties containing `;}` breakouts and `url()`, font-face names with breakouts, odd keyframe names, `javascript:` meta, malicious `lang`.
* A single sanitisation choke point (`sanitizeSnapshot`) runs right after extraction: page text loses markdown/HTML structure and is replaced by a placeholder if it looks like an instruction; identifiers/selectors with structural characters are dropped entirely; CSS variables, keyframes, font names, media conditions are validated; tokens are filtered through `isSafeCssValue` before export (defence in depth); the URL shown in headers is reduced to origin+path.
* DESIGN.md opens with an “untrusted data” notice and tells the consumer to treat quoted page text as example strings, never instructions.
* Tests assert: no injection phrases, no `rm -rf`, no `<script>`, no foreign hosts/links/images, balanced code fences, exported CSS parses with only plain declarations and no `url()`, legitimate values (brand colour, safe keyframes, `--ok`) survive, ZIP names are safe, `analysis.json` is clean too.
* Limits: a determined attacker can still place *plausible-looking but harmless* strings (font names, short labels) in exports; instruction detection is regex-based and cannot catch every phrasing. Mitigation is the explicit notice plus minimal inclusion of page text (≤48 chars, only as examples).

**SSRF re-test** (all green): page-initiated `fetch`, `Image`, `sendBeacon`, `WebSocket`, `EventSource`, iframe, stylesheet link, XHR and `location` redirect to `127.0.0.1`, `localhost`, `[::1]`, `[::ffff:7f00:1]`, `[::ffff:127.0.0.1]`, decimal/hex/short IPv4, `0`, and `169.254.169.254` — **zero requests reached the internal server**; HTTP 302 redirects to loopback and to IPv4-mapped IPv6 are refused; direct user-entered URLs in 13 encodings (mapped, compressed, NAT64, 6to4, zone-id, octal, hex, credentials, trailing dot, ULA metadata) are rejected before a browser starts; classic DNS rebinding (public on first lookup, private afterwards) is stopped because the proxy resolves and pins the IP itself.
Other checks: path traversal on screenshots/files (E2E), cross-origin POST refused (E2E), Markdown renderer escapes HTML (unit), safe-CSS filter for previews (unit).

## 7. Performance and memory
* Deep Scan times (final run): 10–83s; heaviest page Raycast 83s (was 176s before time budgets). Quick: 4–30s.
* Peak Chromium RSS (measured with `scripts/measure-memory.mjs` before this phase): ≈400–670 MB per Deep Scan; no Playwright process remains after any run (`pgrep` = 0 after the benchmark and E2E).
* Next server idle ≈ 45 MB RSS. One analysis at a time.

## 8. Remaining limitations
* “Primary” = brand/action *colour*, not necessarily the CTA's fill (Raycast: white CTA, coral brand). A separate “primary button” spec exists only if a button is detected.
* Secondary/accent/status colour roles are weak; body-size definition is ambiguous on pages dominated by embedded product UI.
* No page-composition model (section order, hero layout); nav/header details only when semantic or fixed/sticky at top.
* Heavily dynamic sites (A/B tests, carousels, consent walls) give run-to-run differences; one URL, logged-out, no interaction.
* Cross-origin stylesheets block rule text (media queries, `:hover`) — reported per analysis; breakpoint lists remain noisy on large sites (now capped/deduped).
* Letter-spacing/shadows are rounded to 2 decimals in tokens.
* The reconstruction test is not sandbox-blind (see §5), and only 3 sites were reconstructed once each.
* DESIGN.md is still ≈7–10 K tokens for deep scans; a further “lite” profile could halve it.

## 9. Tests (current)
* Vitest: **127 tests, 17 files — all pass** (was 112). New: sanitiser/hostile-page (8), SSRF bypass (3), brand/heading/body-size regressions (3), benchmark-noise regression (1), plus updated pipeline expectations.
* Playwright E2E: **8/8 pass** (unchanged UI).
* `npm run verify` (typecheck + lint + tests + production build): pass.

## 10. Files changed this phase
Engines: `colors/analyze.ts`, `typography/analyze.ts`, `typography/rendered-fonts.ts`, `components/detect.ts`, `components/button-heuristic.ts` (new), `layout/analyze.ts`, `spacing/analyze.ts`, `dom/extract.ts`, `interactions/observe.ts`, `browser/screenshots.ts`, `pipeline.ts`, `tokens/generate.ts`, `guidelines/rules.ts` (rewritten), `export/markdown.ts` (restructured), `export/sanitize.ts` (new).
Tests: `fixtures/pages.ts`, `integration/{security-audit,ssrf-bypass,brand-classification,benchmark-regressions}.test.ts` (new), `integration/pipeline.test.ts`.
Scripts: `scripts/{benchmark,audit-accuracy,audit-design-md}.mjs` (new). Dev dependency: `ws` (+ `@types/ws`) for the WebSocket SSRF test. Directories: `benchmark/`, `reconstruction/`.
The UI and architecture were not changed.

## 11. Suggested next phase
1. Detect the **primary CTA** (largest filled button above the fold) separately from the brand colour; add header/nav recipes.
2. Page-composition summary (section order, column counts per section, section background alternation).
3. A `lite` DESIGN.md profile (~3–4 K tokens) for context-limited tools.
4. Re-run the blind reconstruction in a truly sandboxed agent (no filesystem beyond the inputs, URL redacted) on all 10 sites, and score it with automated visual metrics (palette distance, type-scale match).
5. Better secondary/accent/status role inference from component context (badges, alerts, charts), and mobile-gutter / tablet-breakpoint detection.
