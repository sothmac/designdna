# DesignDNA — Implementation Plan

No AI APIs. Everything derives from real DOM / CSSOM / computed styles / measurements and deterministic algorithms.
Every value carries provenance: `observed`, `derived`, `inferred`, `unknown`. Confidence scores are heuristic, not calibrated probabilities.

| Phase | Scope |
|---|---|
| 1 Foundation | Next.js 16 + TS strict + Tailwind v4, zod schemas, SQLite, SSRF-guarding proxy + URL validation, Chromium lifecycle, single-worker job queue |
| 2 Core extraction | In-page DOM/CSS collector, CSS variables, colors, typography, spacing, screenshots |
| 3 Advanced extraction | Layout, components, effects, interaction states, motion, responsive |
| 4 Compiler | Semantic classification, tokens + provenance, guidelines, DESIGN.md, Tailwind v4, CSS vars, JSON, ZIP |
| 5 Web UI | Home, progress, results workspace, previews, exports |
| 6 Library & Playground | History, re-analysis, live token editing |
| 7 QA | Unit/integration/E2E/security tests, perf, production build, docs |

Architecture: `src/engines/*` is UI-independent. Extraction (collect raw facts in the page) is separate from classification (pure functions over the collected data). The analysis runs in the single-concurrency `JobQueue`, outside any request lifecycle. A future `AiAnalyzer` interface may be added; none exists now.

Security model: Chromium is forced through `GuardedProxy`, which resolves DNS itself, rejects any non-public address, and connects to the validated IP (anti-DNS-rebinding). Redirects and sub-resources go through the same path.

## Status
All seven phases implemented and verified — see PROGRESS.md.
