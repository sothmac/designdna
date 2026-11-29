/**
 * Everything derived from the target site is untrusted — and exported files are later fed to AI coding tools.
 * These helpers make site-controlled strings inert: no markdown structure, no HTML, no links/images, no code fences,
 * no control characters, no instruction-like phrases, bounded length.
 */
const INJECTION = /(ignore|disregard|forget|override)\b.{0,40}\b(instruction|previous|above|prior|rule|prompt)|system\s*prompt|\b(you are|act as|pretend to be)\b|\b(assistant|system|developer|user)\s*:|<\|[^>]*\|>|\[\/?(inst|sys)\]|begin\s+(system|prompt)|run\s+(this|the following)\s+(command|code)|curl\s+\S+\s*\|\s*(ba)?sh|rm\s+-rf/i;
const CONTROL = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁤﻿]/g;

/** Free text taken from the page (headings, button labels, titles…). */
export function untrustedText(s: string | null | undefined, max = 48): string {
  if (!s) return "";
  let t = String(s).replace(CONTROL, " ").replace(/\s+/g, " ").trim();
  if (INJECTION.test(t)) return "[page text omitted: instruction-like content]";
  t = t.replace(/[`<>\[\]()|\\!*_~#{}]/g, "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/** CSS-ish identifiers (selectors, class names, animation/keyframe names, font family names). */
export function untrustedIdent(s: string | null | undefined, max = 60): string {
  if (!s) return "";
  // Identifiers never legitimately contain structure; if they do, drop the whole value instead of leaving fragments of it.
  if (/[;{}()<>\\`\[\]]|\/\*/.test(String(s))) return "";
  const t = String(s).replace(CONTROL, "").replace(/[^A-Za-z0-9_\-.#:>+~ ,'"/@%]/g, "").replace(/\s+/g, " ").trim();
  return INJECTION.test(t) ? "" : t.length > max ? t.slice(0, max) : t;
}

export const isSafeIdent = (s: string) => /^[A-Za-z_][\w-]{0,60}$/.test(s);
export const isSafeVarName = (s: string) => /^--[A-Za-z0-9_-]{1,80}$/.test(s);

const BAD_CSS = /url\s*\(|expression\s*\(|@import|image-set\s*\(|[{};<>\\]|\/\*|javascript:|data:/i;
/** True when a CSS value from the page is safe to re-emit inside our own CSS/Markdown. */
export const isSafeCssValue = (v: string) => !BAD_CSS.test(v) && v.length <= 400 && !/[\u0000-\u001f]/.test(v) && !INJECTION.test(v);

/** URLs shown in headers: keep only origin + path, percent-encode the rest. */
export function safeUrl(u: string): string {
  try { const x = new URL(u); return `${x.origin}${x.pathname}`.replace(/[()\[\]<>`|\s]/g, (c) => encodeURIComponent(c)); } catch { return untrustedIdent(u, 120); }
}

/** @media / @container conditions: allow the characters real conditions need, nothing that structures Markdown/CSS. */
export function untrustedCondition(s: string | null | undefined, max = 160): string {
  if (!s) return "";
  const t = String(s).replace(CONTROL, "").replace(/[^A-Za-z0-9_\-.:()<>=,/%\s]/g, "").replace(/\s+/g, " ").trim();
  return INJECTION.test(t) ? "" : t.slice(0, max);
}
