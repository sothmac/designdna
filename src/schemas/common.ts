import { z } from "zod";

/** How a value was obtained. Confidence values are heuristic scores, NOT calibrated probabilities. */
export const ProvenanceSchema = z.enum(["observed", "derived", "inferred", "unknown"]);
export type Provenance = z.infer<typeof ProvenanceSchema>;

export const ConfidenceSchema = z.number().min(0).max(1);

export const ViewportNameSchema = z.enum(["desktop", "laptop", "tablet", "mobile"]);
export type ViewportName = z.infer<typeof ViewportNameSchema>;

export const VIEWPORTS: Record<ViewportName, { width: number; height: number }> = {
  desktop: { width: 1440, height: 900 },
  laptop: { width: 1280, height: 800 },
  tablet: { width: 768, height: 1024 },
  mobile: { width: 390, height: 844 },
};

export const ScanModeSchema = z.enum(["quick", "deep"]);
export type ScanMode = z.infer<typeof ScanModeSchema>;

export const AnalysisSettingsSchema = z.object({
  mode: ScanModeSchema.default("quick"),
  defaultViewport: ViewportNameSchema.default("desktop"),
  /** Hard cap on analysed elements; larger pages are sampled and the user is told. */
  maxElements: z.number().int().min(100).max(20000).default(4000),
  timeoutMs: z.number().int().min(5000).max(180000).default(45000),
  screenshots: z.enum(["viewport", "fullpage", "none"]).default("viewport"),
  exportLanguage: z.enum(["en", "tr"]).default("en"),
});
export type AnalysisSettings = z.infer<typeof AnalysisSettingsSchema>;

/** Stages in the order they run. Progress is computed from completed stages, never faked. */
export const STAGES = [
  "connecting",
  "loading-browser",
  "screenshots",
  "colors",
  "typography",
  "spacing",
  "components",
  "interactions",
  "motion",
  "responsive",
  "tokens",
  "compiling",
] as const;
export type StageId = (typeof STAGES)[number];

export const STAGE_LABELS: Record<StageId, string> = {
  connecting: "Connecting to website",
  "loading-browser": "Loading browser",
  screenshots: "Capturing screenshots",
  colors: "Extracting colors",
  typography: "Analyzing typography",
  spacing: "Detecting spacing",
  components: "Inspecting components",
  interactions: "Analyzing interactions",
  motion: "Analyzing motion",
  responsive: "Comparing responsive layouts",
  tokens: "Generating design tokens",
  compiling: "Compiling DESIGN.md",
};

/** Stages that apply for each scan mode. */
export function stagesForMode(mode: ScanMode): StageId[] {
  const quick: StageId[] = ["connecting", "loading-browser", "screenshots", "colors", "typography", "spacing", "tokens", "compiling"];
  return mode === "quick" ? quick : [...STAGES];
}
