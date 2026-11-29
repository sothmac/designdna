# DesignDNA

> A Sothmac project.

Turn any website into a design system. Paste a URL; DesignDNA renders it in a local Chromium, measures the real DOM/CSSOM/computed styles, and compiles design tokens, a Tailwind CSS v4 theme and a thorough **DESIGN.md** you can hand to Claude Code, Codex or Cursor.

* **No AI, no API keys, no accounts.** Every number comes from the rendered page and deterministic algorithms. Interpretation (principles, do/don't, AI instructions) is rule-based templating over measured data.
* **Honest data.** Every token is tagged `observed` (measured), `derived` (computed from measurements), `inferred` (heuristic) or `unknown` (left out — never invented). Confidence values are heuristic scores, **not** calibrated probabilities.
* **Not a cloner.** It records style *specifications*; it never copies the site's HTML, JS or font files.
* **Local.** SQLite + files in `./data`. One analysis at a time (friendly to 8 GB machines).

## Requirements

| | |
|---|---|
| Node.js | **22.18 or newer** (22 LTS recommended) |
| OS | macOS or Windows (Linux works too) |
| Disk / RAM | ~400 MB for Chromium · a Deep Scan peaks at roughly 400–700 MB of Chromium memory and releases it afterwards |

## Setup

### macOS
```bash
# Node 22 via Homebrew (or nvm / the nodejs.org installer)
brew install node@22
cd DesignDNA
npm install
npm run setup:browser     # downloads Playwright's Chromium (once)
```

### Windows (PowerShell)
```powershell
winget install OpenJS.NodeJS.LTS      # or the nodejs.org installer
cd DesignDNA
npm install
npm run setup:browser
```

`better-sqlite3` and `sharp` ship prebuilt binaries for macOS/Windows on Node 22; no compiler is needed.

## Run

```bash
npm run dev                      # development, http://localhost:3000
npm run build && npm start       # production, http://localhost:3000
```

Open the app, paste a URL, pick **Quick Scan** (desktop: colors, typography, spacing, CSS variables, tokens, DESIGN.md, Tailwind v4) or **Deep Scan** (4 viewports + layout, components, interaction states, motion, responsive comparison, effects, full export package), and press **Analyze Website**.

Optional: `DESIGNDNA_DATA_DIR=/path/to/data` moves the database and screenshots.

## What you get (per analysis)

`DESIGN.md` (**Standard profile — the recommended default for coding agents**) · `DESIGN.compact.md` · `DESIGN.complete.md` · `design-tokens.json` (DTCG-style) · `variables.css` · `tailwind.css` (Tailwind v4, CSS-first: `@import "tailwindcss"`, `@theme`, `@theme inline` + `.dark`/`.light` overrides when the site's own CSS variables expose a theme) · `components.md` · `component-recipes.md/.json` · `composition.json` · `blueprint.md` · `typography.md` · `motion.md` · `responsive.md` · `analysis.json` · `ai-instructions.md` · `design-reference.png` · `screenshots/`. Download each file or everything as one ZIP. All files are generated from the same analysis model, so values never disagree (tests enforce this). DESIGN.md can be generated in English or Türkçe.

### DESIGN.md profiles (measured on the 10-site benchmark, Deep Scan)
| Profile | Purpose | Estimated tokens* |
|---|---|---|
| Compact | essential decisions, core tokens, main recipes, layout rules — small prompts | ≈ 0.9–1.7 K |
| **Standard** (default) | + decision brief, semantic colours, expanded component specs, page composition, header, responsive transformations, motion/effects, provenance | ≈ 2.1–3.8 K |
| Complete | the full technical document (all tables, tokens, CSS/Tailwind excerpts, recipes, composition table) | ≈ 8–12 K |

\*Estimate = characters ÷ 4 (heuristic, not a tokenizer). Standard is deliberately not padded to reach a length: simple sites simply have less to say.

### Phase 9 intelligence layer
Semantic colour roles V2 (brand ≠ action ≠ surface/text/status; monochrome brands are represented without an invented hue; status colours need explicit evidence, never hue alone) · embedded product-mock-up detection (excluded from brand colour and page typography) · composition engine (section map, header, visual hierarchy, responsive transformations) · component recipes · real mobile-device emulation kept separate from the narrow-viewport analysis · static reference sheet (`design-reference.png`, rendered with JS disabled and all requests aborted). All heuristics are labelled `inferred`; confidence values are scores, not probabilities. Analyses saved before Phase 9 still load (new fields are empty and exports say so).

## Pages
**Extract** (home) · **Analysis** (real stage-based progress, cancel, then Overview / Colors / Typography / Spacing / Layout / Composition / Components / Effects / Motion / Responsive / Reference / Tokens / DESIGN.md / Export) · **Playground** (live preview of local React components styled by the tokens; edit tokens — edits are stored separately from the measured analysis) · **Library** (open, re-analyze, export, delete) · **Settings**.

## Tests

```bash
npm run typecheck
npm run lint
npm test                 # unit + integration (Vitest; launches Chromium against local fixture pages)
npm run build
npm run test:e2e         # Playwright E2E against the production build + fixture server
npm run verify           # typecheck + lint + test + build
```

Smoke test against real public websites (needs internet and a running server):
```bash
npm run build && npx next start -p 3100 &
npm run smoke                       # Quick Scan of 5 real sites
node scripts/smoke.mjs --deep https://example.com
node scripts/measure-memory.mjs https://tailwindcss.com
```

The test suite uses deterministic fixture pages with known CSS values (light/dark themes, CSS variables, Tailwind-v4-style variables, multiple type scales, buttons with hover/focus states, responsive grid, gradients, shadows, CSS animations, JS-rendered content) and asserts the engines recover those exact values. The generated `tailwind.css` is compiled with the real Tailwind v4 PostCSS plugin in the tests.

## Architecture

```
src/
  engines/                 UI-independent analysis (each module has zod schemas)
    security/              IP classification, URL validation, DNS-pinning guarded proxy
    browser/               Chromium lifecycle (one isolated context per analysis), screenshots (WebP on disk)
    dom/                   in-page collector (read-only) → RawSnapshot
    stylesheets/           CSS variables · colors/ typography/ spacing/ layout/ components/
    interactions/          live hover & focus observation (never clicks/submits)
    motion/ responsive/ effects/
    tokens/                token generation + provenance
    guidelines/            rule-based (EN/TR) principles, do/don't, accessibility, AI instructions
    export/                DESIGN.md & other markdown, CSS variables, Tailwind v4, DTCG JSON, ZIP
    pipeline.ts            orchestrates the stages and reports real progress
  database/                SQLite (better-sqlite3) repository
  lib/                     single-worker job queue, analysis service, helpers
  app/ features/ components/   Next.js App Router UI (Tailwind v4, Lucide, Motion)
tests/                     unit · integration · e2e · fixtures
```
Extraction (measure in the page) is separate from classification (pure functions over the collected data). The analysis runs in a local single-concurrency job queue, not in a request lifecycle. A future `AiAnalyzer` interface can be added without touching the engines; none exists today.

## Security model
Entered URLs are untrusted. Only `http`/`https`; no credentials in URLs; numeric-host tricks normalised; `localhost`, `.local`, `.internal`, metadata hostnames and risky ports refused. **Chromium is forced through a local guarded proxy** that resolves DNS itself, rejects any non-public address (loopback, private, link-local, cloud metadata, CGNAT, IPv4-mapped/6to4/NAT64 forms) and connects to the *validated IP*, so redirects, sub-resources and DNS-rebinding cannot reach internal services. Each analysis uses a fresh incognito context (no personal profile), the Chromium sandbox stays on, WebSockets are blocked, dialogs/popups/downloads are refused, and forms are never submitted. Page text and CSS are treated as untrusted: previews only use whitelisted, sanitised values and React elements (no HTML injection); Markdown is rendered by an escaping renderer; export file names are sanitised; screenshot serving is path-traversal guarded; mutating API calls are same-origin only.

`DESIGNDNA_E2E_FIXTURE=host:port` exists solely so the E2E suite can analyse its local fixture server (it exempts exactly that one host:port). Never set it in normal use.

## Phase 9 benchmark scripts
```bash
BENCH_OUT=benchmark-final node scripts/benchmark.mjs <urls…>   # Quick+Deep, memory, tokens, brand/action colours; incremental progress.jsonl
node scripts/anonymize.mjs && node scripts/eval-reconstruction.mjs  # anonymised A/B/C reconstruction inputs + objective evaluation
```

## Limitations (also written into every DESIGN.md)
* Only the given URL is analysed (no crawling); the page is captured logged-out and without interaction.
* Cross-origin stylesheets that block CSSOM access can't be read (computed styles still reflect them; their `@media`/`:hover`/keyframes text is missing). Reported per analysis.
* `:active` is never exercised live; it's reported only from CSS text. Canvas/WebGL/rAF animations are not analysed.
* Breakpoints: *source* breakpoints come from `@media`/`@container` text; *observed* behaviour can only bracket a breakpoint between the four sampled viewports.
* Dark/light variants are derived only from the site's own CSS variables.
* Very large pages are sampled (default cap 4,000 elements) and you are told.
* The 390 px mobile viewport is a plain narrow viewport (not a device emulation), so media queries are evaluated at 390 px even on pages without `<meta name="viewport">`.
* Semantic roles (primary colour, status colours, layout patterns) are heuristics and can be wrong; they're labelled `inferred` with a heuristic confidence.

## Contributing

Issues and pull requests are welcome. Please run `npm run verify` before opening a pull request, and keep changes scoped to a single concern where possible.

## License

[MIT](LICENSE) © 2026 Sothmac
