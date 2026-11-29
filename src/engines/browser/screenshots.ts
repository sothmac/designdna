import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import type { Page } from "playwright";

export interface ScreenshotResult {
  file: string;
  width: number;
  height: number;
  bytes: number;
  kind: "viewport" | "fullpage";
}

/** Capture + optimise (WebP) to disk. Screenshots are never stored as DB blobs. */
export async function captureScreenshot(page: Page, dir: string, name: string, kind: "viewport" | "fullpage"): Promise<ScreenshotResult> {
  fs.mkdirSync(dir, { recursive: true });
  const docHeight = await page.evaluate(() => Math.max(document.body?.scrollHeight ?? 0, document.documentElement.scrollHeight)).catch(() => 0);
  // Cap full-page height so a very long page cannot exhaust memory on small machines.
  const fullPage = kind === "fullpage" && docHeight <= 12000;
  const png = await page.screenshot({ type: "png", fullPage, animations: "disabled", caret: "hide" });
  const file = path.join(dir, `${name}.webp`);
  const info = await sharp(png).webp({ quality: 82 }).toFile(file);
  return { file, width: info.width, height: info.height, bytes: info.size, kind: fullPage ? "fullpage" : "viewport" };
}

/** Screenshot one collected element (addressed by snapshot index) as an optimised WebP crop. */
export async function captureElement(page: Page, index: number, file: string): Promise<boolean> {
  try {
    const handle = await page.evaluateHandle((i) => (window as unknown as { __ddnaEls?: Element[] }).__ddnaEls?.[i] ?? null, index);
    const el = handle.asElement();
    if (!el) return false;
    const box = await el.boundingBox();
    if (!box || box.width < 4 || box.height < 4 || box.width > 1600 || box.height > 1200) return false;
    await el.scrollIntoViewIfNeeded({ timeout: 1000 });
    const png = await el.screenshot({ type: "png", animations: "disabled", caret: "hide", timeout: 1500 });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await sharp(png).webp({ quality: 85 }).toFile(file);
    return true;
  } catch {
    return false;
  }
}
