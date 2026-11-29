import type { AnalysisResult } from "@/schemas/analysis";
import type { Token } from "@/engines/tokens/types";

/**
 * Design Tokens Community Group (DTCG) format — nested groups with `$type` / `$value`.
 * Compatibility choices (documented in README): colours are CSS strings, dimensions are "16px" strings (draft-era syntax
 * accepted by Style Dictionary and Tokens Studio), provenance lives under `$extensions.designdna`.
 */
function dtcgValue(t: Token): unknown {
  if (t.type === "shadow" && Array.isArray(t.value)) return t.value;
  if (t.type === "gradient") return t.value;
  return t.value;
}
const DTCG_TYPE: Record<Token["type"], string> = { color: "color", dimension: "dimension", fontFamily: "fontFamily", fontWeight: "fontWeight", duration: "duration", cubicBezier: "cubicBezier", number: "number", shadow: "shadow", gradient: "gradient", typography: "typography", string: "string" };

export function toDtcg(r: AnalysisResult): Record<string, unknown> {
  const root: Record<string, unknown> = {
    $description: `Design tokens extracted from ${r.meta.finalUrl} by DesignDNA ${r.meta.engineVersion}. Confidence values are heuristic scores, not calibrated probabilities.`,
  };
  for (const t of r.tokens.tokens) {
    const parts = t.path.split(".");
    let node = root;
    for (const p of parts.slice(0, -1)) node = (node[p] ??= {}) as Record<string, unknown>;
    node[parts[parts.length - 1]!] = {
      $type: DTCG_TYPE[t.type],
      $value: dtcgValue(t),
      $description: t.description,
      $extensions: {
        designdna: { provenance: t.provenance, confidence: t.confidence, css: t.css, source: t.source, ...(t.modes ? { modes: Object.fromEntries(Object.entries(t.modes).map(([k, v]) => [k, { $value: v.value, source: v.source }])) } : {}) },
      },
    };
  }
  root.$extensions = { designdna: { unresolved: r.tokens.unresolved, theme: r.tokens.theme, source: r.meta.finalUrl, analyzedAt: r.meta.analyzedAt } };
  return root;
}
