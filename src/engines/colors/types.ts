import { z } from "zod";
import { ConfidenceSchema, ProvenanceSchema } from "@/schemas/common";

export const ColorRoleSchema = z.enum([
  "primary", "secondary", "accent", "background", "foreground", "surface", "elevated-surface", "muted",
  "text-primary", "text-secondary", "text-tertiary", "border", "divider", "link", "success", "warning", "error", "information", "overlay",
]);
export type ColorRole = z.infer<typeof ColorRoleSchema>;

export const ColorEntrySchema = z.object({
  id: z.string(),
  hex: z.string(),
  rgb: z.string(),
  oklch: z.string(),
  alpha: z.number(),
  /** representative original CSS value as authored/computed */
  original: z.string(),
  /** every distinct original merged into this cluster, with counts */
  originals: z.array(z.object({ value: z.string(), count: z.number() })),
  count: z.number(),
  /** summed visible area (px²) of elements using it as background / text weight etc. */
  area: z.number(),
  properties: z.record(z.string(), z.number()),
  elements: z.array(z.string()),
  tags: z.record(z.string(), z.number()),
  roles: z.array(ColorRoleSchema),
  provenance: ProvenanceSchema,
  confidence: ConfidenceSchema,
  lightness: z.number(),
  chroma: z.number(),
  hue: z.number(),
});
export type ColorEntry = z.infer<typeof ColorEntrySchema>;

export const RoleAssignmentSchema = z.object({
  role: ColorRoleSchema,
  colorId: z.string().nullable(),
  provenance: ProvenanceSchema,
  confidence: ConfidenceSchema,
  reason: z.string(),
});
export type RoleAssignment = z.infer<typeof RoleAssignmentSchema>;

export const GradientEntrySchema = z.object({
  id: z.string(),
  css: z.string(),
  kind: z.enum(["linear", "radial", "conic"]),
  repeating: z.boolean(),
  angleOrPosition: z.string(),
  stops: z.array(z.object({ color: z.string(), hex: z.string().nullable(), position: z.string() })),
  count: z.number(),
  elements: z.array(z.string()),
  provenance: ProvenanceSchema,
});
export type GradientEntry = z.infer<typeof GradientEntrySchema>;

export const ColorAnalysisSchema = z.object({
  palette: z.array(ColorEntrySchema),
  roles: z.array(RoleAssignmentSchema),
  gradients: z.array(GradientEntrySchema),
  theme: z.object({ detected: z.enum(["light", "dark", "unknown"]), basis: z.string(), declaresDarkVariant: z.boolean() }),
  stats: z.object({ usagesCounted: z.number(), invisibleSkipped: z.number(), unparsed: z.array(z.string()), clusters: z.number(), rawDistinct: z.number() }),
});
export type ColorAnalysis = z.infer<typeof ColorAnalysisSchema>;
