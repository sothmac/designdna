import { chromium, type Browser } from "playwright";
import sharp from "sharp";

/**
 * Render reference-sheet HTML to PNG with JavaScript disabled and every network request aborted: the sheet cannot load anything,
 * whatever it contains. Pass an existing Browser to reuse it (a fresh isolated context is created and closed).
 */
export async function renderReferencePng(html: string, browser?: Browser): Promise<Buffer> {
  const own = browser ? null : await chromium.launch({ headless: true });
  const b = browser ?? own!;
  const ctx = await b.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, serviceWorkers: "block" });
  try {
    await ctx.route("**/*", (route) => route.abort());
    const page = await ctx.newPage();
    await page.setContent(html, { waitUntil: "domcontentloaded", timeout: 15000 });
    const png = await page.screenshot({ type: "png", fullPage: true, animations: "disabled", timeout: 20000 });
    return await sharp(png).png({ compressionLevel: 9, palette: false }).toBuffer();
  } finally { await ctx.close().catch(() => undefined); await own?.close().catch(() => undefined); }
}
