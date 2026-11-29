import type { AnalysisResult } from "@/schemas/analysis";
import type { TokenSet } from "@/engines/tokens/types";

/** Edited tokens live beside the analysis; exports for the edited variant are built from a copy with tokens replaced. */
export function applyEdits(result: AnalysisResult, edits: TokenSet | null): AnalysisResult {
  if (!edits) return result;
  return { ...result, tokens: { ...edits, generatedFrom: { ...edits.generatedFrom, edited: true } } };
}
