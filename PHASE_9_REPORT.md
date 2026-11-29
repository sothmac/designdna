# Phase 9 — Final Report (Design Intelligence & Reconstruction Fidelity, completed in Phase 9-C)

Status: **COMPLETE** — implementation, regression verification, final benchmark, reconstruction benchmark and documentation were all executed. Items that are partial or unverified are listed explicitly under "Known limitations".

## Final verification (all executed, outputs inspected, 2026-11-28)
| Check | Result |
|---|---|
| `tsc --noEmit` | clean |
| `eslint .` | clean (no output) |
| Vitest | **175 passed / 22 files** (Phase 8 baseline 127; Phase 9 interim 173) |
| Playwright E2E | **9 passed** (8 original + 1 Phase 9) |
| `next build` | success |
| Chromium processes left after the full run | 0 |

Two original-suite assertions were adapted (not weakened) because the *default* DESIGN.md is now the Standard profile: the "every required section / every token listed" invariants now run against `DESIGN.complete.md`, and the E2E DESIGN.md test clicks the "complete" profile first. Equivalent assertions for Standard/Compact were added (decision brief first, budgets, consistency).

## Completed Phase 9 features
Semantic Color V2 (brand ≠ action ≠ surface/text/status/supporting; embedded-mockup exclusion; evidence-only status; monochrome brand) · embedded-UI detection · Composition engine (sections, header, hierarchy, responsive transformations, blueprint) · Component recipe engine (+json/md) · typography/spacing context separation · Responsive V2 with real device emulation separate from the narrow viewport · Actionable guidelines · DESIGN.md Compact/Standard/Complete + token estimates · Export package V2 + schema version 2 + Phase 8 compatibility · Reference sheet (static HTML, CSP, JS off, requests aborted) + `design-reference.png` · UI: Composition and Reference tabs, semantic groups, recipes, profile selector.
Phase 9-C additions: `display: contents` wrapper flattening (Notion/Framer sections 1 → 7/11), pseudo-element fill resolution, button label-in-child-span support, flex-centred zero-padding buttons, chromatic filled buttons as brand evidence.

## Notion CTA findings
Probed the live DOM: the hero has a **black** "Get Notion free" and a grey "Request a demo"; **no blue filled button is present in this render** (Phase 8 saw a blue one in an earlier render/variant). Black as primary action with a **monochrome brand** is therefore correct — no detection bug, nothing changed for this site. The brand value `#7d7a75` is the neutral logo fill. Brand and action stay independent.

## Duolingo CTA findings
Real bug confirmed with DOM evidence: the "Get started" `<a>` has a **transparent** background; the green is painted by an absolutely positioned `::before` layer (z-index −1, same size, radius, offset shadow), and the label sits in a child `<span>`. Fixed generically (no site names/selectors): solid covering pseudo-layers become the element's fill; `<a>`/`<button>` labels in child elements are recorded; flex-centred zero-padding buttons qualify. Deterministic regression fixtures added for each. Live result now: **primary action `#58cc02`, brand `#58cc02`** (was: no filled CTA; action `#ffffff`).
Other sites: Raycast action is white-ish (`#e6e6e6`) independent of brand `#ff6363`; Vercel is monochrome with a near-black action `#171717` and no invented accent; Linear brand is chromatic `#828fff`, action white `#e5e5e6`, 4 embedded mock-up regions excluded (the yellow status colours no longer influence brand).

## Final real-site benchmark (`benchmark-final/`, interim run kept as `progress-interim-run1.jsonl`; earlier `benchmark/` and `benchmark-phase8/` untouched)
20/20 scans completed, 0 failed, 0 Chromium processes left afterwards. Peak Chromium RSS (all `ms-playwright` processes, sampled every 0.5 s): 690–1,100 MB quick, 760–1,306 MB deep (Phase 8 sampling measured ≈400–670 MB on two other sites; the Phase 9 figure includes the device-emulation context and reference rendering and a different sampler, so they are not strictly comparable).
(Phase 8 times in parentheses, from QUALITY_AUDIT.md.)

