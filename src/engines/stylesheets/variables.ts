import { z } from "zod";
import type { RawSnapshot } from "@/engines/dom/types";
import { parseColor, toHex } from "@/engines/colors/parse";

export const CssVarKindSchema = z.enum(["color", "length", "font-family", "shadow", "duration", "easing", "number", "gradient", "other"]);
export type CssVarKind = z.infer<typeof CssVarKindSchema>;

export const CssVariablesSchema = z.object({
  variables: z.array(z.object({
    name: z.string(),
    /** value as authored in the stylesheet (first :root-level declaration) */
    authored: z.string(),
    /** value resolved by the browser on :root, if available */
    resolved: z.string().nullable(),
    kind: CssVarKindSchema,
    hex: z.string().nullable(),
    namespace: z.string().nullable(),
    mode: z.enum(["default", "dark", "light"]),
    selector: z.string(),
    condition: z.string().nullable(),
    referencesVar: z.string().nullable(),
  })),
  themes: z.object({ dark: z.array(z.string()), light: z.array(z.string()), darkSelectors: z.array(z.string()), usesMediaQueryDark: z.boolean() }),
  tailwindV4: z.object({ detected: z.boolean(), namespaces: z.array(z.string()), evidence: z.array(z.string()) }),
  stats: z.object({ total: z.number(), byKind: z.record(z.string(), z.number()) }),
});
export type CssVariables = z.infer<typeof CssVariablesSchema>;

const TW_NS = ["color", "spacing", "font", "text", "font-weight", "leading", "tracking", "radius", "shadow", "inset-shadow", "drop-shadow", "blur", "breakpoint", "container", "ease", "animate", "perspective", "aspect"];

export function classifyVarValue(v: string): CssVarKind {
  const s = v.trim();
  if (/gradient\(/.test(s)) return "gradient";
  if (parseColor(s)) return "color";
  if (/^-?\d*\.?\d+(px|rem|em|vh|vw|%|ch|vmin|vmax|pt)$/.test(s) || /^calc\(/.test(s) || /^clamp\(/.test(s)) return "length";
  if (/^-?\d*\.?\d+(ms|s)$/.test(s)) return "duration";
  if (/cubic-bezier|^(ease|linear|steps)/.test(s)) return "easing";
  if (/(^|\s)-?\d+(\.\d+)?(px|rem)\s+-?\d+(\.\d+)?(px|rem)/.test(s) && /rgb|hsl|#|oklch|color/.test(s)) return "shadow";
  if (/serif|sans|mono|system-ui|,/.test(s) && /[a-z]/i.test(s) && !/^[\d.\s]+$/.test(s)) return "font-family";
  if (/^-?\d*\.?\d+$/.test(s)) return "number";
  return "other";
}

export function analyzeCssVariables(snap: RawSnapshot): CssVariables {
  const out: CssVariables["variables"] = [];
  const seen = new Set<string>();
  const darkSel = /\.dark|\[data-theme=["']?dark|\[data-mode=["']?dark|\.theme-dark|\.dark-mode|color-scheme:\s*dark/i;
  const lightSel = /\.light|\[data-theme=["']?light|\.theme-light|\.light-mode/i;
  for (const b of snap.varBlocks) {
    const dark = darkSel.test(b.selector) || /prefers-color-scheme:\s*dark/i.test(b.condition ?? "");
    const light = !dark && lightSel.test(b.selector);
    const mode = dark ? "dark" : light ? "light" : "default";
    for (const [name, authored] of Object.entries(b.vars)) {
      const key = `${name}|${mode}|${b.selector}|${b.condition}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const resolved = mode === "default" ? snap.rootVars[name] ?? null : null;
      const value = resolved ?? authored;
      const kind = classifyVarValue(value);
      const pc = kind === "color" ? parseColor(value) : null;
      const ns = TW_NS.find((n) => name.startsWith(`--${n}-`) || name === `--${n}`) ?? null;
      const ref = authored.match(/^var\((--[\w-]+)/)?.[1] ?? null;
      out.push({ name, authored, resolved, kind, hex: pc ? toHex(pc) : null, namespace: ns, mode, selector: b.selector, condition: b.condition, referencesVar: ref });
    }
  }
  const byKind: Record<string, number> = {};
  out.forEach((v) => (byKind[v.kind] = (byKind[v.kind] ?? 0) + 1));
  const twNames = out.filter((v) => v.namespace && v.mode === "default");
  const nsHit = [...new Set(twNames.map((v) => v.namespace!))];
  const evidence: string[] = [];
  if (out.some((v) => /^--tw-/.test(v.name))) evidence.push("--tw-* internal variables present");
  if (out.some((v) => /^--color-[a-z]+-\d{2,3}$/.test(v.name))) evidence.push("--color-<hue>-<shade> palette variables");
  if (out.some((v) => v.name === "--spacing")) evidence.push("--spacing base variable");
  if (snap.meta.generator && /tailwind/i.test(snap.meta.generator)) evidence.push("generator meta mentions Tailwind");
  return {
    variables: out,
    themes: {
      dark: out.filter((v) => v.mode === "dark").map((v) => v.name),
      light: out.filter((v) => v.mode === "light").map((v) => v.name),
      darkSelectors: [...new Set(snap.varBlocks.filter((b) => darkSel.test(b.selector) || /prefers-color-scheme:\s*dark/i.test(b.condition ?? "")).map((b) => b.selector))].slice(0, 6),
      usesMediaQueryDark: snap.varBlocks.some((b) => /prefers-color-scheme:\s*dark/i.test(b.condition ?? "")),
    },
    tailwindV4: { detected: evidence.length >= 1 && nsHit.length >= 2, namespaces: nsHit, evidence },
    stats: { total: out.length, byKind },
  };
}
