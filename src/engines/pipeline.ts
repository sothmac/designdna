import path from "node:path";
import { randomUUID } from "node:crypto";
import { captureElement, captureScreenshot } from "@/engines/browser/screenshots";
import { navigate, openSession } from "@/engines/browser/browser-engine";
import { extractSnapshot } from "@/engines/dom/extract";
import type { RawSnapshot } from "@/engines/dom/types";
import { analyzeColors } from "@/engines/colors/analyze";
import { analyzeTypography } from "@/engines/typography/analyze";
import { probeRenderedFonts } from "@/engines/typography/rendered-fonts";
import { analyzeSpacing } from "@/engines/spacing/analyze";
import { analyzeCssVariables } from "@/engines/stylesheets/variables";
import { analyzeLayout } from "@/engines/layout/analyze";
import { analyzeEffects } from "@/engines/effects/analyze";
import { detectComponents } from "@/engines/components/detect";
import { analyzeIconography } from "@/engines/components/iconography";
import { observeInteractions } from "@/engines/interactions/observe";
import { analyzeMotion } from "@/engines/motion/analyze";
import { compareResponsive, compareDeviceVsNarrow } from "@/engines/responsive/compare";
import { buildRecipes } from "@/engines/components/recipes";
import { analyzeComposition } from "@/engines/composition/analyze";
import { indexSnap, topLevel } from "@/engines/composition/sections";
import { analyzeSemanticColors } from "@/engines/colors/semantic";
import { generateTokens } from "@/engines/tokens/generate";
import { buildReferenceHtml } from "@/engines/reference/sheet";
import { renderReferencePng } from "@/engines/reference/render";
import fs from "node:fs";
import { buildExportFiles } from "@/engines/export/bundle";
import { safeUrl, untrustedText } from "@/engines/export/sanitize";
import { validateTargetUrl, type SecurityPolicy } from "@/engines/security/url-validator";
import { AnalysisResultSchema, ANALYSIS_SCHEMA_VERSION, ENGINE_VERSION, type AnalysisResult } from "@/schemas/analysis";
import { AnalysisSettingsSchema, stagesForMode, VIEWPORTS, type AnalysisSettings, type StageId, type ViewportName } from "@/schemas/common";
import type { JobContext } from "@/lib/job-queue";

export interface PipelineInput {
  id?: string;
  url: string;
  settings?: Partial<AnalysisSettings>;
  screenshotsDir: string;
  policy?: SecurityPolicy;
}

export class AnalysisError extends Error {}

