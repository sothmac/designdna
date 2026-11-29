import { z } from "zod";
import { AnalysisSettingsSchema, ViewportNameSchema } from "./common";
import { ColorAnalysisSchema } from "@/engines/colors/types";
import { TypographyAnalysisSchema } from "@/engines/typography/types";
import { SpacingAnalysisSchema } from "@/engines/spacing/types";
import { CssVariablesSchema } from "@/engines/stylesheets/variables";
import { LayoutAnalysisSchema } from "@/engines/layout/analyze";
import { EffectsAnalysisSchema } from "@/engines/effects/analyze";
import { MotionAnalysisSchema } from "@/engines/motion/analyze";
import { ComponentAnalysisSchema } from "@/engines/components/detect";
import { InteractionAnalysisSchema } from "@/engines/interactions/observe";
import { ResponsiveAnalysisSchema } from "@/engines/responsive/compare";
import { IconographySchema } from "@/engines/components/iconography";
import { TokenSetSchema } from "@/engines/tokens/types";
import { SemanticColorsSchema } from "@/engines/colors/semantic";
import { RecipeSetSchema } from "@/engines/components/recipes";
import { CompositionSchema } from "@/engines/composition/types";

export const ENGINE_VERSION = "0.2.0";
/** 1 = Phase 1-8 results (no semantic V2 / composition / recipes). 2 = Phase 9. Older rows still parse: new fields default to null. */
export const ANALYSIS_SCHEMA_VERSION = 2;

export const AnalysisMetaSchema = z.object({
  id: z.string(),
  url: z.string(),
  finalUrl: z.string(),
  title: z.string(),
  lang: z.string(),
  analyzedAt: z.string(),
  durationMs: z.number(),
  engineVersion: z.string(),
  settings: AnalysisSettingsSchema,
  viewportsAnalyzed: z.array(ViewportNameSchema),
  sampling: z.object({ sampled: z.boolean(), totalElements: z.number(), analyzedElements: z.number() }),
  inaccessibleStylesheets: z.array(z.object({ href: z.string(), reason: z.string() })),
  stylesheetCount: z.number(),
  ruleCount: z.number(),
  blockedRequests: z.array(z.object({ target: z.string(), message: z.string() })),
  warnings: z.array(z.string()),
});
export type AnalysisMeta = z.infer<typeof AnalysisMetaSchema>;

export const ScreenshotRefSchema = z.object({ viewport: ViewportNameSchema, file: z.string(), width: z.number(), height: z.number(), kind: z.enum(["viewport", "fullpage"]) });

export const AnalysisResultSchema = z.object({
  schemaVersion: z.number().default(1),
  meta: AnalysisMetaSchema,
  semanticColors: SemanticColorsSchema.nullable().default(null),
  composition: CompositionSchema.nullable().default(null),
  recipes: RecipeSetSchema.nullable().default(null),
  colors: ColorAnalysisSchema,
  typography: TypographyAnalysisSchema,
  spacing: SpacingAnalysisSchema,
  cssVariables: CssVariablesSchema,
  layout: LayoutAnalysisSchema.nullable(),
  effects: EffectsAnalysisSchema.nullable(),
  components: ComponentAnalysisSchema.nullable(),
  interactions: InteractionAnalysisSchema.nullable(),
  motion: MotionAnalysisSchema.nullable(),
  responsive: ResponsiveAnalysisSchema.nullable(),
  iconography: IconographySchema.nullable(),
  screenshots: z.array(ScreenshotRefSchema),
  /** relative paths (inside the analysis' screenshot dir) of component crops */
  componentCrops: z.record(z.string(), z.string()),
  tokens: TokenSetSchema,
});
export type AnalysisResult = z.infer<typeof AnalysisResultSchema>;
