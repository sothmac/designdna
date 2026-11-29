import type { Token } from "@/engines/tokens/types";
import { contrastRatio, parseColor } from "@/engines/colors/parse";
import { safeCss } from "@/lib/safe-css";

/** Neutral fallbacks used ONLY inside the preview when a token could not be determined. They are never exported. */
const FALLBACK: Record<string, string> = {
  "color.background.default": "#ffffff", "color.text.primary": "#111111", "color.text.secondary": "#555555", "color.surface.default": "#f5f5f5", "color.border.default": "#dddddd",
  "color.brand.primary": "#444444", "color.status.error": "#b91c1c", "color.status.success": "#15803d", "color.status.warning": "#a16207", "color.status.info": "#1d4ed8",
};
export const isFallback = (tokens: Token[], path: string) => !tokens.some((t) => t.path === path) && path in FALLBACK;

export function readableOn(bg: string): string {
  const c = parseColor(bg);
  if (!c) return "#ffffff";
  return contrastRatio(c, { r: 255, g: 255, b: 255 }) >= contrastRatio(c, { r: 0, g: 0, b: 0 }) ? "#ffffff" : "#000000";
}

export function tokensToVars(tokens: Token[], mode: "default" | "dark" | "light" = "default"): Record<string, string> {
  const v: Record<string, string> = {};
  const get = (p: string) => { const t = tokens.find((x) => x.path === p); const m = mode !== "default" ? t?.modes?.[mode]?.css : undefined; return safeCss(m ?? t?.css ?? FALLBACK[p]); };
  for (const p of Object.keys(FALLBACK)) v[`--p-${p.replace(/\./g, "-")}`] = get(p);
  for (const t of tokens) {
    const name = `--p-${t.path.replace(/\./g, "-")}`;
    if (t.type === "typography") {
      const val = t.value as { fontFamily: string; fontSize: string; fontWeight: number; lineHeight: number | string; letterSpacing: string };
      v[`${name}-size`] = safeCss(val.fontSize); v[`${name}-weight`] = String(val.fontWeight); v[`${name}-lh`] = String(val.lineHeight); v[`${name}-ls`] = safeCss(val.letterSpacing);
      v[`${name}-family`] = safeCss(t.css.split(" ").slice(2).join(" "), "inherit");
    } else if (!(name in v)) v[name] = get(t.path);
    else v[name] = get(t.path);
  }
  v["--p-on-primary"] = readableOn(v["--p-color-brand-primary"] ?? "#444");
  return v;
}

/** Validate an edited value for a token type; returns the cleaned CSS or null if unsafe/invalid. */
export function validateEdit(type: Token["type"], value: string): string | null {
  const s = value.trim();
  if (!s || s !== safeCss(s)) return null;
  switch (type) {
    case "color": return parseColor(s) ? s : null;
    case "dimension": return /^-?\d*\.?\d+(px|rem|em|%|vw|vh)$/.test(s) ? s : null;
    case "duration": return /^\d*\.?\d+(ms|s)$/.test(s) ? s : null;
    case "number": return /^-?\d*\.?\d+$/.test(s) ? s : null;
    case "fontWeight": return /^[1-9]00$/.test(s) ? s : null;
    case "shadow": return s === "none" || /^(inset\s+)?(-?[\d.]+(px)?\s+){2,3}[^;]+$/i.test(s) ? s : null;
    case "gradient": return /^(repeating-)?(linear|radial|conic)-gradient\(/.test(s) ? s : null;
    default: return s;
  }
}
