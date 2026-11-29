/**
 * Values extracted from third-party sites are untrusted. Before one is placed into a style attribute we reject anything
 * that could load resources or break out of the declaration.
 */
const BAD = /url\s*\(|expression\s*\(|@import|image-set\s*\(|[{};<>\\]|\/\*|javascript:/i;
export function safeCss(value: string | null | undefined, fallback = ""): string {
  if (!value) return fallback;
  return BAD.test(value) || value.length > 600 ? fallback : value;
}
export const safeColor = (v: string | null | undefined, fallback = "transparent") => (v && /^(#[0-9a-f]{3,8}|(rgb|hsl|oklch|oklab|lab|lch|hwb|color)\([^()]*\)|[a-z]+)$/i.test(v.trim()) && !BAD.test(v) ? v.trim() : fallback);
