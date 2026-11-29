import { z } from "zod";
import { ProvenanceSchema } from "@/schemas/common";

const ValueCount = z.object({ px: z.number(), count: z.number(), properties: z.record(z.string(), z.number()) });

export const SpacingAnalysisSchema = z.object({
  /** Measured values, most frequent first */
  spacing: z.array(ValueCount),
  grid: z.object({
    baseUnitPx: z.number().nullable(),
    coverage: z.number(),
    candidates: z.array(z.object({ base: z.number(), coverage: z.number() })),
    verdict: z.string(),
    provenance: ProvenanceSchema,
  }),
  /** Normalised suggestion — kept apart from measured values */
  normalizedScale: z.array(z.object({ name: z.string(), px: z.number(), measuredPx: z.array(z.number()), provenance: ProvenanceSchema })),
  radius: z.array(z.object({ value: z.string(), px: z.number().nullable(), kind: z.enum(["none", "px", "pill", "circle"]), count: z.number(), elements: z.array(z.string()) })),
  borders: z.array(z.object({ widthPx: z.number(), style: z.string(), count: z.number() })),
  containers: z.array(z.object({ widthPx: z.number(), source: z.enum(["max-width", "centered-width"]), count: z.number(), elements: z.array(z.string()) })),
  sectionSpacing: z.object({ verticalPaddingPx: z.array(z.object({ px: z.number(), count: z.number() })), gapBetweenSectionsPx: z.array(z.object({ px: z.number(), count: z.number() })) }),
  gutters: z.array(z.object({ px: z.number(), count: z.number(), source: z.string() })),
  componentSizing: z.array(z.object({ kind: z.enum(["button", "input", "select", "textarea"]), heightPx: z.array(z.object({ px: z.number(), count: z.number() })), paddingXPx: z.array(z.object({ px: z.number(), count: z.number() })) })),
  aspectRatios: z.array(z.object({ value: z.string(), count: z.number() })),
  stats: z.object({ elementsMeasured: z.number(), embeddedExcluded: z.number().default(0) }),
  /** the same measurements split by role of the element they sit on (measured values retained, nothing forced onto a grid) */
  byContext: z.record(z.string(), z.array(z.object({ px: z.number(), count: z.number() }))).default({}),
});
export type SpacingAnalysis = z.infer<typeof SpacingAnalysisSchema>;
