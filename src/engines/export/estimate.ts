/** Estimated tokens: characters ÷ 4 (a common rule of thumb for English/code). This is an ESTIMATE, not the output of a real tokenizer. */
export const TOKEN_ESTIMATE_METHOD = "characters ÷ 4, rounded up (heuristic; not a tokenizer)";
export const estimateTokens = (text: string) => Math.ceil(text.length / 4);