| site | Q s (P8) | D s (P8) | peak MB Q/D | brand (mode) | primary action | sections | recipes | header | tok c/s/x (deep) | export KB (deep) |
|---|---|---|---|---|---|---|---|---|---|---|
| linear.app | 7.5 (6.6) | 32.9 (24.6) | 1041/1060 | #828fff (chromatic) | #e5e5e6 | 12 | 13 | 73px right/right | 1533/3281/11355 | 1357 |
| stripe.com | 9.4 (8.1) | 43 (36.9) | 994/1233 | #533afd (chromatic) | #533afd | 12 | 27 | 76px -/right | 1533/3305/11701 | 1087 |
| apple.com | 5.2 (4.1) | 21.7 (18.3) | 690/881 | #0066cc (chromatic) | #0071e3 | 5 | 16 | 70px -/right | 1452/2804/11128 | 1298 |
| raycast.com | 32.4 (29.6) | 98.6 (82.6) | 962/1061 | #ff6363 (chromatic) | #e6e6e6 | 13 | 25 | 92px center/right | 1661/3770/12462 | 1211 |
| duolingo.com | 18.3 (10.1) | 22.3 (16.1) | 953/1137 | #58cc02 (chromatic) | #58cc02 | 6 | 9 | 900px -/left | 1369/2630/8462 | 507 |
| framer.com | 9.3 (9.2) | 20.6 (16.3) | 1100/1199 | #000000 (monochrome) | null | 11 | 6 | 64px -/- | 1205/2462/9420 | 1096 |
| vercel.com | 5.3 (6.3) | 18.6 (10.1) | 752/942 | #000000 (monochrome) | #171717 | 8 | 7 | 64px -/- | 1245/2524/8661 | 737 |
| notion.so | 8.8 (7.2) | 26.8 (22.8) | 752/1207 | #7d7a75 (monochrome) | #000000 | 7 | 17 | 64px center/left | 1350/3023/11254 | 3118 |
| github.com | 7.1 (6.5) | 27.8 (23.5) | 1049/1306 | #0969da (chromatic) | #08872b | 3 | 18 | 68px -/center | 1220/2695/9961 | 1959 |
| kisakose.com | 11.5 (11.1) | 51.7 (45.3) | 765/913 | #000000 (monochrome) | rgb(60 60 60 / 0.72) | 5 | 10 | 67px -/- | 1322/2642/9427 | 610 |

Duration vs Phase 8: Deep is 10–60% slower (more work: composition, crops, recipes, device emulation, PNG); worst case Raycast 98.6 s (82.6 s). Quick is mostly unchanged except Duolingo (18.3 s vs 10.1 s, page variance suspected, not investigated). Header on duolingo.com is reported as 900 px tall — a viewport-height wrapper, i.e. a **detection artefact** (see limitations). Framer: no primary action detected (not investigated).

## Compact vs Standard vs Complete (estimated tokens = chars ÷ 4, heuristic)
Compact ≈ 0.9–1.7 K (essentials, core tokens, 3–5 recipes, layout, constraints); Standard ≈ 2.0–3.8 K (adds decision brief, semantic table with evidence, expanded component specs, composition, header, responsive transformations, motion/effects, provenance) — **recommended default**; Complete ≈ 8–12 K (all tables, tokens, excerpts, recipes, composition table). They nest strictly (tested). The earlier 3–5 K Standard target was intentionally not forced.

