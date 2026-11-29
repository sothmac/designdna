import { z } from "zod";
import { ConfidenceSchema, ProvenanceSchema } from "@/schemas/common";

export const TypeRoleSchema = z.enum([
  "display", "hero-heading", "h1", "h2", "h3", "h4", "h5", "h6", "body-large", "body", "body-small", "caption", "label", "button", "navigation", "monospace",
]);
export type TypeRole = z.infer<typeof TypeRoleSchema>;

export const TypeStyleSchema = z.object({
  fontFamily: z.string(),
  primaryFamily: z.string(),
  fontSizePx: z.number(),
  fontWeight: z.number(),
  fontStyle: z.string(),
  /** px, or null when line-height is `normal` */
  lineHeightPx: z.number().nullable(),
  lineHeightRatio: z.number().nullable(),
  letterSpacingPx: z.number().nullable(),
  wordSpacingPx: z.number().nullable(),
  textTransform: z.string(),
  textDecoration: z.string(),
  fontVariationSettings: z.string(),
});
export type TypeStyle = z.infer<typeof TypeStyleSchema>;

export const TypeGroupSchema = z.object({
  id: z.string(),
  style: TypeStyleSchema,
  count: z.number(),
  /** characters of text rendered in this style (weights importance) */
  chars: z.number(),
  tags: z.record(z.string(), z.number()),
  selectors: z.array(z.string()),
  examples: z.array(z.string()),
  roles: z.array(TypeRoleSchema),
});
export type TypeGroup = z.infer<typeof TypeGroupSchema>;

export const TypeRoleEntrySchema = z.object({
  role: TypeRoleSchema,
  groupId: z.string().nullable(),
  style: TypeStyleSchema.nullable(),
  elements: z.array(z.string()),
  examples: z.array(z.string()),
  count: z.number(),
  provenance: ProvenanceSchema,
  confidence: ConfidenceSchema,
  reason: z.string(),
});
export type TypeRoleEntry = z.infer<typeof TypeRoleEntrySchema>;

export const FontFamilyEntrySchema = z.object({
  family: z.string(),
  stacks: z.array(z.string()),
  usageChars: z.number(),
  weights: z.array(z.number()),
  declaredFontFace: z.boolean(),
  /** authored @font-face sources (file/host names only — nothing is downloaded or copied) */
  sources: z.array(z.object({ kind: z.string(), value: z.string(), format: z.string() })),
  variable: z.boolean(),
  loadStatus: z.enum(["loaded", "not-loaded", "system", "unknown"]),
  /** families the browser actually rasterised glyphs with (CDP), when determinable */
  renderedAs: z.array(z.object({ family: z.string(), isCustom: z.boolean(), glyphs: z.number() })),
  generic: z.string().nullable(),
});
export type FontFamilyEntry = z.infer<typeof FontFamilyEntrySchema>;

export const TypographyAnalysisSchema = z.object({
  groups: z.array(TypeGroupSchema),
  roles: z.array(TypeRoleEntrySchema),
  families: z.array(FontFamilyEntrySchema),
  scale: z.object({
    sizesPx: z.array(z.object({ px: z.number(), rem: z.number(), count: z.number(), chars: z.number() })),
    baseSizePx: z.number().nullable(),
    ratio: z.object({ median: z.number().nullable(), spread: z.number().nullable(), consistent: z.boolean(), nearestNamed: z.string().nullable() }),
    provenance: ProvenanceSchema,
  }),
  fontFaces: z.array(z.object({ family: z.string(), weight: z.string(), style: z.string(), display: z.string(), variable: z.boolean(), sources: z.array(z.object({ kind: z.string(), value: z.string(), format: z.string() })) })),
  stats: z.object({ textElements: z.number(), groups: z.number() }),
  /** typography split by where it appears; embedded product-UI text never shapes the page roles */
  contexts: z.array(z.object({ context: z.enum(["page", "navigation", "component", "footer", "embedded"]), elements: z.number(), dominant: TypeStyleSchema.nullable(), sizesPx: z.array(z.number()) })).default([]),
  embedded: z.object({ regions: z.number(), textElements: z.number(), note: z.string() }).default({ regions: 0, textElements: 0, note: "" }),
});
export type TypographyAnalysis = z.infer<typeof TypographyAnalysisSchema>;

export type RenderedFonts = Record<number, { family: string; isCustom: boolean; glyphs: number }[]>;
