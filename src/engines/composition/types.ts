import { z } from "zod";
import { ConfidenceSchema, ProvenanceSchema } from "@/schemas/common";

export const SectionTypeSchema = z.enum([
  "announcement-bar", "header", "navigation", "hero", "logo-strip", "product-showcase", "feature-section", "feature-grid", "bento-grid", "split-content",
  "testimonial", "statistics", "pricing", "faq", "cta-section", "footer", "article", "listing-grid", "docs-layout", "content-section",
]);
export type SectionType = z.infer<typeof SectionTypeSchema>;

export const SectionSchema = z.object({
  id: z.string(),
  order: z.number(),
  type: SectionTypeSchema,
  /** why the type was chosen; "content-section" means no classification had evidence */
  evidence: z.array(z.string()),
  rootIndex: z.number(),
  selector: z.string(),
  rect: z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() }),
  contentMaxWidthPx: z.number().nullable(),
  paddingTopPx: z.number(),
  paddingBottomPx: z.number(),
  paddingXPx: z.number(),
  background: z.object({ css: z.string(), kind: z.enum(["transparent", "solid", "gradient", "image"]), differsFromPage: z.boolean() }),
  fullWidthBackground: z.boolean(),
  align: z.object({ content: z.enum(["center", "left", "right", "mixed"]), heading: z.enum(["center", "left", "right"]).nullable() }),
  heading: z.object({ tag: z.string(), fontSizePx: z.number(), widthPx: z.number() }).nullable(),
  textWidthPx: z.number().nullable(),
  /** vertical/horizontal rhythm between the main content blocks of the section */
  gaps: z.object({ headingToTextPx: z.number().nullable(), textToActionPx: z.number().nullable(), actionGapPx: z.number().nullable() }).default({ headingToTextPx: null, textToActionPx: null, actionGapPx: null }),
  grid: z.object({ kind: z.enum(["grid", "flex-row", "stack"]), columns: z.number(), gapPx: z.number().nullable(), ratios: z.array(z.number()) }),
  components: z.record(z.string(), z.number()),
  density: z.object({ chars: z.number(), charsPer10kPx2: z.number(), links: z.number(), media: z.number() }),
  /** share of the section occupied by embedded product-UI regions */
  embeddedShare: z.number(),
  screenshot: z.string().nullable(),
  /** semantic transformations observed at other viewports, in plain words */
  responsive: z.array(z.string()),
  provenance: ProvenanceSchema,
  confidence: ConfidenceSchema,
});
export type Section = z.infer<typeof SectionSchema>;

export const HeaderAnalysisSchema = z.object({
  present: z.boolean(),
  selector: z.string().nullable(),
  heightPx: z.number().nullable(),
  position: z.string().nullable(),
  containerWidthPx: z.number().nullable(),
  fullWidthBackground: z.boolean().nullable(),
  background: z.object({ css: z.string(), transparent: z.boolean() }).nullable(),
  borderBottom: z.string().nullable(),
  backdropFilter: z.string().nullable(),
  logo: z.object({ placement: z.enum(["left", "center", "right"]), widthPx: z.number() }).nullable(),
  navigation: z.object({ placement: z.enum(["left", "center", "right"]), itemCount: z.number(), itemGapPx: z.number().nullable(), fontSizePx: z.number().nullable(), fontWeight: z.number().nullable(), color: z.string().nullable() }).nullable(),
  cta: z.object({ placement: z.enum(["left", "center", "right"]), text: z.string(), count: z.number() }).nullable(),
  mobile: z.object({ analysed: z.boolean(), navLinksVisible: z.number().nullable(), menuButtonVisible: z.boolean().nullable(), headerHeightPx: z.number().nullable(), menuContent: z.literal("unknown") }),
  evidence: z.array(z.string()),
  provenance: ProvenanceSchema,
});
export type HeaderAnalysis = z.infer<typeof HeaderAnalysisSchema>;

export const HierarchySchema = z.object({
  dominantHeading: z.object({ selector: z.string(), fontSizePx: z.number(), fontWeight: z.number(), ratioToNext: z.number().nullable(), sectionOrder: z.number().nullable() }).nullable(),
  supportingHeadings: z.array(z.object({ fontSizePx: z.number(), fontWeight: z.number(), count: z.number() })),
  supportingBody: z.object({ fontSizePx: z.number(), maxWidthPx: z.number() }).nullable(),
  mainCta: z.object({ text: z.string(), group: z.string() }).nullable(),
  secondaryCta: z.object({ text: z.string(), group: z.string() }).nullable(),
  visualAnchors: z.array(z.object({ kind: z.enum(["embedded-product-ui", "large-media"]), widthPx: z.number(), heightPx: z.number(), sectionOrder: z.number().nullable() })),
  decorativeElements: z.number(),
  embeddedRegions: z.number(),
  rules: z.array(z.object({ text: z.string(), provenance: ProvenanceSchema })),
});
export type Hierarchy = z.infer<typeof HierarchySchema>;

export const TransformationSchema = z.object({
  viewport: z.string(),
  scope: z.string(),
  change: z.string(),
  evidence: z.string(),
  provenance: ProvenanceSchema,
});
export type Transformation = z.infer<typeof TransformationSchema>;

export const CompositionSchema = z.object({
  schemaVersion: z.literal(2),
  pageKind: z.object({ kind: z.enum(["landing", "editorial", "storefront", "documentation", "application", "unknown"]), evidence: z.array(z.string()), provenance: ProvenanceSchema }),
  sections: z.array(SectionSchema),
  header: HeaderAnalysisSchema,
  hierarchy: HierarchySchema,
  /** normalised, order-preserving summary such as `header → hero → feature-grid → footer` */
  map: z.string(),
  transformations: z.array(TransformationSchema),
  pageGutterPx: z.number().nullable(),
  notes: z.array(z.string()),
});
export type Composition = z.infer<typeof CompositionSchema>;