/** The analysis itself. UI- and request-independent: it only needs a JobContext for progress + cancellation. */
export async function runAnalysis(input: PipelineInput, ctx: JobContext): Promise<AnalysisResult> {
  const started = Date.now();
  const settings = AnalysisSettingsSchema.parse(input.settings ?? {});
  const id = input.id ?? randomUUID();
  const warnings: string[] = [];
  const deep = settings.mode === "deep";
  const totalBudget = settings.timeoutMs * (deep ? 5 : 3) + 30_000;
  const signal = AbortSignal.any([ctx.signal, AbortSignal.timeout(totalBudget)]);
  const check = () => {
    if (ctx.signal.aborted) throw new DOMException("Cancelled", "AbortError");
    if (signal.aborted) throw new AnalysisError(`Analysis exceeded its ${Math.round(totalBudget / 1000)}s time budget.`);
  };
  const stage = async <T>(s: StageId, fn: () => Promise<T> | T): Promise<T> => { check(); ctx.begin(s); const r = await fn(); ctx.done(s); return r; };

  // --- connecting ---
  const target = await stage("connecting", async () => (await validateTargetUrl(input.url, input.policy)).url);

  // --- browser ---
  const primary: ViewportName = deep ? "desktop" : settings.defaultViewport;
  const session = await openSession({ viewport: primary, policy: input.policy, signal });
  const snapshots: Partial<Record<ViewportName, RawSnapshot>> = {};
  try {
    const nav = await stage("loading-browser", () => navigate(session, target.href, settings.timeoutMs, input.policy));
    const page = session.page;
    const shots: AnalysisResult["screenshots"] = [];

    await stage("screenshots", async () => {
      if (settings.screenshots === "none") return;
      const s = await captureScreenshot(page, input.screenshotsDir, primary, settings.screenshots === "fullpage" ? "fullpage" : "viewport");
      shots.push({ viewport: primary, file: path.basename(s.file), width: s.width, height: s.height, kind: s.kind });
    });

    const snap = await stage("colors", async () => {
      const raw = await extractSnapshot(page, { viewport: primary, maxElements: settings.maxElements, originalUrl: input.url, finalUrl: nav.finalUrl });
      snapshots[primary] = raw;
      return raw;
    });
    if (snap.sampled) warnings.push(`Page has ${snap.totalElements} elements; ${snap.analyzedElements} were sampled (limit ${settings.maxElements}).`);
    if (snap.analyzedElements < 5) warnings.push("The page rendered almost no elements (possibly blocked, empty, or requiring interaction/login).");
    check();
    const colors = analyzeColors(snap);

    const typography = await stage("typography", async () => {
      const first = analyzeTypography(snap);
      const reps = [...new Set(first.groups.slice(0, 20).map((g) => snap.elements.find((e) => e.visible && !!e.t && e.sel === g.selectors[0])?.i ?? -1).filter((i) => i >= 0))];
      const rendered = await probeRenderedFonts(page, reps, { keepHandles: deep }).catch(() => ({}));
      // probeRenderedFonts removes window.__ddnaEls; deep scans re-collect below when they need element handles again.
      return analyzeTypography(snap, rendered);
    });

    const { spacing, cssVariables } = await stage("spacing", () => ({ spacing: analyzeSpacing(snap), cssVariables: analyzeCssVariables(snap) }));

    let layout = null as AnalysisResult["layout"], effects = null as AnalysisResult["effects"], components = null as AnalysisResult["components"], iconography = null as AnalysisResult["iconography"];
    const sectionCrops: Record<number, string> = {};
    let interactions = null as AnalysisResult["interactions"], motion = null as AnalysisResult["motion"], responsive = null as AnalysisResult["responsive"];
    const crops: Record<string, string> = {};

    if (deep) {
      // The element handle table was cleared by the font probe; re-collect so interaction/crop steps can address elements.
      await stage("components", async () => {
        const fresh = snap; // element handles (window.__ddnaEls) were kept by the font probe, so no second extraction is needed
        layout = analyzeLayout(fresh); effects = analyzeEffects(fresh); components = detectComponents(fresh); iconography = analyzeIconography(fresh);
        if (settings.screenshots !== "none") {
          // section crops (≤1200px tall) while element handles are alive; used by the composition map
          const secDeadline = Date.now() + 10_000;
          for (const root of topLevel(fresh, indexSnap(fresh)).slice(0, 12)) { check(); if (Date.now() > secDeadline) { warnings.push("Section crops were cut short by a time budget (heavy page)."); break; } const rel = `sections/section-${root.i}.webp`; if (await captureElement(page, root.i, path.join(input.screenshotsDir, rel))) sectionCrops[root.i] = rel; }
          const cropDeadline = Date.now() + 12_000;
          for (const g of components.groups.slice(0, 24)) {
            check();
            if (!g.visible) continue;
            if (Date.now() > cropDeadline) { warnings.push("Component crops were cut short by a time budget (heavy page)."); break; }
            const rel = `components/${g.id}.webp`;
            if (await captureElement(page, g.representative, path.join(input.screenshotsDir, rel))) { g.screenshot = rel; crops[g.id] = rel; }
          }
        }
      });
      const fresh = snap;
      await stage("interactions", async () => { interactions = await observeInteractions(page, fresh, components!, { signal }); });
      await stage("motion", () => { motion = analyzeMotion(fresh); });
      await page.evaluate("delete window.__ddnaEls").catch(() => undefined);
      await stage("responsive", async () => {
        for (const vp of ["laptop", "tablet", "mobile"] as ViewportName[]) {
          check();
          await page.setViewportSize(VIEWPORTS[vp]);
          await page.waitForTimeout(350);
          await page.evaluate(() => document.fonts?.ready).catch(() => undefined);
          snapshots[vp] = await extractSnapshot(page, { viewport: vp, maxElements: settings.maxElements, originalUrl: input.url, finalUrl: nav.finalUrl, maxScrollSteps: 4 });
          if (settings.screenshots !== "none") {
            const s = await captureScreenshot(page, input.screenshotsDir, vp, "viewport");
            shots.push({ viewport: vp, file: path.basename(s.file), width: s.width, height: s.height, kind: s.kind });
          }
          await page.evaluate("delete window.__ddnaEls").catch(() => undefined);
        }
        responsive = compareResponsive(snapshots);
        // real mobile-device emulation: separate, sequential context in the same Chromium (memory stays flat)
        let dev: Awaited<ReturnType<typeof session.openDeviceContext>> | null = null;
        try {
          check();
          dev = await session.openDeviceContext();
          await dev.page.goto(nav.finalUrl, { waitUntil: "domcontentloaded", timeout: settings.timeoutMs });
          await dev.page.waitForLoadState("load", { timeout: 8000 }).catch(() => undefined);
          await dev.page.waitForTimeout(500);
          const dsnap = await extractSnapshot(dev.page, { viewport: "mobile", maxElements: settings.maxElements, originalUrl: input.url, finalUrl: nav.finalUrl, maxScrollSteps: 3, emulation: "device" });
          responsive = { ...responsive, deviceEmulation: compareDeviceVsNarrow(dsnap, snapshots.mobile, dev.profile), methodology: { ...responsive.methodology, deviceEmulation: `${dev.profile} profile in a separate context (touch, mobile viewport handling)` } };
        } catch (err) { warnings.push(`Mobile device emulation could not run: ${err instanceof Error ? err.message.slice(0, 80) : "error"}`); } finally { await dev?.close(); }
      });
    }

    const semanticColors = await stage("tokens", () => analyzeSemanticColors({ snap, colors, components: components ?? detectComponents(snap), cssVariables, interactions }));
    const composition = analyzeComposition({ snaps: snapshots, components: components ?? detectComponents(snap), semantic: semanticColors, crops: sectionCrops });
    const tokens0 = generateTokens({ colors, typography, spacing, cssVariables, layout, effects, motion, components, interactions, responsive, semantic: semanticColors });
    const tokens = tokens0;
    const recipes = buildRecipes({ snap, mobile: snapshots.mobile ?? null, components: components ?? detectComponents(snap), interactions, composition, tokens });

    const meta: AnalysisResult["meta"] = {
      id, url: input.url, finalUrl: nav.finalUrl, title: untrustedText(nav.title, 120) || snap.title, lang: snap.lang, analyzedAt: new Date().toISOString(), durationMs: 0, engineVersion: ENGINE_VERSION, settings,
      viewportsAnalyzed: (Object.keys(snapshots) as ViewportName[]), sampling: { sampled: snap.sampled, totalElements: snap.totalElements, analyzedElements: snap.analyzedElements },
      inaccessibleStylesheets: snap.inaccessibleStylesheets, stylesheetCount: snap.stylesheetCount, ruleCount: snap.ruleCount,
      blockedRequests: session.proxy.blocked.slice(0, 50).map((b) => ({ target: b.target.slice(0, 200), message: b.message })), warnings,
    };
    const result: AnalysisResult = { schemaVersion: ANALYSIS_SCHEMA_VERSION, semanticColors, composition, recipes, meta, colors, typography, spacing, cssVariables, layout, effects, components, interactions, motion, responsive, iconography, screenshots: shots, componentCrops: crops, tokens };

    await stage("compiling", async () => {
      meta.durationMs = Date.now() - started;
      try { // visual reference sheet: static HTML rendered with JS disabled and all requests aborted
        const browser = session.context.browser();
        if (browser) { const png = await renderReferencePng(buildReferenceHtml(result), browser); fs.mkdirSync(input.screenshotsDir, { recursive: true }); fs.writeFileSync(path.join(input.screenshotsDir, "design-reference.png"), png); }
      } catch (err) { warnings.push(`Reference sheet PNG could not be rendered: ${err instanceof Error ? err.message.slice(0, 80) : "error"}`); }
      buildExportFiles(result, settings.exportLanguage); // compile once to fail fast on template errors
    });
    return AnalysisResultSchema.parse(result);
  } finally {
    await session.close();
  }
}

export { stagesForMode };
