import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import type { AnalysisResult } from "@/schemas/analysis";
import type { Lang } from "@/engines/guidelines/rules";
import { sanitizeFileName } from "@/lib/paths";
import { toTailwindCss, toVariablesCss } from "./css";
import { toDtcg } from "./json";
import { buildAiInstructionsMd, buildComponentsMd, buildDesignMd, buildMotionMd, buildResponsiveMd, buildTypographyMd } from "./markdown";

import { EXPORT_FILE_NAMES, REFERENCE_PNG } from "./names";
import { buildBlueprintMd } from "@/engines/composition/blueprint";
import { buildRecipesMd } from "./recipes-md";
import { buildCompactMd, buildStandardMd } from "./profiles";
export { EXPORT_FILE_NAMES, REFERENCE_PNG };
export type ExportFileName = (typeof EXPORT_FILE_NAMES)[number];

export const CONTENT_TYPES: Record<ExportFileName, string> = {
  "DESIGN.md": "text/markdown; charset=utf-8", "DESIGN.compact.md": "text/markdown; charset=utf-8", "DESIGN.complete.md": "text/markdown; charset=utf-8", "design-tokens.json": "application/json",
  "variables.css": "text/css; charset=utf-8", "tailwind.css": "text/css; charset=utf-8", "components.md": "text/markdown; charset=utf-8", "component-recipes.md": "text/markdown; charset=utf-8",
  "component-recipes.json": "application/json", "composition.json": "application/json", "blueprint.md": "text/markdown; charset=utf-8", "typography.md": "text/markdown; charset=utf-8",
  "motion.md": "text/markdown; charset=utf-8", "responsive.md": "text/markdown; charset=utf-8", "analysis.json": "application/json", "ai-instructions.md": "text/markdown; charset=utf-8",
};

const unavailable = (what: string) => ({ schemaVersion: 2, available: false, reason: `${what} is not part of this analysis (created before Phase 9 or by a scan that skipped it). Re-analyze to generate it.` });

/** Every export is generated from the same AnalysisResult / TokenSet, so values cannot drift between files. */
export function buildExportFiles(r: AnalysisResult, lang: Lang = r.meta.settings.exportLanguage): Record<ExportFileName, string> {
  const title = r.meta.title || "design";
  return {
    "DESIGN.md": buildStandardMd(r, lang),
    "DESIGN.compact.md": buildCompactMd(r, lang),
    "DESIGN.complete.md": buildDesignMd(r, lang),
    "design-tokens.json": JSON.stringify(toDtcg(r), null, 2),
    "variables.css": toVariablesCss(r),
    "tailwind.css": toTailwindCss(r),
    "components.md": buildComponentsMd(r, lang),
    "component-recipes.md": r.recipes ? buildRecipesMd(r.recipes, title, lang) : `# Component Recipes\n\n_${unavailable("Component recipes").reason}_\n`,
    "component-recipes.json": JSON.stringify(r.recipes ?? unavailable("Component recipes"), null, 2),
    "composition.json": JSON.stringify(r.composition ?? unavailable("Page composition"), null, 2),
    "blueprint.md": r.composition ? buildBlueprintMd(r.composition, lang) : `# Page Blueprint\n\n_${unavailable("Page composition").reason}_\n`,
    "typography.md": buildTypographyMd(r, lang),
    "motion.md": buildMotionMd(r, lang),
    "responsive.md": buildResponsiveMd(r, lang),
    "analysis.json": JSON.stringify(r, null, 2),
    "ai-instructions.md": buildAiInstructionsMd(r, lang),
  };
}

export function isExportFileName(n: string): n is ExportFileName {
  return (EXPORT_FILE_NAMES as readonly string[]).includes(n);
}

/** ZIP with all text exports plus the screenshots/ directory. File names are sanitised; no path traversal is possible. */
export async function buildZip(r: AnalysisResult, screenshotsDir: string | null, lang?: Lang, referencePng?: Buffer | null): Promise<Buffer> {
  const zip = new JSZip();
  const files = buildExportFiles(r, lang);
  for (const [name, body] of Object.entries(files)) zip.file(name, body);
  if (referencePng) zip.file(REFERENCE_PNG, referencePng);
  if (screenshotsDir && fs.existsSync(screenshotsDir)) {
    const dir = zip.folder("screenshots")!;
    const walk = (rel: string) => {
      for (const ent of fs.readdirSync(path.join(screenshotsDir, rel), { withFileTypes: true })) {
        const relPath = rel ? `${rel}/${ent.name}` : ent.name;
        if (ent.isDirectory()) walk(relPath);
        else if (/\.(webp|png|jpg)$/i.test(ent.name) && ent.name !== REFERENCE_PNG) dir.file(relPath.split("/").map(sanitizeFileName).join("/"), fs.readFileSync(path.join(screenshotsDir, relPath)));
      }
    };
    walk("");
  }
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 6 } });
}
