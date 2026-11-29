import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { safeColor, safeCss } from "@/lib/safe-css";
import { readableOn, tokensToVars, validateEdit } from "@/features/playground/vars";
import { Markdown } from "@/components/markdown";
import { sanitizeFileName } from "@/lib/paths";
import type { Token } from "@/engines/tokens/types";

const tok = (path: string, css: string, type: Token["type"] = "color", extra: Partial<Token> = {}): Token => ({ path, type, value: css, css, provenance: "observed", confidence: 0.9, description: "", source: { engine: "t", ref: "", measured: [] }, ...extra });

describe("safe CSS", () => {
  it("rejects values that can load resources or break out of a declaration", () => {
    for (const bad of ["url(http://evil/x.png)", "expression(alert(1))", "red; background: blue", "} body{display:none", "@import 'x'", "javascript:alert(1)", "<script>", "image-set(x 1x)"]) expect(safeCss(bad, "SAFE")).toBe("SAFE");
    expect(safeCss("0 1px 2px rgba(0,0,0,.1)")).toBe("0 1px 2px rgba(0,0,0,.1)");
    expect(safeCss("linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%)")).toContain("linear-gradient");
    expect(safeColor("#3b82f6")).toBe("#3b82f6");
    expect(safeColor("url(x)")).toBe("transparent");
  });
});

describe("playground token logic", () => {
  it("validates edits per type and rejects unsafe input", () => {
    expect(validateEdit("color", "#ff0000")).toBe("#ff0000");
    expect(validateEdit("color", "not a color")).toBeNull();
    expect(validateEdit("color", "url(x)")).toBeNull();
    expect(validateEdit("dimension", "12px")).toBe("12px");
    expect(validateEdit("dimension", "12")).toBeNull();
    expect(validateEdit("duration", "200ms")).toBe("200ms");
    expect(validateEdit("fontWeight", "700")).toBe("700");
    expect(validateEdit("shadow", "0 1px 2px rgba(0,0,0,.2)")).not.toBeNull();
    expect(validateEdit("shadow", "0 1px 2px red; x:y")).toBeNull();
    expect(validateEdit("gradient", "linear-gradient(red, blue)")).not.toBeNull();
    expect(validateEdit("gradient", "url(x)")).toBeNull();
  });
  it("maps tokens to CSS variables, honouring theme modes and contrast", () => {
    const tokens = [tok("color.brand.primary", "#ffffff"), tok("color.background.default", "#ffffff", "color", { modes: { dark: { value: "#000000", css: "#000000", source: "--bg" } } })];
    const light = tokensToVars(tokens);
    expect(light["--p-color-background-default"]).toBe("#ffffff");
    expect(tokensToVars(tokens, "dark")["--p-color-background-default"]).toBe("#000000");
    expect(light["--p-on-primary"]).toBe("#000000");
    expect(readableOn("#111111")).toBe("#ffffff");
    expect(light["--p-color-status-error"]).toBeDefined(); // placeholder only inside the preview
  });
});

describe("markdown renderer", () => {
  it("renders structure and never emits raw HTML from the source", () => {
    const html = renderToStaticMarkup(createElement(Markdown, { source: "# T\n\n<script>alert(1)</script> **b** `c`\n\n| a | b |\n|---|---|\n| <img src=x onerror=alert(1)> | 2 |\n\n```css\n.x{}\n```" }));
    expect(html).toContain("<h1");
    expect(html).toContain("<table");
    expect(html).toContain("<pre");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;script&gt;");
  });
});

describe("filename sanitisation", () => {
  it("strips traversal and unsafe characters", () => {
    expect(sanitizeFileName("../../etc/passwd")).not.toContain("/");
    expect(sanitizeFileName("../../etc/passwd")).not.toContain("..");
    expect(sanitizeFileName("a b<c>d|e?.zip")).toBe("a-b-c-d-e-.zip");
    expect(sanitizeFileName("")).toBe("file");
    expect(sanitizeFileName("....")).toBe("file");
    expect(sanitizeFileName("example.com")).toBe("example.com");
  });
});
