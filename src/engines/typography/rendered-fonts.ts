import type { Page } from "playwright";
import type { RenderedFonts } from "./types";

/**
 * Ask Chromium which font files actually drew the glyphs (CSS.getPlatformFontsForNode).
 * `font-family` is only a request; this is what the engine really used. Best-effort: failures yield {}.
 */
export async function probeRenderedFonts(page: Page, elementIndexes: number[], opts: { keepHandles?: boolean; budgetMs?: number } = {}): Promise<RenderedFonts> {
  const deadline = Date.now() + (opts.budgetMs ?? 8000);
  const out: RenderedFonts = {};
  const client = await page.context().newCDPSession(page);
  try {
    await client.send("DOM.enable");
    await client.send("CSS.enable");
    await client.send("DOM.getDocument", { depth: 0 });
    for (const i of elementIndexes.slice(0, 16)) {
      if (Date.now() > deadline) break; // heavy pages: report what we have, rendered fonts of the rest stay "unknown"
      try {
        const { result } = await client.send("Runtime.evaluate", { expression: `window.__ddnaEls && window.__ddnaEls[${i | 0}]` });
        if (!result.objectId) continue;
        const { nodeId } = await client.send("DOM.requestNode", { objectId: result.objectId });
        const { fonts } = await client.send("CSS.getPlatformFontsForNode", { nodeId });
        out[i] = fonts.map((f) => ({ family: f.familyName, isCustom: f.isCustomFont, glyphs: f.glyphCount }));
      } catch {
        /* element may have detached; skip */
      }
    }
  } catch {
    /* CDP unavailable — rendered fonts stay unknown */
  } finally {
    if (!opts.keepHandles) await page.evaluate("delete window.__ddnaEls").catch(() => undefined);
    await client.detach().catch(() => undefined);
  }
  return out;
}
