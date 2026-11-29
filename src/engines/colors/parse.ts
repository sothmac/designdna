/** CSS color parsing + conversion. Preserves the original string and alpha; works in linear sRGB / OKLab internally. */

export interface ParsedColor {
  original: string;
  /** sRGB channels 0-255, gamut-clamped for display */
  r: number;
  g: number;
  b: number;
  /** 0-1 */
  a: number;
  /** source colour space as written */
  space: "srgb" | "hsl" | "hwb" | "lab" | "lch" | "oklab" | "oklch" | "p3" | "xyz" | "linear" | "named";
  outOfGamut: boolean;
  oklab: { L: number; a: number; b: number };
  oklch: { L: number; C: number; h: number };
}

const NAMED: Record<string, string> = {
  black: "#000000", white: "#ffffff", red: "#ff0000", green: "#008000", blue: "#0000ff", yellow: "#ffff00", orange: "#ffa500",
  purple: "#800080", gray: "#808080", grey: "#808080", silver: "#c0c0c0", navy: "#000080", teal: "#008080", maroon: "#800000",
  lime: "#00ff00", aqua: "#00ffff", cyan: "#00ffff", magenta: "#ff00ff", fuchsia: "#ff00ff", pink: "#ffc0cb", brown: "#a52a2a",
  gold: "#ffd700", indigo: "#4b0082", violet: "#ee82ee", transparent: "#00000000", rebeccapurple: "#663399",
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.sign(c) * Math.abs(c) ** (1 / 2.4) - 0.055);

export function linearToOklab(r: number, g: number, b: number) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

export function oklabToLinear(L: number, a: number, b: number): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

function xyzD65ToLinear(X: number, Y: number, Z: number): [number, number, number] {
  return [
    3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z,
    -0.969266 * X + 1.8760108 * Y + 0.041556 * Z,
    0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z,
  ];
}
function xyzD50ToD65(X: number, Y: number, Z: number): [number, number, number] {
  return [
    0.9555766 * X - 0.0230393 * Y + 0.0631636 * Z,
    -0.0282895 * X + 1.0099416 * Y + 0.0210077 * Z,
    0.0122982 * X - 0.020483 * Y + 1.3299098 * Z,
  ];
}
function labToXyzD50(L: number, a: number, b: number): [number, number, number] {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
  const e = 216 / 24389, k = 24389 / 27;
  const f = (t: number) => (t ** 3 > e ? t ** 3 : (116 * t - 16) / k);
  const xr = f(fx), zr = f(fz), yr = L > k * e ? ((L + 16) / 116) ** 3 : L / k;
  return [xr * 0.3457 / 0.3585, yr, zr * (1 - 0.3457 - 0.3585) / 0.3585];
}
function p3ToLinearSrgb(r: number, g: number, b: number): [number, number, number] {
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)];
  const X = 0.4865709 * lr + 0.2656677 * lg + 0.1982173 * lb;
  const Y = 0.2289746 * lr + 0.6917385 * lg + 0.0792869 * lb;
  const Z = 0.0 * lr + 0.0451134 * lg + 1.0439444 * lb;
  return xyzD65ToLinear(X, Y, Z);
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
}

/** Parse numbers/percentages/`none`. `pct` is what 100% means. */
function num(tok: string | undefined, pct = 1): number {
  if (tok === undefined || tok === "none") return 0;
  const t = tok.trim();
  if (t.endsWith("%")) return (parseFloat(t) / 100) * pct;
  if (/deg$/.test(t)) return parseFloat(t);
  if (/turn$/.test(t)) return parseFloat(t) * 360;
  if (/rad$/.test(t)) return (parseFloat(t) * 180) / Math.PI;
  if (/grad$/.test(t)) return parseFloat(t) * 0.9;
  return parseFloat(t);
}

function splitArgs(inner: string): { parts: string[]; alpha?: string } {
  const [main, alpha] = inner.split("/").map((s) => s.trim());
  const parts = (main ?? "").replace(/,/g, " ").split(/\s+/).filter(Boolean);
  return { parts, alpha };
}