## Reconstruction Benchmark V2 (`reconstruction-v2/`)
Six sites (Linear, Raycast, Duolingo, Stripe, Apple, Kısaköşe) × variants A (Phase 8 exports, from `benchmark-phase8/`), B (final Standard + tokens/CSS + recipes + blueprint), C (final Compact + tokens/CSS) = 18 reconstructions by fresh agent contexts with the same fictional brief ("Halcyon"). Inputs anonymised (URLs, domains, brand names, titles removed; 0 leaks by the script's own check).
**Isolation: instruction-restricted, NOT fully blind** (no sandbox available; the project is not a git repo so worktree isolation was unavailable). Agents were told to read only their input folder and not to use the network; this cannot be proven. Agents did not render their own pages. The DesignDNA app itself uses no AI.
Objective measurements (`evaluation.md/json`; evaluator compared against the source's final analysis, which agents never saw). Means over six sites, desktop:

| | colours in token set | font sizes in source set | weights in source set | spacing in source set | primary action fill match | primary radius match | h1 desktop size match | mobile nav hidden | overflow (D/M) | external requests |
|---|---|---|---|---|---|---|---|---|---|---|
| A Phase 8 | 98% | 91% | 98% | 87% | 5/6 | 5/6 | 4/5 | 6/6 | 0 | 0 |
| B Phase 9 Standard | 97% | 98% | 100% | 77% | 6/6 | 6/6 | 3/5 | 6/6 | 0 | 0 |
| C Phase 9 Compact | 99% | 100% | 100% | 79% | 6/6 | 6/6 | 3/5 | 4/6 | 0 | 0 |

Reading (measurements only — n=6 per variant, one run each, no significance claimed): B and C reproduced the primary action fill and radius on all six sites versus five for A (the missing CTA recipe in Phase 8 forced guessing, confirmed by A agents' reports). Spacing-in-source-set is **lower** for B/C than A (A's long spacing tables were copied more literally); h1 desktop match did not improve. No horizontal overflow and no external requests in any of the 18 pages. Compact reproduces essentials about as well as Standard on these metrics but dropped mobile-nav hiding on two sites.
Qualitative (self-reports, not human evaluation; none was performed by a human): all variants asked for card/pricing/h3/h4 specs that do not exist; B/C agents praised the ready-to-use button/header/footer CSS and the per-viewport blueprint deltas. Agents in all variants reported implausible container/gutter values (e.g. 6162 px), gap artefacts (202–338 px hero text→actions), contradictory heading roles and inconsistent button heights. Details: `reconstruction-v2/agent-reports-A.md`, `agent-reports-B.md`; screenshots: `reconstruction-v2/site-N/{A,B,C}/screenshots/`.
**Method flaw found and disclosed:** the anonymiser rewrote `linear-gradient(` to `brand-gradient(` in site-1 inputs (all variants), so Linear gradients were not usable. Script fixed (`scripts/anonymize.mjs`), inputs deliberately not regenerated so the evidence matches what agents saw; site-1 results are slightly disadvantaged for all three variants equally.
Not evaluated: automated visual-similarity to the originals (no screenshots were compared by design), human fidelity ratings.

## Security regression (all inside the 175 passing tests)
Hostile fixture (injection phrases, markdown/link/image injection, fences, `<script>`, CSS breakouts, `url()`, malicious font/keyframe names, section-level attack text) run against **every** output: DESIGN.md ×3, tokens JSON, CSS ×2, components/recipes (md+json), composition.json, blueprint, typography/motion/responsive/ai-instructions md, reference sheet, ZIP names — no attacker strings, valid CSS, balanced fences. Reference sheet: no scripts/handlers/remote URLs, CSP `default-src 'none'`, rendered with JS off and all requests aborted; the UI embeds it with an empty `sandbox`. SSRF bypass suite (page-initiated fetch/Image/beacon/WebSocket/EventSource/iframe/XHR/JS redirect; IPv6, IPv4-mapped, numeric hosts, redirects, DNS rebinding) unchanged and green; cancellation cleanup and zero leftover Chromium verified. Unchanged documented limitation: natural-language prompt injection cannot be detected perfectly; page text is minimised, sanitised and labelled untrusted.

## Known limitations / unverified
- Composition on some sites is shaky: Duolingo header height 900 px (wrapper), Stripe/Apple header navigation not detected, section typing is heuristic.
- Framer has no primary action detected; Notion's blue CTA is absent in the live render (see above).
- Measurement artefacts still leak into Standard/Complete (huge container widths, hero gaps of 200–340 px, button-height token vs recipe disagreement, h2 > h1) — the main finding of the reconstruction agents and the recommended focus of the next phase.
- Reconstruction: instruction-restricted, n=1 per cell, agents did not render pages; spacing consistency regressed for B/C.
- Peak-memory figures are not directly comparable to Phase 8.
- Quick Scan now also computes composition/recipes (cheap, desktop only).

## Changed files (Phase 9 + 9-C)
Engines: `embedded/detect.ts`, `colors/semantic.ts`, `composition/{types,sections,header,hierarchy,analyze,blueprint}.ts`, `components/{recipes,button-heuristic,detect}.ts`, `guidelines/{actionable,rules}.ts`, `export/{profiles,estimate,names,bundle,recipes-md,markdown,css,sanitize}.ts`, `reference/{sheet,render}.ts`, `responsive/compare.ts`, `typography/*`, `spacing/*`, `dom/{extract,types,collector-script}.ts`, `browser/browser-engine.ts`, `tokens/{generate,types}.ts`, `pipeline.ts`, `schemas/analysis.ts`. API: `app/api/analyses/[id]/{reference,zip,files}`. UI: `features/results/{results,tab-composition,tab-reference,tab-colors,tab-structure,tab-responsive,tab-export}.tsx`. Tests: `tests/integration/{semantic-colors-v2,composition,recipes,phase9-exports,responsive-v2-typography-context,security-audit}.test.ts`, fixtures `tests/fixtures/{semantic,pages}.ts`, E2E `app.spec.ts`. Scripts: `benchmark.mjs`, `anonymize.mjs`, `eval-reconstruction.mjs`. Data: `benchmark-final/`, `benchmark-phase8/`, `reconstruction-v2/`.

## Recommended next phase (not started)
1. Sanitise measurement artefacts at the source (per-element widths as containers, viewport-tall wrappers as headers, heading-role contradictions, button-height tokens) — directly addresses what every reconstruction agent complained about.
2. Card / pricing / h3–h4 recipes where the page shows them (agents asked for these in 18/18 runs).
3. Truly sandboxed reconstruction with automated visual metrics and repeated runs.
