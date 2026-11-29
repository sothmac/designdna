import { z } from "zod";
import { ConfidenceSchema, ProvenanceSchema } from "@/schemas/common";

export const TokenTypeSchema = z.enum(["color", "dimension", "fontFamily", "fontWeight", "duration", "cubicBezier", "number", "shadow", "gradient", "typography", "string"]);
export type TokenType = z.infer<typeof TokenTypeSchema>;

export const TokenSchema = z.object({
  /** dot path, e.g. color.brand.primary */
  path: z.string(),
  type: TokenTypeSchema,
  /** DTCG-style value (string for most; object/array for composite types) */
  value: z.unknown(),
  /** the same value serialised as a CSS value (what variables.css / tailwind.css contain) */
  css: z.string(),
  provenance: ProvenanceSchema,
  /** heuristic score, NOT a calibrated probability */
  confidence: ConfidenceSchema,
  description: z.string(),
  /** where the value came from, so a token can always be traced back */
  source: z.object({ engine: z.string(), ref: z.string(), measured: z.array(z.string()) }),
  /** alternative values per theme mode, derived from site CSS variables */
  /** set when this token only exists for backward compatibility; the canonical token path is given */
  alias: z.string().optional(),
  modes: z.record(z.string(), z.object({ value: z.unknown(), css: z.string(), source: z.string() })).optional(),
});
export type Token = z.infer<typeof TokenSchema>;

export const TokenSetSchema = z.object({
  tokens: z.array(TokenSchema),
  /** roles/groups the analysis could not resolve — listed instead of invented */
  unresolved: z.array(z.object({ path: z.string(), reason: z.string() })),
  theme: z.object({ detected: z.enum(["light", "dark", "unknown"]), hasDarkVariant: z.boolean() }),
  spacingBasePx: z.number().nullable(),
  generatedFrom: z.object({ engineVersion: z.string(), edited: z.boolean() }),
});
export type TokenSet = z.infer<typeof TokenSetSchema>;