function build(original: string, space: ParsedColor["space"], lin: [number, number, number], a: number): ParsedColor {
  const lab = linearToOklab(lin[0], lin[1], lin[2]);
  const eps = 1e-4;
  const out = lin.some((c) => c < -eps || c > 1 + eps);
  const to255 = (c: number) => Math.round(clamp(fromLinear(clamp(c, 0, 1)), 0, 1) * 255);
  const C = Math.hypot(lab.a, lab.b);
  let h = (Math.atan2(lab.b, lab.a) * 180) / Math.PI;
  if (h < 0) h += 360;
  return {
    original, space, outOfGamut: out, a: clamp(a, 0, 1),
    r: to255(lin[0]), g: to255(lin[1]), b: to255(lin[2]),
    oklab: lab, oklch: { L: lab.L, C, h: C < 0.002 ? 0 : h },
  };
}

function fromSrgb255(original: string, space: ParsedColor["space"], r: number, g: number, b: number, a: number) {
  return build(original, space, [toLinear(clamp(r, 0, 255) / 255), toLinear(clamp(g, 0, 255) / 255), toLinear(clamp(b, 0, 255) / 255)], a);
}

export function parseColor(input: string): ParsedColor | null {
  const original = input.trim();
  const s = original.toLowerCase();
  if (!s || s === "currentcolor" || s === "inherit" || s === "initial" || s === "unset" || s === "none") return null;
  if (NAMED[s] && !s.startsWith("#")) return parseColor(NAMED[s]!)?.original === undefined ? null : { ...parseColor(NAMED[s]!)!, original, space: "named" };

  const hex = s.match(/^#([0-9a-f]{3,8})$/);
  if (hex) {
    let h = hex[1]!;
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join("");
    if (h.length !== 6 && h.length !== 8) return null;
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return fromSrgb255(original, "srgb", parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), a);
  }
  const fn = s.match(/^([a-z-]+)\((.*)\)$/);
  if (!fn) return null;
  const name = fn[1]!;
  const { parts, alpha } = splitArgs(fn[2]!);
  let a = alpha !== undefined ? num(alpha, 1) : 1;
  switch (name) {
    case "rgb":
    case "rgba": {
      if (parts.length >= 4 && alpha === undefined) a = num(parts[3], 1);
      const ch = (t: string | undefined) => (t?.endsWith("%") ? num(t, 255) : num(t));
      return fromSrgb255(original, "srgb", ch(parts[0]), ch(parts[1]), ch(parts[2]), a);
    }
    case "hsl":
    case "hsla": {
      if (parts.length >= 4 && alpha === undefined) a = num(parts[3], 1);
      const [r, g, b] = hslToRgb(((num(parts[0]) % 360) + 360) % 360, clamp(num(parts[1], 1), 0, 1), clamp(num(parts[2], 1), 0, 1));
      return fromSrgb255(original, "hsl", r * 255, g * 255, b * 255, a);
    }
    case "hwb": {
      const w = num(parts[1], 1), bl = num(parts[2], 1);
      const [r, g, b] = hslToRgb(((num(parts[0]) % 360) + 360) % 360, 1, 0.5);
      const k = w + bl > 1 ? 1 / (w + bl) : 1;
      const f = (c: number) => (c * (1 - w * k - bl * k) + w * k) * 255;
      return fromSrgb255(original, "hwb", f(r), f(g), f(b), a);
    }
    case "oklab": {
      const L = num(parts[0], 1), A = num(parts[1], 0.4), B = num(parts[2], 0.4);
      return build(original, "oklab", oklabToLinear(L, A, B), a);
    }
    case "oklch": {
      const L = num(parts[0], 1), C = num(parts[1], 0.4), h = (num(parts[2]) * Math.PI) / 180;
      return build(original, "oklch", oklabToLinear(L, C * Math.cos(h), C * Math.sin(h)), a);
    }
    case "lab":
    case "lch": {
      const L = num(parts[0], 100);
      let A: number, B: number;
      if (name === "lab") { A = num(parts[1], 125); B = num(parts[2], 125); }
      else { const C = num(parts[1], 150), h = (num(parts[2]) * Math.PI) / 180; A = C * Math.cos(h); B = C * Math.sin(h); }
      const [X, Y, Z] = xyzD50ToD65(...labToXyzD50(L, A, B));
      return build(original, name, xyzD65ToLinear(X, Y, Z), a);
    }
    case "color": {
      const space = parts[0];
      const [c1, c2, c3] = [num(parts[1], 1), num(parts[2], 1), num(parts[3], 1)];
      if (space === "srgb") return build(original, "srgb", [toLinear(c1), toLinear(c2), toLinear(c3)], a);
      if (space === "srgb-linear") return build(original, "linear", [c1, c2, c3], a);
      if (space === "display-p3") return build(original, "p3", p3ToLinearSrgb(c1, c2, c3), a);
      if (space === "xyz" || space === "xyz-d65") return build(original, "xyz", xyzD65ToLinear(c1, c2, c3), a);
      if (space === "xyz-d50") return build(original, "xyz", xyzD65ToLinear(...xyzD50ToD65(c1, c2, c3)), a);
      return null;
    }
    default:
      return null;
  }
}

export const toHex = (c: Pick<ParsedColor, "r" | "g" | "b" | "a">): string => {
  const h = (n: number) => n.toString(16).padStart(2, "0");
  return `#${h(c.r)}${h(c.g)}${h(c.b)}${c.a < 0.999 ? h(Math.round(c.a * 255)) : ""}`;
};
export const fmtOklch = (c: ParsedColor): string =>
  `oklch(${(c.oklch.L * 100).toFixed(1)}% ${c.oklch.C.toFixed(3)} ${c.oklch.h.toFixed(1)}${c.a < 0.999 ? ` / ${(c.a * 100).toFixed(0)}%` : ""})`;
export const fmtRgb = (c: ParsedColor): string => (c.a < 0.999 ? `rgb(${c.r} ${c.g} ${c.b} / ${+c.a.toFixed(3)})` : `rgb(${c.r} ${c.g} ${c.b})`);

/** Perceptual distance in OKLab (ΔE_OK). ~0.02 is roughly a just-noticeable difference. */
export function deltaE(a: ParsedColor, b: ParsedColor): number {
  return Math.hypot(a.oklab.L - b.oklab.L, a.oklab.a - b.oklab.a, a.oklab.b - b.oklab.b);
}

/** WCAG relative luminance from sRGB 0-255. */
export function luminance(c: Pick<ParsedColor, "r" | "g" | "b">): number {
  return 0.2126 * toLinear(c.r / 255) + 0.7152 * toLinear(c.g / 255) + 0.0722 * toLinear(c.b / 255);
}
export function contrastRatio(a: Pick<ParsedColor, "r" | "g" | "b">, b: Pick<ParsedColor, "r" | "g" | "b">): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Alpha-composite `fg` over opaque `bg`. */
export function over(fg: ParsedColor, bg: ParsedColor): ParsedColor {
  const mix = (f: number, b: number) => Math.round(f * fg.a + b * (1 - fg.a));
  return fromSrgb255(`${fg.original} over ${bg.original}`, "srgb", mix(fg.r, bg.r), mix(fg.g, bg.g), mix(fg.b, bg.b), 1);
}

/** Find every colour token inside a complex CSS value (box-shadow, gradients, ...). Paren-balanced. */
export function findColorTokens(value: string): string[] {
  const out: string[] = [];
  const re = /(#[0-9a-fA-F]{3,8}\b)|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(value))) {
    if (m[1]) { out.push(m[1]); continue; }
    let depth = 1, i = re.lastIndex;
    while (i < value.length && depth > 0) { if (value[i] === "(") depth++; else if (value[i] === ")") depth--; i++; }
    out.push(value.slice(m.index, i));
    re.lastIndex = i;
  }
  return out;
}
